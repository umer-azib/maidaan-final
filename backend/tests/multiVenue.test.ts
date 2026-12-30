import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
process.env.NODE_ENV = "test";
import app from "../src/app.js";
import { SupabaseRepo } from "../src/models/supabaseRepo.js";
import { addUser, applyMigrations, migratedDb, migrationFiles } from "./helpers/migratedDb.js";

const id = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, "0")}`;
const FILE = "20261230000004_multiple_venues_per_owner.sql";

test("the migration keeps existing venues and applies booking and deletion rules to every venue", async () => {
  const files = migrationFiles();
  const cut = files.indexOf(FILE);
  const db = await migratedDb(files.slice(0, cut));
  const [owner, player, second] = [id(1), id(2), id(3)];
  try {
    await addUser(db, owner, "Owner", ["HUB_OWNER", "PLAYER"]);
    await addUser(db, player, "Player", ["PLAYER"]);
    await db.query(`insert into hub_owner_profiles(user_id,hub_name,location,court_count) values($1,'First','Lahore',0)`, [owner]);
    await applyMigrations(db, files.slice(cut));
    assert.equal((await db.query<any>(`select owner_id from hub_owner_profiles`)).rows[0].owner_id, owner);
    await db.query(`insert into hub_owner_profiles(user_id,owner_id,hub_name,location,court_count) values($1,$2,'Second','Lahore',1)`, [second, owner]);
    const court = (await db.query<any>(`insert into hub_courts(hub_owner_id,name,sport,approval_status) values($1,'Pitch','cricket','APPROVED') returning id`, [second])).rows[0].id;
    const slot = (await db.query<any>(`insert into hub_slots(court_id,starts_at,ends_at,price,status,booking_enabled) values($1,now()+interval '3 days',now()+interval '3 days 1 hour',1000,'AVAILABLE',true) returning id`, [court])).rows[0].id;
    await assert.rejects(db.query(`select start_venue_booking($1,$2,'safepay','FULL')`, [owner, slot]), /cannot book your own venue/);
    const booking = (await db.query<any>(`select start_venue_booking($1,$2,'safepay','FULL') b`, [player, slot])).rows[0].b;
    assert.deepEqual([booking.owner_id, booking.venue_name], [owner, "Second"]);
    // A venue cannot be moved to someone else.
    await db.query(`update hub_owner_profiles set owner_id=$1 where user_id=$2`, [player, second]);
    assert.equal((await db.query<any>(`select owner_id from hub_owner_profiles where user_id=$1`, [second])).rows[0].owner_id, owner);
    await db.exec(`delete from booking_audit_log; delete from venue_bookings; delete from auth.users where id='${owner}'`);
    assert.equal((await db.query<any>(`select count(*)::int n from hub_owner_profiles`)).rows[0].n, 0);
  } finally {
    await db.close();
  }
});

test("owners work on one venue at a time and never on someone else's", async (t) => {
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as any).port}`;
  const [owner, other] = [id(11), id(12)];
  const call = async (method: string, path: string, user: string, body?: unknown, venue?: string) => {
    const res = await fetch(base + path, {
      method,
      headers: { Authorization: `Bearer test_token:${user}:t%40example.com`, "Content-Type": "application/json", ...(venue ? { "X-Venue-Id": venue } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: (await res.json()) as any };
  };
  const venue = (name: string) => ({ name, location: "Street 1, Lahore", contactNumber: "0300 0000000", sports: ["cricket"], description: "", latitude: 31.51, longitude: 74.33, photoUrls: [], cityId: "lahore", areaId: "gulberg" });
  try {
    for (const user of [owner, other]) {
      await SupabaseRepo.createProfile({ id: user, name: "Owner", email: "o@example.com", role: "HUB_OWNER" });
      await SupabaseRepo.upsertHubOwnerProfile({ userId: user, hubName: "First", location: "Lahore", courtCount: 0, sports: ["cricket"] });
    }
    const added = await call("POST", "/api/hub/venues", owner, venue("Second"));
    assert.equal(added.status, 201, JSON.stringify(added.body));
    const second = added.body.hub.id;
    assert.notEqual(second, owner);
    assert.equal((await call("POST", "/api/hub/venues", owner, venue("second"))).status, 409);
    assert.deepEqual((await call("GET", "/api/hub/venues", owner)).body.venues.map((v: any) => v.name), ["First", "Second"]);
    await t.test("courts and approval belong to the selected venue", async () => {
      assert.equal((await call("POST", "/api/hub/courts", owner, { name: "Pitch", sport: "cricket" }, second)).status, 201);
      assert.equal((await call("GET", "/api/hub/courts", owner, undefined, second)).body.courts.length, 1);
      assert.equal((await call("GET", "/api/hub/courts", owner)).body.courts.length, 0);
      assert.equal((await call("POST", "/api/hub/verification-request", owner, undefined, second)).status, 201);
      assert.equal((await call("GET", "/api/hub/verification", owner)).body.status, "NOT_SUBMITTED");
      assert.equal((await call("GET", "/api/hub/verification", owner, undefined, second)).body.status, "PENDING");
    });
    await t.test("another owner cannot select it, and it is hidden until approved", async () => {
      for (const path of ["/api/hub/venue", "/api/hub/courts", "/api/hub/dashboard", "/api/hub/verification"])
        assert.equal((await call("GET", path, other, undefined, second)).status, 404);
      assert.equal((await call("PUT", "/api/hub/venue", other, venue("Taken"), second)).status, 404);
      assert.equal((await call("GET", `/api/hubs/${second}`, other)).status, 404);
    });
    await t.test("an approved second venue names its real owner, so messages reach them", async () => {
      const venue = (await SupabaseRepo.getHubOwnerProfile(second))!;
      venue.is_verified = true;
      (await SupabaseRepo.getProfile(owner))!.account_status = "ACTIVE";
      const shown = await call("GET", `/api/hubs/${second}`, other);
      assert.deepEqual([shown.status, shown.body.hub.id, shown.body.hub.ownerId], [200, second, owner]);
    });
  } finally {
    server.closeAllConnections();
    await new Promise<void>((r) => server.close(() => r()));
  }
});
