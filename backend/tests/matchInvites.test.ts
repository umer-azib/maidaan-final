/** Requests, re-invites, leaving and closing: real API and socket code on the real SQL. */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
process.env.NODE_ENV = "test";
import { io, type Socket } from "socket.io-client";
import type { PGlite } from "@electric-sql/pglite";
import app from "../src/app.js";
import { SupabaseRepo } from "../src/models/supabaseRepo.js";
import { setRpcRunnerForTests } from "../src/models/matchLifecycleRepo.js";
import { sweepExpiredInvites } from "../src/services/matchEvents.js";
import { initSocketServer } from "../src/socket/socketServer.js";
import { addUser, migratedDb } from "./helpers/migratedDb.js";

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const captain = uid(1), player = uid(2), rival = uid(3), otherCaptain = uid(4);
let db: PGlite, server: http.Server, base = "", matchNo = 100;
const sockets: Socket[] = [];

before(async () => {
  db = await migratedDb();
  for (const [id, name, role] of [[captain, "Cap", "TEAM_CAPTAIN"], [player, "Pat", "PLAYER"], [rival, "Riv", "PLAYER"], [otherCaptain, "Other", "TEAM_CAPTAIN"]] as const) {
    await addUser(db, id, name, [role]);
    await SupabaseRepo.createProfile({ id, name, email: `${name}@example.com`, role });
  }
  // The backend role is what the live server uses, so missing grants fail here too.
  setRpcRunnerForTests(async (name, args) => {
    const keys = Object.keys(args);
    const sql = `select ${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(",")}) r`;
    return db.transaction(async (tx) => {
      await tx.exec("set local role service_role");
      return (await tx.query<any>(sql, Object.values(args))).rows[0].r;
    });
  });
  server = http.createServer(app);
  initSocketServer(server);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
});

after(async () => {
  sockets.forEach((s) => s.disconnect());
  setRpcRunnerForTests(null);
  server.closeAllConnections();
  await new Promise<void>((r) => server.close(() => r()));
  await db.close();
});

const token = (id: string) => `test_token:${id}:t%40example.com`;
async function call(user: string, method: string, path: string, body?: unknown) {
  const res = await fetch(base + path, {
    method,
    headers: { Authorization: `Bearer ${token(user)}`, "Content-Type": "application/json" },
    body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
  });
  return { status: res.status, body: (await res.json()) as any };
}
const one = async (sql: string, args: unknown[] = []) => (await db.query<any>(sql, args)).rows[0];

async function newMatch(open = 2, total = 4): Promise<string> {
  const id = uid(matchNo++);
  await db.query(
    `insert into matches(id,captain_id,title,sport,date,start_time,venue_name,area,skill_level,total_capacity,open_slots,status)
     values($1,$2,'Test match','cricket','2099-01-01','20:00','Court','Gulberg','beginner',$3,$4,'OPEN')`,
    [id, captain, total, open],
  );
  return id;
}
const start = (matchId: string, minutes: number) =>
  db.query(`update matches set date=((now()+make_interval(mins=>$2)) at time zone 'Asia/Karachi')::date, start_time=((now()+make_interval(mins=>$2)) at time zone 'Asia/Karachi')::time where id=$1`, [matchId, minutes]);
const ask = (matchId: string, who = player) => call(who, "POST", `/api/matches/${matchId}/join`);
const decide = (requestId: string, action: "ACCEPT" | "REJECT", who = captain) => call(who, "PATCH", `/api/join-requests/${requestId}`, { action });
const state = async (matchId: string, who = player) => (await call(who, "GET", `/api/matches/${matchId}/state`)).body;
const answer = (inviteId: string, what: "open" | "join" | "decline", body?: unknown, who = player) => call(who, "POST", `/api/invites/${inviteId}/${what}`, body);

/** A rejected player: the starting point for every re-invite. */
async function rejected(open = 2, total = 4) {
  const matchId = await newMatch(open, total);
  const requestId = (await ask(matchId)).body.id as string;
  assert.equal((await decide(requestId, "REJECT")).status, 200);
  return { matchId, requestId };
}
async function invited(open = 2, total = 4) {
  const r = await rejected(open, total);
  const res = await decide(r.requestId, "ACCEPT");
  assert.equal(res.body.outcome, "INVITED", JSON.stringify(res.body));
  return { ...r, invite: res.body.invite };
}
const lapse = (inviteId: string) =>
  db.query(`update match_invites set open_by=now()-interval '1 second', expires_at=case when expires_at is null then null else now()-interval '1 second' end where id=$1`, [inviteId]);

