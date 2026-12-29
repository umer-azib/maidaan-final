import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";

test("F0 incremental migration, roster, capacity, durable retry keys and ordinary-role RLS", async (t) => {
  const db = new PGlite({ extensions: { btree_gist } });
  const ids = Array.from(
    { length: 8 },
    (_, n) => `00000000-0000-0000-0000-${String(9401 + n).padStart(12, "0")}`,
  );
  const [captain, player, other, match, request, room, outsider, stranger] = ids;
  const dir = new URL("../../supabase/migrations/", import.meta.url);
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;create schema storage;create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create function auth.role() returns text language sql stable as $$select current_user::text$$;
      create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`);
    for (const file of fs
      .readdirSync(dir)
      .filter((x) => x.endsWith(".sql"))
      .sort()) {
      try {
        await db.exec(fs.readFileSync(new URL(file, dir), "utf8"));
      } catch (e) {
        throw new Error(file + ": " + (e as Error).message);
      }
    }
    await db.exec(
      fs.readFileSync(
        new URL("20261018000001_f0_stabilization.sql", dir),
        "utf8",
      ),
    );
    await db.exec(
      fs.readFileSync(
        new URL("20261022000001_atomic_match_capacity.sql", dir),
        "utf8",
      ),
    );
    await db.query(`insert into auth.users values($1),($2),($3),($4),($5)`, [
      captain,
      player,
      other,
      outsider,
      stranger,
    ]);
    for (const id of [captain, player, other, outsider, stranger])
      await db.query(
        `insert into profiles(id,name,email,role) values($1,'F0 Test','f0@example.com','PLAYER')`,
        [id],
      );
    await db.query(
      `insert into user_roles(user_id,role,status) values($1,'TEAM_CAPTAIN','ACTIVE')`,
      [captain],
    );
    await db.query(
      `insert into teams(captain_id,name,sport,skill_level,area) values($1,'F0 Squad','cricket','beginner','Gulberg')`,
      [captain],
    );
    await t.test("one team per captain enforced by PostgreSQL", async () => {
      await assert.rejects(
        db.query(
          `insert into teams(captain_id,name,sport,skill_level,area) values($1,'Duplicate','cricket','beginner','Gulberg')`,
          [captain],
        ),
        /unique|duplicate/i,
      );
    });
    await t.test("canonical roster labels and statuses", async () => {
      await db.query(
        `insert into team_members(team_id,user_id,member_role,status) select id,$1,'VICE_CAPTAIN','INVITED' from teams where captain_id=$2`,
        [player, captain],
      );
      await assert.rejects(
        db.query(`update team_members set status='INACTIVE'`),
        /check constraint/,
      );
      assert.equal(
        (
          await db.query(
            `select * from user_roles where user_id=$1 and role='TEAM_CAPTAIN'`,
            [player],
          )
        ).rows.length,
        0,
      );
    });
    await db.query(
      `insert into matches(id,captain_id,title,sport,date,start_time,venue_name,area,skill_level,total_capacity,open_slots,status) values($1,$2,'F0 future','cricket','2099-01-01','20:00','Test court','Gulberg','beginner',2,2,'OPEN')`,
      [match, captain],
    );
    await db.query(
      `insert into user_roles(user_id,role,status) values($1,'PLAYER','ACTIVE'),($2,'PLAYER','ACTIVE'),($3,'PLAYER','ACTIVE')`,
      [captain, player, other],
    );
    await t.test("join submission is atomic with one captain notification and duplicate-safe", async () => {
      const submitMatch = "00000000-0000-0000-0000-000000009470";
      await db.query(
        `insert into matches(id,captain_id,title,sport,date,start_time,venue_name,area,skill_level,total_capacity,open_slots,status) values($1,$2,'Submit request','cricket','2099-02-01','20:00','Test court','Gulberg','beginner',2,2,'OPEN')`,
        [submitMatch, captain],
      );
      const results = await Promise.all([
        db.query<any>(`select create_join_request($1,$2,$3) result`, [submitMatch, player, "Ready to play"]),
        db.query<any>(`select create_join_request($1,$2,$3) result`, [submitMatch, player, "Ready to play"]),
      ]);
      assert.equal(results.filter((r) => r.rows[0].result.success).length, 1);
      assert.equal(results.filter((r) => r.rows[0].result.code === "DUPLICATE_REQUEST").length, 1);
      const state = await db.query<any>(
        `select (select count(*)::int from join_requests where match_id=$1) requests, (select count(*)::int from notifications where match_id=$1 and type='JOIN_REQUEST_RECEIVED') notices`,
        [submitMatch],
      );
      assert.deepEqual(state.rows[0], { requests: 1, notices: 1 });
      assert.equal(
        (await db.query<any>(`select has_function_privilege('anon','public.create_join_request(uuid,uuid,text)','EXECUTE') anon_allowed,has_function_privilege('authenticated','public.create_join_request(uuid,uuid,text)','EXECUTE') auth_allowed,has_function_privilege('service_role','public.create_join_request(uuid,uuid,text)','EXECUTE') service_allowed`)).rows[0].anon_allowed,
        false,
      );
      const acl = (await db.query<any>(`select has_function_privilege('authenticated','public.create_join_request(uuid,uuid,text)','EXECUTE') auth_allowed,has_function_privilege('service_role','public.create_join_request(uuid,uuid,text)','EXECUTE') service_allowed`)).rows[0];
      assert.equal(acl.auth_allowed, false);
      assert.equal(acl.service_allowed, true);
    });
    await t.test("join submission rejects own, full and expired matches", async () => {
      const guarded = ["00000000-0000-0000-0000-000000009471", "00000000-0000-0000-0000-000000009472", "00000000-0000-0000-0000-000000009473", "00000000-0000-0000-0000-000000009481"];
      await db.query(
        `insert into matches(id,captain_id,title,sport,date,start_time,venue_name,area,skill_level,total_capacity,open_slots,status) values($1,$5,'Own','cricket','2099-02-01','20:00','Test court','Gulberg','beginner',2,2,'OPEN'),($2,$5,'Full','cricket','2099-02-01','20:00','Test court','Gulberg','beginner',2,0,'FULL'),($3,$5,'Expired','cricket','2020-02-01','20:00','Test court','Gulberg','beginner',2,2,'OPEN'),($4,$5,'Started','cricket',current_date,'00:00','Test court','Gulberg','beginner',2,2,'OPEN')`,
        [...guarded, captain],
      );
      const cases = await Promise.all([
        db.query<any>(`select create_join_request($1,$2,null) result`, [guarded[0], captain]),
        db.query<any>(`select create_join_request($1,$2,null) result`, [guarded[1], player]),
        db.query<any>(`select create_join_request($1,$2,null) result`, [guarded[2], player]),
        db.query<any>(`select create_join_request($1,$2,null) result`, [guarded[3], player]),
      ]);
      assert.deepEqual(cases.map((r) => r.rows[0].result.code), ["SELF_REQUEST", "MATCH_FULL", "MATCH_CLOSED", "MATCH_CLOSED"]);
    });
    await t.test("join submission rejects suspended players and inactive organizers", async () => {
      const playerGuardMatch = "00000000-0000-0000-0000-000000009478";
      const captainGuardMatch = "00000000-0000-0000-0000-000000009479";
      await db.query(
        `insert into matches(id,captain_id,title,sport,date,start_time,venue_name,area,skill_level,total_capacity,open_slots,status) values($1,$3,'Suspended player','cricket','2099-02-02','20:00','Test court','Gulberg','beginner',2,2,'OPEN'),($2,$3,'Inactive captain','cricket','2099-02-02','20:00','Test court','Gulberg','beginner',2,2,'OPEN')`,
        [playerGuardMatch, captainGuardMatch, captain],
      );

      await db.query(`update profiles set account_status='SUSPENDED' where id=$1`, [player]);
      try {
        const result = await db.query<any>(`select create_join_request($1,$2,null) result`, [playerGuardMatch, player]);
        assert.equal(result.rows[0].result.code, "PLAYER_UNAVAILABLE");
      } finally {
        await db.query(`update profiles set account_status='ACTIVE' where id=$1`, [player]);
      }

      await db.query(`update profiles set account_status='SUSPENDED' where id=$1`, [captain]);
      try {
        const result = await db.query<any>(`select create_join_request($1,$2,null) result`, [captainGuardMatch, player]);
        assert.equal(result.rows[0].result.code, "MATCH_UNAVAILABLE");
      } finally {
        await db.query(`update profiles set account_status='ACTIVE' where id=$1`, [captain]);
      }

      await db.query(`update public.user_roles set status='REVOKED' where user_id=$1 and role='TEAM_CAPTAIN'`, [captain]);
      try {
        const result = await db.query<any>(`select create_join_request($1,$2,null) result`, [captainGuardMatch, player]);
        assert.equal(result.rows[0].result.code, "MATCH_UNAVAILABLE");
      } finally {
        await db.query(`update public.user_roles set status='ACTIVE' where user_id=$1 and role='TEAM_CAPTAIN'`, [captain]);
      }
    });
    await t.test("request and captain notification roll back together on notification failure", async () => {
      const atomicMatch = "00000000-0000-0000-0000-000000009480";
      await db.query(
        `insert into matches(id,captain_id,title,sport,date,start_time,venue_name,area,skill_level,total_capacity,open_slots,status) values($1,$2,'Atomic notice','cricket','2099-02-03','20:00','Test court','Gulberg','beginner',2,2,'OPEN')`,
        [atomicMatch, captain],
      );
      await db.exec(`create function public.fail_join_request_notice() returns trigger language plpgsql as $$ begin if new.type='JOIN_REQUEST_RECEIVED' then raise exception 'test notice failure'; end if; return new; end $$; create trigger test_fail_join_request_notice before insert on public.notifications for each row execute function public.fail_join_request_notice();`);
      try {
        await assert.rejects(
          db.query(`select create_join_request($1,$2,null)`, [atomicMatch, player]),
          /test notice failure/,
        );
        const rows = await db.query<any>(`select count(*)::int n from join_requests where match_id=$1 and player_id=$2`, [atomicMatch, player]);
        assert.equal(rows.rows[0].n, 0);
      } finally {
        await db.exec(`drop trigger test_fail_join_request_notice on public.notifications; drop function public.fail_join_request_notice();`);
      }
    });
    await db.query(
      `insert into join_requests(id,match_id,player_id,status) values($1,$2,$3,'PENDING')`,
      [request, match, player],
    );
    await t.test("non-owner cannot accept or reject a request", async () => {
      const accept = await db.query<any>(`select accept_join_request($1,$2) result`, [request, outsider]);
      const reject = await db.query<any>(`select reject_join_request($1,$2) result`, [request, outsider]);
      assert.equal(accept.rows[0].result.code, "FORBIDDEN");
      assert.equal(reject.rows[0].result.code, "FORBIDDEN");
      assert.equal((await db.query<any>(`select status from join_requests where id=$1`, [request])).rows[0].status, "PENDING");
    });
    await t.test(
      "concurrent recruitment and acceptance preserve capacity",
      async () => {
        await Promise.all([
          db.query(`select update_match_recruitment($1,$2,2)`, [
            match,
            captain,
          ]),
          db.query(`select accept_join_request($1,$2)`, [request, captain]),
        ]);
        await assert.rejects(
          db.query(`select update_match_recruitment($1,$2,2)`, [
            match,
            captain,
          ]),
          /remaining capacity/,
        );
        const r = await db.query<any>(
          `select open_slots,total_capacity,(select count(*)::int from match_participants where match_id=$1) n from matches where id=$1`,
          [match],
        );
        assert.ok(
          r.rows[0].n + r.rows[0].open_slots <= r.rows[0].total_capacity,
        );
        assert.equal(
          (
            await db.query(
              `select * from notifications where join_request_id=$1`,
              [request],
            )
          ).rows.length,
          1,
        );
        const retry = await db.query<any>(`select accept_join_request($1,$2) result`, [request, captain]);
        assert.equal(retry.rows[0].result.code, "INVALID_STATUS");
        assert.equal(
          (
            await db.query(
              `select * from notifications where join_request_id=$1`,
              [request],
            )
          ).rows.length,
          1,
        );
      },
    );
    await t.test(
      "captain updates open slots within remaining capacity",
      async () => {
        await db.query(`select update_match_recruitment($1,$2,1)`, [
          match,
          captain,
        ]);
        await assert.rejects(
          db.query(`select update_match_recruitment($1,$2,-1)`, [
            match,
            captain,
          ]),
          /non-negative|negative/i,
        );
        await assert.rejects(
          db.query(`select update_match_recruitment($1,$2,30)`, [
            match,
            captain,
          ]),
          /remaining capacity/i,
        );
      },
    );

    await t.test(
      "two requests accepted simultaneously leave match full",
      async () => {
        const twoMatch = "00000000-0000-0000-0000-000000009450";
        const requestA = "00000000-0000-0000-0000-000000009451";
        const requestB = "00000000-0000-0000-0000-000000009452";
        await db.query(
          `insert into matches(id,captain_id,title,sport,date,start_time,venue_name,area,skill_level,total_capacity,open_slots,status) values($1,$2,'Two accept','cricket','2099-01-02','20:00','Test court','Gulberg','beginner',2,2,'OPEN')`,
          [twoMatch, captain],
        );
        await db.query(
          `insert into join_requests(id,match_id,player_id,status) values($1,$2,$3,'PENDING'),($4,$2,$5,'PENDING')`,
          [requestA, twoMatch, player, requestB, other],
        );

        const accepted = await Promise.all([
          db.query(`select accept_join_request($1,$2)`, [requestA, captain]),
          db.query(`select accept_join_request($1,$2)`, [requestB, captain]),
        ]);
        const successCount = accepted.filter(
          (r: any) => r.rows[0].accept_join_request.success,
        ).length;
        assert.equal(successCount, 2);

        const state = await db.query<any>(
          `select m.open_slots,m.status,(select count(*)::int from match_participants p where p.match_id=m.id) confirmed from matches m where m.id=$1`,
          [twoMatch],
        );
        assert.equal(state.rows[0].confirmed, 2);
        assert.equal(state.rows[0].open_slots, 0);
        assert.equal(state.rows[0].status, "FULL");
      },
    );
    await t.test("concurrent acceptance for the final slot admits exactly one player", async () => {
      const lastSlotMatch = "00000000-0000-0000-0000-000000009475";
      const lastRequestA = "00000000-0000-0000-0000-000000009476";
      const lastRequestB = "00000000-0000-0000-0000-000000009477";
      await db.query(
        `insert into matches(id,captain_id,title,sport,date,start_time,venue_name,area,skill_level,total_capacity,open_slots,status) values($1,$2,'Final slot','cricket','2099-01-03','20:00','Test court','Gulberg','beginner',2,1,'OPEN')`,
        [lastSlotMatch, captain],
      );
      await db.query(`insert into match_participants(match_id,player_id) values($1,$2)`, [lastSlotMatch, other]);
      await db.query(
        `insert into join_requests(id,match_id,player_id,status) values($1,$3,$4,'PENDING'),($2,$3,$5,'PENDING')`,
        [lastRequestA, lastRequestB, lastSlotMatch, player, stranger],
      );
      const decisions = await Promise.all([
        db.query<any>(`select accept_join_request($1,$2) result`, [lastRequestA, captain]),
        db.query<any>(`select accept_join_request($1,$2) result`, [lastRequestB, captain]),
      ]);
      assert.equal(decisions.filter((r) => r.rows[0].result.success).length, 1);
      assert.equal(decisions.filter((r) => r.rows[0].result.code === "MATCH_FULL").length, 1);
      const state = await db.query<any>(
        `select m.open_slots,m.status,(select count(*)::int from match_participants p where p.match_id=m.id) confirmed,(select count(*)::int from notifications n where n.match_id=m.id and n.type='JOIN_REQUEST_ACCEPTED') accepted_notices from matches m where m.id=$1`,
        [lastSlotMatch],
      );
      assert.deepEqual(state.rows[0], { open_slots: 0, status: "FULL", confirmed: 2, accepted_notices: 1 });
    });

    await t.test(
      "recruitment closed and invalid direct writes are rejected",
      async () => {
        const closedMatch = "00000000-0000-0000-0000-000000009460";
        const closedRequest = "00000000-0000-0000-0000-000000009461";
        await db.query(
          `insert into matches(id,captain_id,title,sport,date,start_time,venue_name,area,skill_level,total_capacity,open_slots,status) values($1,$2,'Closed','cricket','2099-01-03','20:00','Test court','Gulberg','beginner',2,2,'OPEN')`,
          [closedMatch, captain],
        );
        await db.query(`select update_match_recruitment($1,$2,0)`, [
          closedMatch,
          captain,
        ]);
        await db.query(
          `insert into join_requests(id,match_id,player_id,status) values($1,$2,$3,'PENDING')`,
          [closedRequest, closedMatch, player],
        );
        const result = await db.query<any>(
          `select accept_join_request($1,$2)`,
          [closedRequest, captain],
        );
        assert.equal(result.rows[0].accept_join_request.code, "MATCH_FULL");
        await assert.rejects(
          db.query(`update matches set open_slots=$1 where id=$2`, [
            5,
            closedMatch,
          ]),
          /Invalid open slots|exceeds/i,
        );
        await assert.rejects(
          db.query(`update matches set open_slots=$1 where id=$2`, [
            -1,
            closedMatch,
          ]),
          /Invalid open slots|negative/i,
        );
      },
    );

    await db.query(
      `insert into chat_rooms(id,type,match_id) values($1,'GROUP',$2)`,
      [room, match],
    );
    await db.query(
      `insert into chat_room_members(room_id,user_id) values($1,$2),($1,$3)`,
      [room, captain, player],
    );
    await db.query(
      `insert into chat_messages(room_id,sender_id,body,client_message_id) values($1,$2,'hello','retry_1')`,
      [room, captain],
    );
    await t.test("durable message retry uniqueness", async () => {
      await assert.rejects(
        db.query(
          `insert into chat_messages(room_id,sender_id,body,client_message_id) values($1,$2,'retry','retry_1')`,
          [room, captain],
        ),
        /unique|duplicate/i,
      );
    });
    await t.test(
      "all application definer functions pin path and mutation ACL",
      async () => {
        const defs = await db.query<any>(
          `select proname,proconfig,has_function_privilege('authenticated',oid,'EXECUTE') allowed from pg_proc where pronamespace='public'::regnamespace and prosecdef`,
        );
        for (const f of defs.rows) {
          assert.ok(
            f.proconfig?.some((s: string) => s.startsWith("search_path=")),
            f.proname,
          );
          assert.equal(
            f.allowed,
            [
              "is_chat_member",
              "is_match_member",
              "maidaan_can_view_hub_court",
              "maidaan_is_active_team_captain",
            ].includes(f.proname),
            f.proname,
          );
        }
      },
    );
    await db.exec(
      `grant usage on schema public,auth to authenticated;grant select on all tables in schema public to authenticated;set role authenticated;`,
    );
    await t.test(
      "authenticated participant reads without RLS recursion; outsider denied",
      async () => {
        await db.query(`select set_config('request.jwt.claim.sub',$1,false)`, [
          player,
        ]);
        assert.equal(
          (await db.query(`select * from chat_room_members`)).rows.length,
          2,
        );
        assert.equal(
          (
            await db.query(
              `select * from match_participants where match_id=$1`,
              [match],
            )
          ).rows.length,
          1,
        );
        assert.equal(
          (await db.query(`select * from chat_messages`)).rows.length,
          1,
        );
        await assert.rejects(
          db.query(`select accept_join_request($1,$2)`, [request, captain]),
          /permission denied/,
        );
        await db.query(`select set_config('request.jwt.claim.sub',$1,false)`, [
          outsider,
        ]);
        assert.equal(
          (await db.query(`select * from chat_room_members`)).rows.length,
          0,
        );
        assert.equal(
          (await db.query(`select * from match_participants`)).rows.length,
          0,
        );
        assert.equal(
          (await db.query(`select * from chat_messages`)).rows.length,
          0,
        );
        assert.equal(
          (await db.query(`select * from join_requests`)).rows.length,
          0,
        );
      },
    );
  } finally {
    await db.close();
  }
});
