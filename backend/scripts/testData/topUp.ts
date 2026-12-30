/**
 * Adds test data without changing what is already there.
 * - An account is set up once. After that its profile, team, venues and courts are never written again.
 * - Later runs only add a new match when the last one with that title has passed.
 * - Slots need no seeding, because every venue makes them from its weekly opening hours.
 */
import { drawAvatar } from "./avatar.js";
import {
  SLOT_MINUTES, matches as sampleMatches, namedCourts, players, venueDescription, venues,
  type AccountKey, type MatchContent,
} from "./content.js";

export type Call = <T = any>(who: AccountKey, method: string, path: string, body?: unknown, venueId?: string) => Promise<T>;
/** Kept on the server with each account, so removed or renamed items are never added again. */
export interface SeedState {
  setUp?: boolean;
}
export interface TopUpContext {
  call: Call;
  ids: Record<AccountKey, string>;
  state: Record<AccountKey, SeedState>;
  save(who: AccountKey, state: SeedState): Promise<void>;
  /** Turns on the "Demo listing" line for a venue. */
  markDemo(venueId: string): Promise<void>;
  matches?: MatchContent[];
  log?(message: string): void;
}
type Owner = "owner1" | "owner2";
type Captain = "captain1" | "captain2";

const pakistanDate = (inDays: number) =>
  new Date(Date.now() + 5 * 3600_000 + inDays * 86400_000).toISOString().slice(0, 10);
const pakistanTime = (date: string, time: string) => Date.parse(`${date}T${time.slice(0, 5)}:00+05:00`);

async function remember(ctx: TopUpContext, who: AccountKey, change: SeedState) {
  const next = { ...ctx.state[who], ...change };
  await ctx.save(who, next);
  ctx.state[who] = next;
}

async function setUpPlayer({ call, ids }: TopUpContext, key: AccountKey) {
  const content = players[key]!;
  const profile = await call(key, "GET", "/api/profile/me");
  const sports = Object.keys(content.sports);
  if (!profile.playerProfile?.avatarUrl) {
    const { url } = await call(key, "POST", "/api/profile/player/photo", { base64: drawAvatar(content.look).toString("base64") });
    await call(key, "PUT", "/api/profile/player", {
      preferredSports: sports, sportSkills: content.sports, primaryLocation: `${content.area}, Lahore`,
      phone: content.phone, cityId: "lahore", avatarUrl: url,
    });
  }
  if (!content.team) return;
  const { name, sport, members } = content.team;
  // Saving a captain profile also creates the team.
  if (!profile.captainProfile)
    await call(key, "PUT", "/api/profile/captain", {
      teamName: name, sports, skillLevel: content.sports[sport], primaryLocation: `${content.area}, Lahore`,
    });
  const current = (await call(key, "GET", "/api/captain/team/members")).members as { userId: string }[];
  for (const member of members)
    if (!current.some((item) => item.userId === ids[member]))
      await call(key, "POST", "/api/captain/team/members", { userId: ids[member], memberRole: "PLAYER", status: "ACTIVE" });
}