async function listen(user: string) {
  const socket = io(base, { auth: { token: token(user) }, transports: ["websocket"], reconnection: false });
  sockets.push(socket);
  const events: any[] = [];
  socket.on("match:event", (e) => events.push(e));
  await new Promise<void>((resolve, reject) => { socket.on("connect", resolve); socket.on("connect_error", reject); });
  const waitFor = async (type: string, matchId: string) => {
    for (let i = 0; i < 100; i++) {
      const hit = events.find((e) => e.type === type && e.matchId === matchId);
      if (hit) return hit;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error(`No ${type} event`);
  };
  return { socket, events, waitFor };
}

test("a normal first approval adds the player at once and notifies them", async () => {
  const matchId = await newMatch();
  const req = await ask(matchId);
  assert.equal(req.status, 201);
  assert.deepEqual([req.body.attempt, req.body.isSpam], [1, false]);
  const res = await decide(req.body.id, "ACCEPT");
  assert.deepEqual([res.body.outcome, res.body.openSlots], ["JOINED", 1]);
  assert.equal((await state(matchId)).isParticipant, true);
  assert.equal((await one(`select count(*)::int n from notifications where match_id=$1 and user_id=$2 and type='JOIN_REQUEST_ACCEPTED'`, [matchId, player])).n, 1);
});

test("a rejected player can ask again; requests after the third are quiet spam", async () => {
  const matchId = await newMatch();
  for (let attempt = 1; attempt <= 5; attempt++) {
    const before = await state(matchId);
    assert.equal(before.nextRequestIsSpam, attempt > 3);
    const req = await ask(matchId);
    assert.deepEqual([req.status, req.body.attempt, req.body.isSpam], [201, attempt, attempt > 3]);
    const again = await ask(matchId);
    assert.deepEqual([again.status, again.body.code], [409, "DUPLICATE_REQUEST"]);
    assert.doesNotMatch(again.body.error, /Status:|REJECTED/);
    if (attempt < 5) await decide(req.body.id, "REJECT");
  }
  const counts = await one(`select count(*) filter (where user_id=$2)::int captain, count(*) filter (where user_id=$3 and type='JOIN_REQUEST_REJECTED')::int player from notifications where match_id=$1`, [matchId, captain, player]);
  assert.deepEqual(counts, { captain: 3, player: 4 });
  const list = (await call(captain, "GET", `/api/matches/${matchId}/requests`)).body.requests;
  assert.deepEqual(list.map((r: any) => [r.attempt, r.isSpam, r.status]), [[5, true, "PENDING"], [4, true, "REJECTED"], [3, false, "REJECTED"], [2, false, "REJECTED"], [1, false, "REJECTED"]]);
  // Approving from spam still works, as an invite.
  assert.equal((await decide(list[0].id, "ACCEPT")).body.outcome, "INVITED");
});

test("two taps on Request create one request", async () => {
  const matchId = await newMatch();
  const results = await Promise.all([ask(matchId), ask(matchId), ask(matchId)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409]);
});

test("approving a rejected player invites them and does not add them until Join", async () => {
  const { matchId, invite } = await invited();
  let s = await state(matchId);
  assert.deepEqual([s.isParticipant, s.openSlots, s.request.status, s.invite.status], [false, 2, "INVITED", "SENT"]);
  assert.equal((await ask(matchId)).body.code, "INVITE_ACTIVE");
  await answer(invite.id, "open");
  const joined = await answer(invite.id, "join");
  assert.deepEqual([joined.status, joined.body.openSlots], [200, 1]);
  s = await state(matchId);
  assert.deepEqual([s.isParticipant, s.request.status, s.invite], [true, "ACCEPTED", null]);
});

test("the 90 seconds start on first open and refreshing does not restart them", async () => {
  const { matchId, invite } = await invited();
  assert.equal(invite.expiresAt, null);
  assert.ok(Math.abs(Date.parse(invite.openBy) - Date.parse(invite.sentAt) - 30 * 60_000) < 1000);
  const first = await answer(invite.id, "open");
  const window = Date.parse(first.body.invite.expiresAt) - Date.parse(first.body.serverNow);
  assert.ok(window > 88_000 && window <= 90_000, String(window));
  await new Promise((r) => setTimeout(r, 60));
  const second = await answer(invite.id, "open");
  assert.equal(second.body.invite.expiresAt, first.body.invite.expiresAt);
  assert.ok(Date.parse(second.body.serverNow) > Date.parse(first.body.serverNow));
  const reload = (await call(player, "GET", "/api/invites/active")).body.invites.find((i: any) => i.matchId === matchId);
  assert.equal(reload.expiresAt, first.body.invite.expiresAt);
});

test("several re-invites in a row: one active at a time, each with its own notification and window", async () => {
  const { matchId, requestId, invite } = await invited();
  assert.equal((await decide(requestId, "ACCEPT")).body.code, "INVITE_ACTIVE");
  await answer(invite.id, "decline");
  const second = await decide(requestId, "ACCEPT");
  assert.equal(second.body.outcome, "INVITED");
  assert.notEqual(second.body.invite.id, invite.id);
  await answer(second.body.invite.id, "open");
  await lapse(second.body.invite.id);
  const third = await decide(requestId, "ACCEPT");
  assert.equal(third.body.outcome, "INVITED");
  const opened = await answer(third.body.invite.id, "open");
  assert.ok(Date.parse(opened.body.invite.expiresAt) - Date.parse(opened.body.serverNow) > 88_000);
  const n = await one(`select count(*)::int sent, count(distinct invite_id)::int distinct_sent from notifications where match_id=$1 and type='MATCH_INVITE' and user_id=$2`, [matchId, player]);
  assert.deepEqual(n, { sent: 3, distinct_sent: 3 });
  // The old invite is dead, even though a newer one is live.
  assert.equal((await answer(invite.id, "join")).body.code, "INVITE_DECLINED");
  assert.equal((await answer(second.body.invite.id, "join")).body.code, "INVITE_EXPIRED");
});

test("two taps on Re-invite send one invite", async () => {
  const { matchId, requestId } = await rejected();
  const results = await Promise.all([decide(requestId, "ACCEPT"), decide(requestId, "ACCEPT")]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await one(`select count(*)::int n from match_invites where match_id=$1`, [matchId])).n, 1);
});

