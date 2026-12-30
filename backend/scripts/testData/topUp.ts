/**
 * Adds test data without changing what is already there.
 * - An account is set up once. After that its profile and team are never written again.
 * - Each sample venue is added once. Existing courts only get a picture if they have none.
 * - Later runs only add a new match when the last one with that title has passed.
 * - Slots need no seeding, because every venue makes them from its weekly opening hours.
 */
import type { Sport } from "../../src/models/supabaseRepo.js";
import { drawAvatar } from "./avatar.js";
import { drawCourt } from "./courtPhoto.js";
import {
  FIRST_VENUES, matches as sampleMatches, namedCourts, players, venueDescription, venues,
  type AccountKey, type MatchContent, type VenueContent,
} from "./content.js";

export type Call = <T = any>(who: AccountKey, method: string, path: string, body?: unknown, venueId?: string) => Promise<T>;
/** Kept on the server with each account, so removed or renamed items are never added again. */
export interface SeedState {
  setUp?: boolean;
  /** Names of the sample venues this owner was given. */
  venues?: string[];
  photos?: boolean;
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

/** Uploads each drawing once per run and owner. */
function courtPhotos({ call }: TopUpContext, owner: Owner) {
  const urls = new Map<Sport, Promise<string>>();
  return (sport: Sport) => {
    if (!urls.has(sport))
      urls.set(sport, call(owner, "POST", "/api/hub/photos", { base64: drawCourt(sport).toString("base64") }).then(({ url }) => url));
    return urls.get(sport)!;
  };
}

async function setUpVenue({ call, ids, markDemo, log }: TopUpContext, venue: VenueContent, photoOf: (sport: Sport) => Promise<string>) {
  const { owner } = venue;
  const phone = owner === "owner1" ? "+920000000011" : "+920000000012";
  const { venues: owned } = await call(owner, "GET", "/api/hub/venues");
  // The owner already has a venue with this name, so it is left as it is.
  if (owned.some((item: { name: string }) => item.name === venue.name)) return;
  const sports = [...new Set(venue.courts.map((court) => court.sport))];
  const place = { cityId: "lahore", areaId: venue.areaId, subAreaId: venue.subAreaId };
  const details = {
    name: venue.name, location: venue.address, contactNumber: phone, sports, description: venueDescription(venue),
    latitude: venue.latitude, longitude: venue.longitude, photoUrls: [], ...place,
  };
  let id = ids[owner];
  if (!owned.length) {
    await call(owner, "PUT", "/api/profile/hub", { hubName: venue.name, location: venue.address, courtCount: venue.courts.length, contactNumber: phone, sports, ...place });
    await call(owner, "PUT", "/api/hub/venue", details, id);
  } else id = (await call(owner, "POST", "/api/hub/venues", details)).hub.id;
  await markDemo(id);
  for (const court of namedCourts(venue))
    await call(owner, "POST", "/api/hub/spaces", { ...court, photoUrls: [await photoOf(court.sport)] }, id);
  // A new venue already has hours from 7 AM to 11 PM. Saving them completes that step.
  const { hours, closedDates } = await call(owner, "GET", "/api/hub/schedule", undefined, id);
  await call(owner, "PUT", "/api/hub/schedule", { hours, closedDates, courts: [] }, id);
  await call(owner, "POST", "/api/hub/verification-request", undefined, id);
  if (!venue.pending) {
    const { requests } = await call("admin1", "GET", "/api/admin/hub-verifications?status=PENDING");
    const request = requests.find((item: { hubOwnerId: string }) => item.hubOwnerId === id);
    const { version, courts = [] } = await call("admin1", "GET", `/api/admin/hub-verifications/${request.id}`);
    await call("admin1", "PATCH", `/api/admin/hub-verifications/${request.id}`, {
      status: "APPROVED", version, venue: { decision: "APPROVED" },
      courts: courts.map((court: { id: string }) => ({ id: court.id, decision: "APPROVED" })),
    });
  }
  log?.(`  venue added: ${venue.name} (${owner})`);
}

/** Adds each sample venue once. The saved list keeps renamed and removed venues from coming back. */
async function addVenues(ctx: TopUpContext, owner: Owner) {
  const photoOf = courtPhotos(ctx, owner);
  const known = ctx.state[owner].venues ?? (ctx.state[owner].setUp ? FIRST_VENUES : []);
  if (known.length && !ctx.state[owner].photos) await addMissingPhotos(ctx, owner, photoOf);
  const done = [...known];
  for (const venue of venues.filter((item) => item.owner === owner && !known.includes(item.name))) {
    await setUpVenue(ctx, venue, photoOf);
    done.push(venue.name);
    await remember(ctx, owner, { venues: [...done] });
  }
  if (!ctx.state[owner].setUp || !ctx.state[owner].photos) await remember(ctx, owner, { setUp: true, venues: done, photos: true });
}

/** The first sample courts had no picture. Only courts that still have none get one, a single time. */
async function addMissingPhotos({ call }: TopUpContext, owner: Owner, photoOf: (sport: Sport) => Promise<string>) {
  const { venues: owned } = await call(owner, "GET", "/api/hub/venues");
  for (const { id } of owned.filter((item: { name: string }) => FIRST_VENUES.includes(item.name))) {
    const { hub } = await call(owner, "GET", "/api/hub/venue", undefined, id);
    for (const court of hub.spaces.filter((item: { photoUrls: string[] }) => !item.photoUrls.length))
      await call(owner, "PUT", `/api/hub/spaces/${court.id}`, { ...court, photoUrls: [await photoOf(court.sport)] }, id);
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
  await Promise.all(owners.map((owner) => addVenues(ctx, owner)));
  const added = await Promise.all((["captain1", "captain2"] as const).map((captain) => addMatches(ctx, captain)));
  return { matches: added[0] + added[1] };
}
