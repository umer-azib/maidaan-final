import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
process.env.NODE_ENV = "test";
import app from "../src/app.js";
import { SupabaseRepo } from "../src/models/supabaseRepo.js";
import { addUser, applyMigrations, migratedDb, migrationFiles } from "./helpers/migratedDb.js";

const id = (n: number) => `00000000-0000-0000-0000-${String(8100 + n).padStart(12, "0")}`;

test("existing players keep their level on every selected sport", async () => {
  const files = migrationFiles();
  const cut = files.indexOf("20261230000001_player_sport_skills.sql");
  const db = await migratedDb(files.slice(0, cut));
  try {
    await addUser(db, id(1), "Existing Player", ["PLAYER"]);
    await db.query(`insert into player_profiles(user_id,preferred_sports,skill_level,primary_location) values($1,'{padel,cricket}','advanced','Gulberg')`, [id(1)]);
    await applyMigrations(db, files.slice(cut));
    const read = async () => (await db.query<any>(`select sport_skills,skill_level from player_profiles`)).rows[0];
    assert.deepEqual((await read()).sport_skills, { padel: "advanced", cricket: "advanced" });
    // Removed sports lose their level and skill_level follows the first sport.
    await db.query(`update player_profiles set preferred_sports='{football,padel}', sport_skills='{"football":"beginner","padel":"advanced","cricket":"advanced"}'`);
    assert.deepEqual(await read(), { sport_skills: { football: "beginner", padel: "advanced" }, skill_level: "beginner" });
    await assert.rejects(db.query(`update player_profiles set sport_skills='{"football":"expert"}'`), /valid skill level/);
  } finally {
    await db.close();
  }
});

test("the profile API needs a level for every sport and captains see the match sport's level", async (t) => {
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as any).port}`;
  const [player, captain] = [id(2), id(3)];
  const call = async (method: string, path: string, user: string, body?: unknown) => {
    const res = await fetch(base + path, {
      method,
      headers: { Authorization: `Bearer test_token:${user}:t%40example.com`, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: (await res.json()) as any };
  };
  const profile = { primaryLocation: "Gulberg, Lahore", phone: "03001234567", cityId: "lahore", areaId: "gulberg", avatarUrl: "" };
  try {
    await SupabaseRepo.createProfile({ id: player, name: "Skill Player", email: "p@example.com", role: "PLAYER" });
    await SupabaseRepo.createProfile({ id: captain, name: "Skill Captain", email: "c@example.com", role: "TEAM_CAPTAIN" });
    await t.test("a missing or unknown level is refused", async () => {
      for (const sportSkills of [{ cricket: "advanced" }, { cricket: "advanced", football: "expert" }, []]) {
        const res = await call("PUT", "/api/profile/player", player, { ...profile, preferredSports: ["cricket", "football"], sportSkills });
        assert.equal(res.status, 400);
      }
    });
    await t.test("levels are saved separately and extra sports are ignored", async () => {
      const res = await call("PUT", "/api/profile/player", player, {
        ...profile,
        preferredSports: ["cricket", "football", "cricket"],
        sportSkills: { cricket: "advanced", football: "beginner", padel: "advanced" },
      });
      assert.equal(res.status, 200);
      assert.deepEqual(res.body.profile.preferredSports, ["cricket", "football"]);
      assert.deepEqual(res.body.profile.sportSkills, { cricket: "advanced", football: "beginner" });
      const me = await call("GET", "/api/profile/me", player);
      assert.deepEqual(me.body.playerProfile.sportSkills, { cricket: "advanced", football: "beginner" });
    });
    await t.test("the captain sees the level for that match's sport", async () => {
      for (const [sport, expected] of [["football", "beginner"], ["cricket", "advanced"], ["padel", null]] as const) {
        const match = await SupabaseRepo.createMatch({ captainId: captain, sport, title: `${sport} match`, date: "2099-01-01", startTime: "20:00", venueName: "Test court", area: "Gulberg", skillLevel: "beginner", totalCapacity: 4, openSlots: 2 });
        assert.equal((await call("POST", `/api/matches/${match.id}/join`, player, {})).status, 201);
        const list = await call("GET", `/api/matches/${match.id}/requests`, captain);
        assert.equal(list.body.requests[0].skillLevel, expected);
      }
    });
  } finally {
    await new Promise<void>((r) => server.close(() => r()));
  }
});