test("expiry: opened and unopened invites cannot be joined, and the captain is told once", async () => {
  for (const open of [true, false]) {
    const { matchId, invite } = await invited();
    if (open) await answer(invite.id, "open");
    await lapse(invite.id);
    // Correct immediately, before any background check runs.
    assert.equal((await state(matchId)).request.status, "EXPIRED");
    const late = await answer(invite.id, "join");
    assert.deepEqual([late.status, late.body.code], [410, "INVITE_EXPIRED"]);
    assert.equal((await answer(invite.id, "open")).body.invite.status, "EXPIRED");
    await sweepExpiredInvites();
    await sweepExpiredInvites();
    assert.equal((await one(`select count(*)::int n from notifications where match_id=$1 and type='MATCH_INVITE_EXPIRED'`, [matchId])).n, 1);
    assert.equal((await one(`select status from join_requests where match_id=$1`, [matchId])).status, "EXPIRED");
  }
});

test("an invite never outlives the start of the match", async () => {
  const { matchId, requestId } = await rejected();
  await start(matchId, 10);
  const startsAt = new Date((await one(`select match_starts_at(m) s from matches m where id=$1`, [matchId])).s).getTime();
  const { invite } = (await decide(requestId, "ACCEPT")).body;
  assert.equal(Date.parse(invite.openBy), startsAt);
  await start(matchId, 1);
  const opened = (await answer(invite.id, "open")).body.invite;
  assert.ok(Date.parse(opened.expiresAt) - Date.parse(opened.openedAt) <= 60_000);
});

test("declining: idempotent, visible to the captain, and cannot be joined afterwards", async () => {
  const { matchId, invite } = await invited();
  const results = await Promise.all([answer(invite.id, "decline"), answer(invite.id, "decline")]);
  assert.deepEqual(results.map((r) => r.status), [200, 200]);
  assert.equal((await one(`select count(*)::int n from notifications where match_id=$1 and type='MATCH_INVITE_DECLINED'`, [matchId])).n, 1);
  const [row] = (await call(captain, "GET", `/api/matches/${matchId}/requests`)).body.requests;
  assert.deepEqual([row.status, row.activeInvite], ["DECLINED", null]);
  assert.equal((await answer(invite.id, "join")).body.code, "INVITE_DECLINED");
});

test("the opt-out is enforced by the server for that match only", async () => {
  const { matchId, requestId, invite } = await invited();
  await answer(invite.id, "decline", { dontInviteAgain: true });
  const blocked = await decide(requestId, "ACCEPT");
  assert.deepEqual([blocked.status, blocked.body.code], [409, "INVITES_BLOCKED"]);
  assert.equal((await state(matchId)).invitesBlocked, true);
  await invited(); // another match is not affected
  // Asking again is the player's own choice and allows an answer.
  const again = await ask(matchId);
  assert.equal(again.status, 201);
  assert.equal((await decide(again.body.id, "ACCEPT")).body.outcome, "INVITED");
});