async function setUpVenues({ call, ids, markDemo, log }: TopUpContext, owner: Owner) {
  const phone = owner === "owner1" ? "+920000000011" : "+920000000012";
  for (const venue of venues.filter((item) => item.owner === owner)) {
    const sports = [...new Set(venue.courts.map((court) => court.sport))];
    const details = {
      name: venue.name, location: venue.address, contactNumber: phone, sports,
      description: venueDescription(venue), latitude: venue.latitude, longitude: venue.longitude,
      photoUrls: [], cityId: "lahore", areaId: venue.areaId,
    };
    const { venues: owned } = await call(owner, "GET", "/api/hub/venues");
    let id = owned.find((item: { name: string }) => item.name === venue.name)?.id;
    if (!id && !owned.length) {
      await call(owner, "PUT", "/api/profile/hub", {
        hubName: venue.name, location: venue.address, courtCount: venue.courts.length,
        contactNumber: phone, sports, cityId: "lahore", areaId: venue.areaId,
      });
      id = ids[owner];
      await call(owner, "PUT", "/api/hub/venue", details, id);
    } else if (!id) id = (await call(owner, "POST", "/api/hub/venues", details)).hub.id;

    const { hub } = await call(owner, "GET", "/api/hub/venue", undefined, id);
    const courts = namedCourts(venue);
    for (const { price: _price, ...court } of courts)
      if (!hub.spaces.some((item: { name: string }) => item.name === court.name))
        await call(owner, "POST", "/api/hub/spaces", court, id);
    const { hours, closedDates, courts: schedule } = await call(owner, "GET", "/api/hub/schedule", undefined, id);
    await call(owner, "PUT", "/api/hub/schedule", {
      hours, closedDates,
      courts: schedule.map((court: { name: string; price: number | null }) => {
        const price = courts.find((item) => item.name === court.name)?.price;
        return court.price === null && price ? { ...court, slotMinutes: SLOT_MINUTES, price } : court;
      }),
    }, id);
    await markDemo(id);
    const verification = await call(owner, "GET", "/api/hub/verification", undefined, id);
    if (!verification.isVerified && verification.status === "NOT_SUBMITTED") {
      const request = await call(owner, "POST", "/api/hub/verification-request", undefined, id);
      if (owner === "owner1")
        await call("admin1", "PATCH", `/api/admin/hub-verifications/${request.id}`, { status: "APPROVED", adminNote: "Approved as sample data for testing." });
    }
    log?.(`  venue ready: ${venue.name} (${owner})`);
  }
}

async function addMatches({ call, matches = sampleMatches, log }: TopUpContext, captain: Captain): Promise<number> {
  const existing = (await call(captain, "GET", "/api/captain/matches")).matches as { title: string; date: string; startTime: string }[];
  let added = 0;
  for (const match of matches.filter((item) => item.captain === captain)) {
    // A cancelled match also counts, so cancelling one is not undone while its date is ahead.
    if (existing.some((item) => item.title === match.title && pakistanTime(item.date, String(item.startTime)) > Date.now())) continue;
    const { id } = await call(captain, "POST", "/api/matches", {
      sport: match.sport, title: match.title, format: match.format, date: pakistanDate(match.inDays), startTime: match.startTime,
      venueName: match.venue, area: match.area, skillLevel: match.skillLevel, totalCapacity: match.total,
      openSlots: match.total - 1, contributionPerPlayer: match.cost, notes: "Sample match for testing.",
    });
    // Players join the normal way, so every count matches a real roster entry.
    for (const player of match.players) {
      const request = await call(player, "POST", `/api/matches/${id}/join`, {});
      await call(captain, "PATCH", `/api/join-requests/${request.id}`, { action: "ACCEPT" });
    }
    added++;
    log?.(`  match added: ${match.title}`);
  }
  return added;
}

export async function topUp(ctx: TopUpContext): Promise<{ matches: number }> {
  const isNew = (key: AccountKey) => !ctx.state[key].setUp;
  const keys = (Object.keys(players) as AccountKey[]).filter(isNew);
  // Captains come last, because their teams need the players.
  for (const withTeam of [false, true])
    for (const key of keys.filter((item) => Boolean(players[item]!.team) === withTeam)) {
      await setUpPlayer(ctx, key);
      await remember(ctx, key, { setUp: true });
    }
  const owners: Owner[] = ["owner1", "owner2"];
  await Promise.all(owners.filter(isNew).map(async (owner) => {
    await setUpVenues(ctx, owner);
    await remember(ctx, owner, { setUp: true });
  }));
  const added = await Promise.all((["captain1", "captain2"] as const).map((captain) => addMatches(ctx, captain)));
  return { matches: added[0] + added[1] };
}
