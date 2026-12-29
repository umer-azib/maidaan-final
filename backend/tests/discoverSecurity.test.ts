import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import app from "../src/app.js";
import { SupabaseRepo } from "../src/models/supabaseRepo.js";
import { VenueRepo } from "../src/models/venueRepo.js";
import { searchHubsTool } from "../src/agents/tools/searchHubsTool.js";

process.env.NODE_ENV = "test";

test("Discover enforces verified active hubs server-side and keeps owner/admin boundaries", async (t) => {
  const ids = {
    player: "00000000-0000-0000-0000-000000008101",
    ownerA: "00000000-0000-0000-0000-000000008102",
    ownerB: "00000000-0000-0000-0000-000000008103",
    suspendedOwner: "00000000-0000-0000-0000-000000008104",
    admin: "00000000-0000-0000-0000-000000008105",
    captain: "00000000-0000-0000-0000-000000008106",
  };
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as any).port}`;
  async function request(path: string, id = ids.player) {
    const response = await fetch(base + path, {
      headers: { Authorization: `Bearer test_token:${id}:security%40example.com` },
    });
    return { status: response.status, body: (await response.json()) as any };
  }

  try {
    for (const id of Object.values(ids)) {
      const profile = await SupabaseRepo.createProfile({ id, role: "PLAYER", name: "Security test", email: "security@example.com" });
      profile.account_status = "ACTIVE";
    }
    await SupabaseRepo.addRole(ids.ownerA, "HUB_OWNER");
    await SupabaseRepo.addRole(ids.ownerB, "HUB_OWNER");
    await SupabaseRepo.addRole(ids.suspendedOwner, "HUB_OWNER");
    await SupabaseRepo.addRole(ids.admin, "ADMIN");
    await SupabaseRepo.addRole(ids.captain, "TEAM_CAPTAIN");

    for (const [id, name] of [
      [ids.ownerA, "Verified active hub"],
      [ids.ownerB, "Unverified hub"],
      [ids.suspendedOwner, "Suspended hub"],
    ] as const) {
      await SupabaseRepo.upsertHubOwnerProfile({ userId: id, hubName: name, sports: ["cricket"], location: "Gulberg, Lahore", cityId: "lahore", areaId: "gulberg", courtCount: 1 });
      await VenueRepo.saveDetails(id, { hubName: name, sports: ["cricket"], location: "Gulberg, Lahore", contactNumber: "+923001234567", cityId: "lahore", areaId: "gulberg", latitude: 31.5, longitude: 74.3, description: `${name} private owner data`, photoUrls: [] });
    }
    const verification = await SupabaseRepo.createHubVerificationRequest(ids.ownerA);
    await SupabaseRepo.reviewHubVerification({ requestId: verification.id, adminId: ids.admin, action: "APPROVE" });
    const suspended = await SupabaseRepo.getProfile(ids.suspendedOwner);
    assert.ok(suspended);
    suspended.account_status = "SUSPENDED";

    await t.test("unauthenticated direct API request cannot bypass the frontend", async () => {
      const response = await fetch(base + "/api/hubs?city=lahore");
      assert.equal(response.status, 401);
    });

    await t.test("public Discover includes verified active hubs only; filters cannot widen results", async () => {
      const result = await request("/api/hubs?city=lahore&area=gulberg&sport=cricket&search=hub");
      assert.equal(result.status, 200);
      assert.deepEqual(result.body.hubs.map((hub: any) => hub.id), [ids.ownerA]);
      assert.equal((await request(`/api/hubs/${ids.ownerB}`)).status, 404);
      assert.equal((await request(`/api/hubs/${ids.suspendedOwner}`)).status, 404);
      assert.equal((await VenueRepo.publicHubs()).some((hub) => hub.id === ids.ownerB), false);
    });

    await t.test("agent hub search cannot opt out of verification filtering", async () => {
      const results = await searchHubsTool({ verifiedOnly: false });
      assert.deepEqual(results.hubs.map((hub) => hub.id), [ids.ownerA]);
    });

    await t.test("owners retain own management data and cannot select another owner's data by ID", async () => {
      const own = await request("/api/hub/venue?userId=" + ids.ownerB, ids.ownerA);
      assert.equal(own.status, 200);
      assert.equal(own.body.hub.id, ids.ownerA);
      assert.match(own.body.hub.description, /Verified active hub private owner data/);
      const other = await request("/api/hubs/" + ids.ownerB, ids.ownerA);
      assert.equal(other.status, 404);
    });

    await t.test("ordinary user cannot access admin moderation information", async () => {
      assert.equal((await request("/api/admin/hubs")).status, 403);
      const admin = await request("/api/admin/hubs", ids.admin);
      assert.equal(admin.status, 200);
      assert.ok(admin.body.hubs.some((hub: any) => hub.id === ids.ownerB));
    });

    await t.test("guessed match IDs cannot expose expired fixtures via detail API", async () => {
      const oldMatch = await SupabaseRepo.createMatch({
        captainId: ids.captain,
        sport: "cricket",
        title: "Expired fixture",
        date: "2020-01-01",
        startTime: "18:00",
        venueName: "Private test venue",
        area: "Lahore",
        skillLevel: "intermediate",
        totalCapacity: 10,
        openSlots: 2,
      });
      assert.equal((await request(`/api/matches/${oldMatch.id}`)).status, 404);
    });
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("only the public map page can be embedded, and only by the app in production", async () => {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as any).port}`;
  const saved = { mode: process.env.NODE_ENV, origins: process.env.ALLOWED_ORIGINS };
  try {
    const health = await fetch(`${base}/api/health`);
    assert.equal(health.headers.get("x-frame-options"), "DENY");
    process.env.NODE_ENV = "production";
    process.env.ALLOWED_ORIGINS = "https://app.example.test";
    const map = await fetch(`${base}/maps/view`);
    assert.equal(map.status, 200);
    assert.equal(map.headers.get("x-frame-options"), null);
    assert.equal(map.headers.get("content-security-policy"), "frame-ancestors 'self' https://app.example.test");
  } finally {
    process.env.NODE_ENV = saved.mode;
    if (saved.origins === undefined) delete process.env.ALLOWED_ORIGINS;
    else process.env.ALLOWED_ORIGINS = saved.origins;
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