test("the opt-out still counts when the invite has just expired", async () => {
  const { requestId, invite } = await invited();
  await answer(invite.id, "open");
  await lapse(invite.id);
  assert.equal((await answer(invite.id, "decline", { dontInviteAgain: true })).status, 200);
  assert.equal((await decide(requestId, "ACCEPT")).body.code, "INVITES_BLOCKED");
});

test("two taps on Join add the player once", async () => {
  const { matchId, invite } = await invited();
  const results = await Promise.all([answer(invite.id, "join"), answer(invite.id, "join")]);
  assert.deepEqual(results.map((r) => r.status), [200, 200]);
  assert.deepEqual(await one(`select open_slots, (select count(*)::int from match_participants where match_id=$1) n from matches where id=$1`, [matchId]), { open_slots: 1, n: 1 });
});

test("invites do not hold a spot: a full match gives a clear message", async () => {
  const { matchId, requestId, invite } = await invited(1, 2);
  await answer(invite.id, "open");
  const other = await ask(matchId, rival);
  assert.equal((await decide(other.body.id, "ACCEPT")).body.outcome, "JOINED");
  const late = await answer(invite.id, "join");
  assert.deepEqual([late.status, late.body.code], [409, "MATCH_FULL"]);
  assert.match(late.body.error, /filled up/);
  await answer(invite.id, "decline");
  assert.equal((await decide(requestId, "ACCEPT")).body.code, "MATCH_FULL");
});

test("two players taking the last spot: one gets it", async () => {
  const matchId = await newMatch(1, 2);
  const [a, b] = [await ask(matchId), await ask(matchId, rival)];
  const results = await Promise.all([decide(a.body.id, "ACCEPT"), decide(b.body.id, "ACCEPT")]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await one(`select count(*)::int n from match_participants where match_id=$1`, [matchId])).n, 1);
});

test("cancelling notifies everyone affected and ends requests and invites", async () => {
  const { matchId, invite } = await invited();
  const other = await ask(matchId, rival);
  await decide(other.body.id, "ACCEPT");
  assert.equal((await call(otherCaptain, "POST", `/api/matches/${matchId}/cancel`)).status, 403);
  assert.equal((await call(captain, "POST", `/api/matches/${matchId}/cancel`)).body.matchStatus, "CANCELLED");
  assert.equal((await call(captain, "POST", `/api/matches/${matchId}/cancel`)).body.code, "MATCH_CANCELLED");
  const told = (await db.query<any>(`select user_id from notifications where match_id=$1 and type='MATCH_CANCELLED' order by 1`, [matchId])).rows;
  assert.deepEqual(told.map((r) => r.user_id), [player, rival]);
  for (const what of ["join"] as const) assert.equal((await answer(invite.id, what)).body.code, "MATCH_CANCELLED");
  assert.equal((await ask(matchId)).body.code, "MATCH_CANCELLED");
  assert.equal((await call(rival, "POST", `/api/matches/${matchId}/leave`)).body.code, "MATCH_CANCELLED");
  assert.deepEqual((await call(player, "GET", "/api/invites/active")).body.invites.filter((i: any) => i.matchId === matchId), []);
});

test("a match can be completed only after it starts, and counts once as played", async () => {
  const matchId = await newMatch();
  await db.query(`insert into player_profiles(user_id,preferred_sports,skill_level,primary_location) values($1,'{cricket}','advanced','Gulberg') on conflict do nothing`, [player]);
  await decide((await ask(matchId)).body.id, "ACCEPT");
  assert.equal((await call(captain, "POST", `/api/matches/${matchId}/complete`)).body.code, "MATCH_NOT_STARTED");
  await start(matchId, -5);
  assert.equal((await call(captain, "POST", `/api/matches/${matchId}/cancel`)).body.code, "MATCH_CLOSED");
  assert.equal((await ask(matchId, rival)).body.code, "MATCH_CLOSED");
  assert.equal((await call(captain, "POST", `/api/matches/${matchId}/complete`)).body.matchStatus, "COMPLETED");
  assert.equal((await call(captain, "POST", `/api/matches/${matchId}/complete`)).status, 409);
  assert.equal((await one(`select matches_played from player_profiles where user_id=$1`, [player])).matches_played, 1);
  const mine = (await call(player, "GET", "/api/matches/mine")).body.matches.find((m: any) => m.id === matchId);
  assert.deepEqual([mine.status, mine.isCaptain], ["COMPLETED", false]);
});

