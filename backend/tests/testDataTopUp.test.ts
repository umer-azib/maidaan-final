/** The seed command must only ever add. Runs the real API on the in-memory store, with a movable clock. */
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import { fileURLToPath } from "node:url";
process.env.NODE_ENV = "test";
import app from "../src/app.js";
import { supabaseAdmin } from "../src/lib/supabase.js";
import { SupabaseRepo } from "../src/models/supabaseRepo.js";
import { SLOT_DAYS, matches, slotTimes, venues, type AccountKey } from "../scripts/testData/content.js";
import { topUp, type Call, type SeedState } from "../scripts/testData/topUp.js";

const ROLES = { admin1: "ADMIN", owner1: "HUB_OWNER", owner2: "HUB_OWNER", captain1: "TEAM_CAPTAIN", captain2: "TEAM_CAPTAIN", player1: "PLAYER", player2: "PLAYER", player3: "PLAYER", player4: "PLAYER" } as const;
const keys = Object.keys(ROLES) as AccountKey[];
const ids = Object.fromEntries(keys.map((key, i) => [key, `00000000-0000-4000-a000-${String(i + 1).padStart(12, "0")}`])) as Record<AccountKey, string>;
const DAY = 86400_000;

test("cleanup is switched off, even with --yes", () => {
  const file = fileURLToPath(new URL("../scripts/testData/cleanup.ts", import.meta.url));
  for (const args of [[], ["--yes"]]) {
    const run = spawnSync(process.execPath, ["--import", "tsx", file, ...args], { encoding: "utf8" });
    assert.equal(run.status, 1);
    assert.match(run.stderr, /switched off.*nothing was removed/i);
  }
  assert.doesNotMatch(fs.readFileSync(file, "utf8"), /import|require|fetch/);
  const dir = new URL("../scripts/testData/", import.meta.url);
  for (const name of ["seed.ts", "topUp.ts", "shared.ts"])
    assert.doesNotMatch(fs.readFileSync(new URL(name, dir), "utf8"), /\.delete\(|deleteUser|\.remove\(|"DELETE"|password: .*update/, name);
});

test("the seed only adds: edits, removals and cancellations stay as the user left them", async (t) => {
  mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-03-01T07:00:00Z") });
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as any).port}`;
  let log: string[] = [];
  const http_: Call = async (who, method, path, body, venueId) => {
    const res = await fetch(base + path, {
      method,
      headers: { Authorization: `Bearer test_token:${ids[who]}:t%40example.com`, "Content-Type": "application/json", ...(venueId ? { "X-Venue-Id": venueId } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = (await res.json()) as any;
    if (!res.ok) throw new Error(`${who} ${method} ${path}: ${res.status} ${data.error || ""}`);
    return data;
  };
  // Joining runs in the database and photos go to storage, so only those calls are recorded, not sent.
  const call: Call = async (who, method, path, body, venueId) => {
    if (method !== "GET") log.push(`${method} ${path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ":id")}`);
    if (path.endsWith("/join") || path.startsWith("/api/join-requests/")) return { id: "request" } as any;
    if (path.endsWith("/photo")) return { url: supabaseAdmin.storage.from("profile-photos").getPublicUrl(`${ids[who]}/a.png`).data.publicUrl } as any;
    return http_(who, method, path, body, venueId);
  };
  const state = Object.fromEntries(keys.map((key) => [key, {}])) as Record<AccountKey, SeedState>;
  const run = async () => {
    log = [];
    return topUp({ call, ids, state, save: async () => {} });
  };
  const ownerVenues = async (owner: AccountKey) => {
    const { venues: owned } = await http_(owner, "GET", "/api/hub/venues");
    return Promise.all(owned.map(async (v: any) => (await http_(owner, "GET", "/api/hub/venue", undefined, v.id)).hub));
  };
  const captainMatches = async (who: AccountKey) => (await http_(who, "GET", "/api/captain/matches")).matches as any[];
  /** Everything the seed could touch, so two moments can be compared row by row. */
  const snapshot = async () => {
    const rows = new Map<string, string>();
    for (const key of keys) rows.set(`profile ${key}`, JSON.stringify(await http_(key, "GET", "/api/profile/me")));
    for (const key of ["captain1", "captain2"] as const) {
      rows.set(`team ${key}`, JSON.stringify(await http_(key, "GET", "/api/captain/team/members")));
      for (const match of await captainMatches(key)) rows.set(`match ${match.id}`, JSON.stringify(match));
    }
    for (const key of ["owner1", "owner2"] as const)
      for (const { slots, spaces, ...hub } of await ownerVenues(key)) {
        rows.set(`venue ${hub.id ?? hub.user_id}`, JSON.stringify(hub));
        for (const row of [...slots, ...spaces]) rows.set(`row ${row.id}`, JSON.stringify(row));
      }
    return rows;
  };
  const unchanged = (before: Map<string, string>, after: Map<string, string>) => {
    for (const [key, value] of before) assert.equal(after.get(key), value, `${key} changed or was removed`);
  };
  const courts = venues.reduce((sum, venue) => sum + venue.courts.length, 0);
  try {
    for (const key of keys) await SupabaseRepo.createProfile({ id: ids[key], name: key, email: `${key}@example.com`, role: ROLES[key] });

    await t.test("the first run creates everything once", async () => {
      assert.deepEqual(await run(), { slots: courts * SLOT_DAYS * slotTimes.length, matches: matches.length });
      assert.equal((await ownerVenues("owner1")).length + (await ownerVenues("owner2")).length, venues.length);
      const before = await snapshot();
      assert.deepEqual(await run(), { slots: 0, matches: 0 });
      assert.deepEqual(log, [], "a second run writes nothing");
      assert.deepEqual(await snapshot(), before);
    });

    await t.test("edits made in the app survive, now and after the dates pass", async () => {
      await http_("player2", "PUT", "/api/profile/player", { preferredSports: ["cricket"], sportSkills: { cricket: "advanced" }, primaryLocation: "Edited Street, Lahore", phone: "0300 1111111", cityId: "lahore", avatarUrl: "" });
      await http_("captain1", "PATCH", "/api/captain/team", { name: "Edited Team" });
      const team = (await http_("captain1", "GET", "/api/captain/team/members")).members.find((m: any) => m.memberRole !== "CAPTAIN");
      await http_("captain1", "DELETE", `/api/captain/team/members/${team.userId}`);
      const [venue, other] = await ownerVenues("owner1");
      const venueId = venue.id ?? venue.user_id, otherId = other.id ?? other.user_id;
      await http_("owner1", "PUT", "/api/hub/venue", { name: "Edited Venue", location: "Edited Street, Lahore", contactNumber: "0300 2222222", sports: venue.sports, description: "Edited", latitude: 31.5, longitude: 74.3, photoUrls: [], cityId: "lahore", areaId: venue.areaId }, venueId);
      const court = venue.spaces[0];
      const { id: courtId, hubOwnerId: _o, createdAt: _c, updatedAt: _u, ...courtFields } = court;
      await http_("owner1", "PUT", `/api/hub/spaces/${courtId}`, { ...courtFields, name: "Edited Court" }, venueId);
      const own = venue.slots.filter((s: any) => s.courtId === courtId);
      const last = own.at(-1);
      const lastDate = new Date(Date.parse(last.startsAt) + 5 * 3600_000).toISOString().slice(0, 10);
      await http_("owner1", "PUT", `/api/hub/slots/${last.id}`, { date: lastDate, startTime: "21:00", endTime: "22:00", courtId, price: 7777, bookingEnabled: false }, venueId);
      const removed = own[0];
      await http_("owner1", "DELETE", `/api/hub/slots/${removed.id}`, undefined, venueId);
      // A whole court that the owner removed.
      const gone = other.spaces[0];
      for (const slot of other.slots.filter((s: any) => s.courtId === gone.id)) await http_("owner1", "DELETE", `/api/hub/slots/${slot.id}`, undefined, otherId);
      await http_("owner1", "DELETE", `/api/hub/spaces/${gone.id}`, undefined, otherId);
      // A court and slot the owner added.
      const extra = (await http_("owner1", "POST", "/api/hub/spaces", { ...courtFields, name: "My own court", areaName: "Mine" }, venueId)).space;
      await http_("owner1", "POST", "/api/hub/slots", { date: lastDate, startTime: "10:00", endTime: "11:00", courtId: extra.id, price: 900, bookingEnabled: false }, venueId);
      const cancelled = (await captainMatches("captain1")).find((m) => m.title === "Model Town 5-a-side");
      // Cancelling runs in the database, so show the cancelled status through the same list the app reads.
      const list = SupabaseRepo.getCaptainMatches.bind(SupabaseRepo);
      mock.method(SupabaseRepo, "getCaptainMatches", async (id: string) =>
        (await list(id)).map((m) => (m.id === cancelled.id ? { ...m, status: "CANCELLED" } : m)));

      const edited = await snapshot();
      assert.deepEqual(await run(), { slots: 0, matches: 0 });
      assert.deepEqual(log, [], "nothing is put back");
      assert.deepEqual(await snapshot(), edited);

      // Three days later: three new days of slots, no match has passed yet.
      mock.timers.tick(3 * DAY);
      const later = await run();
      assert.deepEqual(later, { slots: (courts - 1) * 3 * slotTimes.length, matches: 0 });
      assert.ok(log.every((line) => line === "POST /api/hub/slots"), log.join());
      unchanged(edited, await snapshot());
      const now = (await ownerVenues("owner1")).find((v) => (v.id ?? v.user_id) === venueId)!;
      assert.equal(now.hub_name ?? now.name, "Edited Venue");
      const added = now.slots.filter((s: any) => s.courtId === courtId && !own.some((o: any) => o.id === s.id));
      assert.ok(added.length === 6 && added.every((s: any) => s.price === 7777), "new slots use the edited price");
      assert.equal(now.slots.filter((s: any) => s.courtId === extra.id).length, 1, "the owner's own court is left alone");
      assert.equal(now.slots.some((s: any) => s.startsAt === removed.startsAt && s.courtId === courtId), false);
    });

    await t.test("a match is added again only after its date has passed", async () => {
      const before = await snapshot();
      mock.timers.tick(3 * DAY); // midday, six days after the start
      const due = matches.filter((m) => m.inDays < 6 || (m.inDays === 6 && m.startTime < "12:00")).length;
      assert.equal((await run()).matches, due);
      assert.ok(log.every((line) => /^POST \/api\/(hub\/slots|matches|matches\/:id\/join)$|^PATCH \/api\/join-requests\/request$/.test(line)), log.join());
      unchanged(before, await snapshot());
      const all = [...(await captainMatches("captain1")), ...(await captainMatches("captain2"))];
      assert.equal(all.length, matches.length + due, "old matches are kept");
      assert.equal((await run()).matches, 0);
      mock.timers.tick(20 * DAY);
      const longAfter = await snapshot();
      assert.deepEqual(await run(), { slots: (courts - 1) * SLOT_DAYS * slotTimes.length, matches: matches.length });
      unchanged(longAfter, await snapshot());
    });
  } finally {
    mock.reset();
    mock.timers.reset();
    server.closeAllConnections();
    await new Promise<void>((r) => server.close(() => r()));
  }
});
