/** A player takes back a join request that has no answer yet. */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
process.env.NODE_ENV = "test";
import app from "../src/app.js";
import { SupabaseRepo } from "../src/models/supabaseRepo.js";

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const captain = uid(9501), player = uid(9502), stranger = uid(9503);
let server: http.Server, base = "", matchId = "";

async function call(user: string, method: string, path: string, body?: unknown) {
  const res = await fetch(base + path, {
    method,
    headers: { Authorization: `Bearer test_token:${user}:t%40example.com`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: (await res.json()) as any };
}
const statuses = async () => (await call(player, "GET", "/api/join-requests/me")).body.requests.map((r: any) => r.status).sort();

before(async () => {
  for (const [id, role] of [[captain, "TEAM_CAPTAIN"], [player, "PLAYER"], [stranger, "PLAYER"]] as const)
    await SupabaseRepo.createProfile({ id, name: role, email: `${id}@example.com`, role });
  server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
  const made = await call(captain, "POST", "/api/matches", {
    title: "Cancel test", sport: "cricket", date: "2099-01-01", startTime: "18:00", venueName: "Court", area: "Gulberg",
    skillLevel: "beginner", totalCapacity: 10, openSlots: 4,
  });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  matchId = made.body.id;
});
after(() => {
  server.closeAllConnections();
  server.close();
});

test("only the player who asked can cancel, only once, and can ask again", async () => {
  const { id } = (await call(player, "POST", `/api/matches/${matchId}/join`, {})).body;
  assert.equal((await call(stranger, "DELETE", `/api/join-requests/${id}`)).status, 409);
  assert.equal((await fetch(`${base}/api/join-requests/${id}`, { method: "DELETE" })).status, 401);
  assert.deepEqual(await statuses(), ["PENDING"]);
  assert.equal((await call(player, "DELETE", `/api/join-requests/${id}`)).status, 200);
  assert.deepEqual(await statuses(), ["EXPIRED"]);
  const again = await call(player, "DELETE", `/api/join-requests/${id}`);
  assert.equal(again.body.code, "REQUEST_ANSWERED");
  assert.equal((await call(player, "POST", `/api/matches/${matchId}/join`, {})).status, 201);
});

test("an accepted request cannot be cancelled", async () => {
  const pending = (await call(player, "GET", "/api/join-requests/me")).body.requests.find((r: any) => r.status === "PENDING");
  assert.equal((await call(captain, "PATCH", `/api/join-requests/${pending.id}`, { action: "ACCEPT" })).status, 200);
  assert.equal((await call(player, "DELETE", `/api/join-requests/${pending.id}`)).status, 409);
  assert.ok((await statuses()).includes("ACCEPTED"));
});