test("leaving reopens the spot, removes chat access and allows a normal new request", async () => {
  const matchId = await newMatch(1, 2);
  await decide((await ask(matchId)).body.id, "ACCEPT");
  assert.equal((await state(matchId)).matchStatus, "FULL");
  const room = (await one(`insert into chat_rooms(type,match_id) values('GROUP',$1) returning id`, [matchId])).id;
  await db.query(`insert into chat_room_members(room_id,user_id) values($1,$2),($1,$3)`, [room, player, captain]);
  assert.equal((await call(player, "GET", `/api/matches/${matchId}/roster`)).body.players.length, 2);
  const results = await Promise.all([call(player, "POST", `/api/matches/${matchId}/leave`), call(player, "POST", `/api/matches/${matchId}/leave`)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const s = await state(matchId);
  assert.deepEqual([s.isParticipant, s.openSlots, s.matchStatus, s.request.status], [false, 1, "OPEN", "LEFT"]);
  assert.deepEqual((await db.query<any>(`select user_id from chat_room_members where room_id=$1`, [room])).rows.map((r) => r.user_id), [captain]);
  assert.equal((await one(`select count(*)::int n from notifications where match_id=$1 and user_id=$2 and type='MATCH_PLAYER_LEFT'`, [matchId, captain])).n, 1);
  assert.equal((await decide((await ask(matchId)).body.id, "ACCEPT")).body.outcome, "JOINED");
});

test("nobody can answer, read or decide for someone else", async () => {
  const { matchId, requestId, invite } = await invited();
  for (const what of ["open", "join", "decline"] as const) assert.equal((await answer(invite.id, what, {}, rival)).status, 404);
  assert.equal((await answer(invite.id, "join", {}, captain)).status, 404);
  assert.equal((await decide(requestId, "ACCEPT", otherCaptain)).status, 403);
  assert.equal((await decide(requestId, "ACCEPT", player)).status, 403);
  assert.ok(!(await call(rival, "GET", "/api/invites/active")).body.invites.some((i: any) => i.matchId === matchId));
  const s = await state(matchId, rival);
  assert.deepEqual([s.request, s.invite], [null, null]);
  for (const role of ["anon", "authenticated"]) {
    await assert.rejects(db.transaction(async (tx) => { await tx.exec(`set local role ${role}`); await tx.query(`select * from match_invites`); }), /permission denied/);
    await assert.rejects(db.transaction(async (tx) => { await tx.exec(`set local role ${role}`); await tx.query(`select join_match_invite($1,$2)`, [invite.id, player]); }), /permission denied/);
  }
});

test("live updates reach both people and nobody else; a reconnect loads the right state", async () => {
  const [p, c, r] = [await listen(player), await listen(captain), await listen(rival)];
  const { matchId, requestId, invite } = await invited();
  for (const type of ["REQUEST_SENT", "REQUEST_REJECTED", "INVITE_SENT"]) { await p.waitFor(type, matchId); await c.waitFor(type, matchId); }
  await answer(invite.id, "open");
  await c.waitFor("INVITE_OPENED", matchId);
  // Offline while the invite is declined on another device and a new one arrives.
  p.socket.disconnect();
  await answer(invite.id, "decline");
  await c.waitFor("INVITE_DECLINED", matchId);
  const next = (await decide(requestId, "ACCEPT")).body.invite;
  const back = await listen(player);
  const active = (await call(player, "GET", "/api/invites/active")).body.invites.filter((i: any) => i.matchId === matchId);
  assert.deepEqual(active.map((i: any) => [i.id, i.status]), [[next.id, "SENT"]]);
  await lapse(next.id);
  await sweepExpiredInvites();
  await back.waitFor("INVITE_EXPIRED", matchId);
  await c.waitFor("INVITE_EXPIRED", matchId);
  const last = (await decide(requestId, "ACCEPT")).body.invite;
  await answer(last.id, "join");
  await c.waitFor("INVITE_JOINED", matchId);
  await call(player, "POST", `/api/matches/${matchId}/leave`);
  await c.waitFor("PLAYER_LEFT", matchId);
  await call(captain, "POST", `/api/matches/${matchId}/cancel`);
  await c.waitFor("MATCH_CANCELLED", matchId);
  assert.equal(r.events.length, 0);
});
