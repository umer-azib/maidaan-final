import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";

test("public court and roster SELECT policy preserves verified discovery and owner access", async (t) => {
  const db = new PGlite();
  const ids = {
    player: "00000000-0000-0000-0000-000000009001",
    captain: "00000000-0000-0000-0000-000000009002",
    owner: "00000000-0000-0000-0000-000000009003",
    otherOwner: "00000000-0000-0000-0000-000000009004",
    suspended: "00000000-0000-0000-0000-000000009005",
    thirdOwner: "00000000-0000-0000-0000-000000009006",
    verifiedCourt: "00000000-0000-0000-0000-000000009101",
    ownDraftCourt: "00000000-0000-0000-0000-000000009102",
    otherDraftCourt: "00000000-0000-0000-0000-000000009103",
    team: "00000000-0000-0000-0000-000000009201",
    activeMember: "00000000-0000-0000-0000-000000009202",
    leftMember: "00000000-0000-0000-0000-000000009203",
  };

  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

    create table public.profiles(id uuid primary key, account_status text not null);
    alter table public.profiles enable row level security;
    create policy "Users view own test profile" on public.profiles
      for select to authenticated using (id = auth.uid());

    create table public.user_roles(user_id uuid, role text, status text);
    alter table public.user_roles enable row level security;
    create policy "Users view own test roles" on public.user_roles
      for select to authenticated using (user_id = auth.uid());

    create table public.hub_owner_profiles(user_id uuid, is_verified boolean);
    alter table public.hub_owner_profiles enable row level security;
    create policy "Owners view own test hub" on public.hub_owner_profiles
      for select to authenticated using (user_id = auth.uid());

    create table public.hub_courts(id uuid primary key, hub_owner_id uuid);
    alter table public.hub_courts enable row level security;
    create policy "Authenticated users can view hub courts" on public.hub_courts
      for select to authenticated using (true);

    create table public.teams(id uuid primary key, captain_id uuid);
    alter table public.teams enable row level security;
    create table public.team_members(id uuid primary key, team_id uuid, user_id uuid, status text);
    alter table public.team_members enable row level security;
    create policy "Authenticated users can view team members" on public.team_members
      for select to authenticated using (true);

    grant usage on schema public, auth to authenticated;
    grant execute on function auth.uid() to authenticated;
    grant select on all tables in schema public to authenticated;
  `);

  await db.query(
    `insert into public.profiles values
      ($1,'ACTIVE'),($2,'ACTIVE'),($3,'ACTIVE'),($4,'ACTIVE'),($5,'SUSPENDED'),($6,'ACTIVE')`,
    [ids.player, ids.captain, ids.owner, ids.otherOwner, ids.suspended, ids.thirdOwner],
  );
  await db.query(
    `insert into public.user_roles values($1,'TEAM_CAPTAIN','ACTIVE')`,
    [ids.captain],
  );
  await db.query(
    `insert into public.hub_owner_profiles values
      ($1,false),($2,true),($3,false)`,
    [ids.owner, ids.otherOwner, ids.thirdOwner],
  );
  await db.query(
    `insert into public.hub_courts values
      ($1,$2),($3,$4),($5,$6)`,
    [ids.verifiedCourt, ids.otherOwner, ids.ownDraftCourt, ids.owner, ids.otherDraftCourt, ids.thirdOwner],
  );
  await db.query(`insert into public.teams values($1,$2)`, [ids.team, ids.captain]);
  await db.query(
    `insert into public.team_members values
      ('00000000-0000-0000-0000-000000009211',$1,$2,'ACTIVE'),
      ('00000000-0000-0000-0000-000000009212',$1,$3,'LEFT')`,
    [ids.team, ids.player, ids.leftMember],
  );

  const migration = fs.readFileSync(
    new URL("../../supabase/migrations/20261023000001_restrict_public_roster_and_courts.sql", import.meta.url),
    "utf8",
  );
  await db.exec(migration);

  async function asUser<T extends Record<string, unknown> = Record<string, unknown>>(
    userId: string,
    sql: string,
  ) {
    await db.exec("begin; set local role authenticated;");
    try {
      await db.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
      return await db.query<T>(sql);
    } finally {
      await db.exec("rollback;");
    }
  }

  await t.test("active player sees verified courts and active roster rows only", async () => {
    const courts = await asUser(ids.player, "select id from public.hub_courts order by id");
    assert.deepEqual(courts.rows.map((row) => row.id), [ids.verifiedCourt]);
    const roster = await asUser(ids.player, "select status from public.team_members");
    assert.deepEqual(roster.rows.map((row) => row.status), ["ACTIVE"]);
  });

  await t.test("active hub owner can still read own unverified court", async () => {
    const courts = await asUser(ids.owner, "select id from public.hub_courts order by id");
    assert.deepEqual(courts.rows.map((row) => row.id), [ids.verifiedCourt, ids.ownDraftCourt]);
  });

  await t.test("active captain can read all roster states for their own team", async () => {
    const roster = await asUser(ids.captain, `select status from public.team_members where team_id = '${ids.team}'::uuid order by status`);
    assert.deepEqual(roster.rows.map((row) => row.status), ["ACTIVE", "LEFT"]);
  });

  await t.test("suspended viewer cannot read courts or roster rows", async () => {
    const courts = await asUser(ids.suspended, "select id from public.hub_courts");
    const roster = await asUser(ids.suspended, "select id from public.team_members");
    assert.equal(courts.rows.length, 0);
    assert.equal(roster.rows.length, 0);
  });

  await t.test("helpers have pinned paths and authenticated-only execution", async () => {
    const result = await db.query<any>(`select p.proname, p.prosecdef, p.proconfig,
      has_function_privilege('anon', p.oid, 'EXECUTE') as anon_exec,
      has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_exec
      from pg_proc p where p.proname in ('maidaan_can_view_hub_court','maidaan_is_active_team_captain') order by p.proname`);
    assert.equal(result.rows.length, 2);
    for (const helper of result.rows) {
      assert.equal(helper.prosecdef, true);
      assert.ok(helper.proconfig.some((value: string) => value.includes("search_path=public, pg_temp")));
      assert.equal(helper.anon_exec, false);
      assert.equal(helper.authenticated_exec, true);
    }
  });

  await db.close();
});
