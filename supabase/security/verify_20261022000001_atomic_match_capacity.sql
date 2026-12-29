-- Read-only verification for 20261022000001_atomic_match_capacity.sql.
-- Run before the guarded manual migration to establish section 6B baseline
-- compatibility. This remains SELECT-only; no business RPC or account rows
-- are read. After migration, section 6B is expected to fail because the two
-- RPC bodies are intentionally replaced; the other sections verify post-state.
-- Before migration, missing capacity guard/trigger checks in sections 1, 3,
-- and 6 are expected failures; section 6B is the compatibility gate. After
-- migration, section 6B is historical and sections 1, 3, 4, 5, and 7 are the
-- post-state checks.

-- 1. Function inventory with separate pre- and post-migration expectations.
-- Before migration, the two capacity guards are expected absent. After it,
-- they are required. The three RPCs must exist in both phases.
WITH expected(function_name, signature, expected_return_type, expected_security_definer, expected_before, expected_after) AS (
  VALUES
    ('guard_match_capacity'::text, 'public.guard_match_capacity()'::text, 'trigger'::text, false, false, true),
    ('guard_match_participant_capacity', 'public.guard_match_participant_capacity()', 'trigger', false, false, true),
    ('update_match_recruitment', 'public.update_match_recruitment(uuid,uuid,integer)', 'public.matches', true, true, true),
    ('accept_join_request', 'public.accept_join_request(uuid,uuid)', 'json', true, true, true),
    ('reject_join_request', 'public.reject_join_request(uuid,uuid)', 'json', true, true, true)
), actual AS (
  SELECT
    e.*,
    p.oid,
    p.oid::regprocedure::text AS actual_signature,
    pg_get_function_result(p.oid) AS actual_return_type,
    p.prosecdef,
    p.proconfig,
    p.proowner,
    CASE
      WHEN p.oid IS NULL THEN 'NOT PRESENT'
      WHEN e.expected_return_type = 'public.matches' AND NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_type t
        JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
        WHERE t.oid = p.prorettype AND n.nspname = 'public' AND t.typname = 'matches'
      ) THEN 'FAIL: return type differs'
      WHEN e.expected_return_type <> 'public.matches'
        AND pg_get_function_result(p.oid) <> e.expected_return_type THEN 'FAIL: return type differs'
      WHEN p.prosecdef IS DISTINCT FROM e.expected_security_definer THEN 'FAIL: SECURITY DEFINER differs'
      WHEN NOT EXISTS (
        SELECT 1 FROM unnest(COALESCE(p.proconfig, ARRAY[]::text[])) AS config(setting)
        WHERE regexp_replace(lower(config.setting), '\s+', '', 'g') = 'search_path=public,pg_temp'
      ) THEN 'FAIL: search_path differs'
      ELSE 'PASS'
    END AS metadata_status,
    CASE WHEN p.oid IS NULL THEN NULL ELSE pg_get_functiondef(p.oid) END AS actual_definition
  FROM expected e
  LEFT JOIN pg_catalog.pg_proc p ON p.oid = to_regprocedure(e.signature)
)
SELECT
  function_name,
  signature AS expected_signature,
  actual_signature,
  actual_return_type,
  prosecdef AS actual_security_definer,
  proconfig AS actual_configuration,
  pg_get_userbyid(proowner) AS actual_owner,
  CASE
    WHEN oid IS NULL AND NOT expected_before THEN 'PASS: EXPECTED ABSENT BEFORE MIGRATION'
    WHEN oid IS NULL THEN 'FAIL: required before-migration function missing'
    WHEN NOT expected_before THEN 'FAIL: capacity guard unexpectedly exists before migration'
    ELSE metadata_status
  END AS pre_migration_status,
  CASE
    WHEN oid IS NULL AND NOT expected_after THEN 'PASS: EXPECTED ABSENT AFTER MIGRATION'
    WHEN oid IS NULL THEN 'FAIL: required post-migration function missing'
    WHEN NOT expected_after THEN 'FAIL: function unexpectedly exists after migration'
    ELSE metadata_status
  END AS post_migration_status,
  actual_definition
FROM actual
ORDER BY function_name;

-- 2. Same-name overloads. Expected: no rows.
WITH expected_signatures(signature) AS (
  VALUES
    ('public.guard_match_capacity()'::text),
    ('public.guard_match_participant_capacity()'::text),
    ('public.update_match_recruitment(uuid,uuid,integer)'::text),
    ('public.accept_join_request(uuid,uuid)'::text),
    ('public.reject_join_request(uuid,uuid)'::text)
)
SELECT
  p.oid::regprocedure::text AS unexpected_signature,
  p.proname AS function_name,
  pg_get_function_result(p.oid) AS return_type,
  pg_get_userbyid(p.proowner) AS function_owner,
  p.prosecdef AS security_definer,
  p.proconfig AS function_configuration,
  p.proacl AS explicit_function_acl,
  'REVIEW: unexpected overload' AS status
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('guard_match_capacity', 'guard_match_participant_capacity', 'update_match_recruitment', 'accept_join_request', 'reject_join_request')
  AND NOT EXISTS (SELECT 1 FROM expected_signatures e WHERE to_regprocedure(e.signature) = p.oid)
ORDER BY p.proname, unexpected_signature;

-- 3. Trigger inventory with separate phase expectations. The absent triggers
-- are expected before migration; their existence, target function, enabled
-- state, and timing/event definition are required after migration.
WITH expected(trigger_name, table_name, function_signature, required_event) AS (
  VALUES
    ('protect_match_capacity'::text, 'matches'::text, 'public.guard_match_capacity()'::text,
      'BEFORE INSERT OR UPDATE OF TOTAL_CAPACITY, OPEN_SLOTS ON PUBLIC.MATCHES'::text),
    ('protect_match_participant_capacity', 'match_participants', 'public.guard_match_participant_capacity()',
      'BEFORE INSERT ON PUBLIC.MATCH_PARTICIPANTS')
)
SELECT
  e.trigger_name,
  e.table_name AS expected_table,
  c.relname AS actual_table,
  t.tgfoid::regprocedure::text AS actual_function,
  t.tgenabled AS enabled_code,
  pg_get_triggerdef(t.oid, false) AS actual_definition,
  CASE
    WHEN t.oid IS NULL THEN 'PASS: EXPECTED ABSENT BEFORE MIGRATION'
    ELSE 'FAIL: capacity trigger unexpectedly exists before migration'
  END AS pre_migration_status,
  CASE
    WHEN t.oid IS NULL THEN 'FAIL: required post-migration trigger missing'
    WHEN t.tgfoid <> to_regprocedure(e.function_signature) THEN 'FAIL: trigger function differs'
    WHEN t.tgenabled <> 'O' THEN 'FAIL: trigger is not normally enabled'
    WHEN position(e.required_event IN upper(regexp_replace(pg_get_triggerdef(t.oid, false), '\s+', ' ', 'g'))) = 0 THEN 'FAIL: trigger event/timing differs'
    ELSE 'PASS: post-migration trigger verified'
  END AS post_migration_status
FROM expected e
LEFT JOIN pg_catalog.pg_trigger t
  ON t.tgname = e.trigger_name
 AND t.tgrelid = to_regclass('public.' || e.table_name)
 AND NOT t.tgisinternal
LEFT JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
ORDER BY e.trigger_name;

-- 4. Constraints and indexes. `matches_open_slots_check` was restored from
-- 20261011000001_create_matches_table.sql and is a required prerequisite.
-- Expected: all named constraints are present and validated, the open-slots
-- expression matches exactly, and the supporting index is valid and ready.
WITH expected_constraints(table_name, constraint_name, expected_type) AS (
  VALUES
    ('matches'::text, 'matches_total_capacity_check'::text, 'c'::text),
    ('matches', 'matches_open_slots_check', 'c'),
    ('join_requests', 'uq_join_requests_match_player', 'u'),
    ('match_participants', 'uq_match_participants_match_player', 'u')
), expected_indexes(table_name, index_name) AS (
  VALUES ('match_participants'::text, 'idx_match_participants_match_id'::text)
)
SELECT
  'constraint'::text AS object_type,
  e.table_name,
  e.constraint_name AS object_name,
  CASE c.contype WHEN 'c' THEN 'CHECK' WHEN 'u' THEN 'UNIQUE' ELSE c.contype::text END AS actual_type,
  pg_get_constraintdef(c.oid, true) AS actual_definition,
  CASE
    WHEN c.oid IS NULL THEN 'FAIL: required constraint missing'
    WHEN c.contype::text <> e.expected_type THEN 'FAIL: unexpected constraint type'
    WHEN NOT c.convalidated THEN 'FAIL: constraint not validated'
    WHEN e.constraint_name = 'matches_total_capacity_check'
      AND regexp_replace(lower(pg_get_constraintdef(c.oid, true)), '[[:space:]()]', '', 'g')
          <> 'checktotal_capacity>=2andtotal_capacity<=30'
      THEN 'FAIL: total-capacity definition differs'
    WHEN e.constraint_name = 'matches_open_slots_check'
      AND regexp_replace(lower(pg_get_constraintdef(c.oid, true)), '[[:space:]()]', '', 'g')
          <> 'checkopen_slots>=0andopen_slots<=total_capacity'
      THEN 'FAIL: available-slot definition differs'
    ELSE 'PASS'
  END AS status
FROM expected_constraints e
LEFT JOIN pg_catalog.pg_constraint c
  ON c.conname = e.constraint_name
 AND c.conrelid = to_regclass('public.' || e.table_name)
UNION ALL
SELECT
  'index'::text,
  e.table_name,
  e.index_name,
  CASE WHEN i.indisunique THEN 'UNIQUE INDEX' ELSE 'INDEX' END,
  pg_get_indexdef(i.indexrelid),
  CASE
    WHEN i.indexrelid IS NULL THEN 'FAIL: required index missing'
    WHEN NOT i.indisvalid OR NOT i.indisready THEN 'FAIL: index invalid or not ready'
    ELSE 'PASS'
  END
FROM expected_indexes e
LEFT JOIN pg_catalog.pg_index i
  ON i.indexrelid = to_regclass('public.' || e.index_name)
 AND i.indrelid = to_regclass('public.' || e.table_name)
ORDER BY object_type, table_name, object_name;

-- 5. Existing capacity data. Expected: invalid_match_count=0 and PASS.
-- This aggregate does not expose account IDs or match/user details.
SELECT
  count(*)::bigint AS invalid_match_count,
  CASE WHEN count(*) = 0 THEN 'PASS' ELSE 'FAIL: existing capacity data violates invariants' END AS status
FROM public.matches m
LEFT JOIN LATERAL (
  SELECT count(*)::bigint AS participant_count
  FROM public.match_participants mp
  WHERE mp.match_id = m.id
) participants ON true
WHERE m.total_capacity IS NULL
   OR m.total_capacity < 2
   OR m.total_capacity > 30
   OR m.open_slots IS NULL
   OR m.open_slots < 0
   OR m.open_slots > m.total_capacity
   OR participants.participant_count > m.total_capacity
   OR participants.participant_count + m.open_slots > m.total_capacity;

-- 6. Supplemental semantic markers with phase-specific outcomes. Guard
-- functions should be absent before migration and satisfy these invariants
-- after it. RPC marker results are informational; section 6B performs the
-- exact pre-migration comparison.
WITH definitions AS (
  SELECT p.proname, upper(regexp_replace(pg_get_functiondef(p.oid), '\s+', ' ', 'g')) AS body
  FROM pg_catalog.pg_proc p
  JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.oid IN (
      to_regprocedure('public.guard_match_capacity()'),
      to_regprocedure('public.guard_match_participant_capacity()'),
      to_regprocedure('public.update_match_recruitment(uuid,uuid,integer)'),
      to_regprocedure('public.accept_join_request(uuid,uuid)')
    )
), required(check_name, function_name, fragment) AS (
  VALUES
    ('match capacity rejects slots beyond total', 'guard_match_capacity'::text, 'CONFIRMED + NEW.OPEN_SLOTS > NEW.TOTAL_CAPACITY'::text),
    ('participant guard locks its match', 'guard_match_participant_capacity', 'FOR UPDATE'),
    ('participant guard checks remaining capacity', 'guard_match_participant_capacity', 'CONFIRMED + 1 + M.OPEN_SLOTS > M.TOTAL_CAPACITY'),
    ('recruitment RPC locks its match', 'update_match_recruitment', 'FOR UPDATE'),
    ('accept RPC locks the request', 'accept_join_request', 'FROM PUBLIC.JOIN_REQUESTS WHERE ID=P_REQUEST_ID FOR UPDATE'),
    ('accept RPC locks the match', 'accept_join_request', 'FROM PUBLIC.MATCHES WHERE ID=R.MATCH_ID FOR UPDATE'),
    ('accept RPC writes match capacity before participant', 'accept_join_request', 'INSERT INTO PUBLIC.MATCH_PARTICIPANTS')
)
SELECT
  r.check_name,
  r.function_name,
  CASE
    WHEN r.function_name IN ('guard_match_capacity', 'guard_match_participant_capacity') AND d.proname IS NULL
      THEN 'PASS: EXPECTED ABSENT BEFORE MIGRATION'
    WHEN r.function_name IN ('guard_match_capacity', 'guard_match_participant_capacity') AND d.proname IS NOT NULL
      THEN 'FAIL: capacity guard unexpectedly exists before migration'
    WHEN r.function_name IN ('update_match_recruitment', 'accept_join_request')
      THEN 'INFO: exact pre-migration body check is in section 6B'
    ELSE 'REVIEW: see post-migration status'
  END AS pre_migration_status,
  CASE
    WHEN d.proname IS NULL THEN 'FAIL: required post-migration function missing'
    WHEN r.check_name = 'accept RPC writes match capacity before participant'
      AND position('UPDATE PUBLIC.MATCHES' IN d.body) > 0
      AND position('UPDATE PUBLIC.MATCHES' IN d.body) < position(r.fragment IN d.body)
      THEN 'PASS: post-migration write order verified'
    WHEN r.check_name = 'accept RPC writes match capacity before participant'
      THEN 'FAIL: participant insert does not follow match capacity update'
    WHEN r.function_name IN ('update_match_recruitment', 'accept_join_request')
      THEN 'INFO: supplemental fragment only; inspect complete post-migration definition in section 1'
    WHEN position(r.fragment IN d.body) > 0 THEN 'PASS: post-migration invariant fragment present'
    ELSE 'FAIL: expected post-migration invariant missing'
  END AS post_migration_status
FROM required r
LEFT JOIN definitions d ON d.proname = r.function_name
ORDER BY r.function_name, r.check_name;

-- 6B. Exact pre-migration production-body compatibility. Run this section
-- before the manual 10/22 script. After that migration, these two bodies are
-- intentionally replaced and this historical-baseline check is expected to
-- FAIL; use the other sections to verify post-migration objects and ACLs.
WITH approved(signature, body_base64, expected_sha256) AS (
  VALUES
    ('public.accept_join_request(uuid,uuid)'::text, 'DQpkZWNsYXJlIHIgcHVibGljLmpvaW5fcmVxdWVzdHM7IG0gcHVibGljLm1hdGNoZXM7IG4gaW50ZWdlcjsgc2xvdHMgaW50ZWdlcjsgc3RhdGUgdGV4dDsgc3RhbXAgdGltZXN0YW1wdHo6PW5vdygpOw0KYmVnaW4NCiAgaWYgbm90IGV4aXN0cyhzZWxlY3QgMSBmcm9tIHB1YmxpYy51c2VyX3JvbGVzIHdoZXJlIHVzZXJfaWQ9cF9jYXB0YWluX2lkIGFuZCByb2xlPSdURUFNX0NBUFRBSU4nIGFuZCBzdGF0dXM9J0FDVElWRScpIHRoZW4NCiAgICByZXR1cm4ganNvbl9idWlsZF9vYmplY3QoJ3N1Y2Nlc3MnLGZhbHNlLCdjb2RlJywnRk9SQklEREVOJywnZXJyb3InLCdDYXB0YWluIGNhcGFiaWxpdHkgcmVxdWlyZWQuJyk7DQogIGVuZCBpZjsNCiAgc2VsZWN0ICogaW50byByIGZyb20gcHVibGljLmpvaW5fcmVxdWVzdHMgd2hlcmUgaWQ9cF9yZXF1ZXN0X2lkIGZvciB1cGRhdGU7DQogIGlmIG5vdCBmb3VuZCB0aGVuIHJldHVybiBqc29uX2J1aWxkX29iamVjdCgnc3VjY2VzcycsZmFsc2UsJ2NvZGUnLCdOT1RfRk9VTkQnLCdlcnJvcicsJ0pvaW4gcmVxdWVzdCBub3QgZm91bmQuJyk7IGVuZCBpZjsNCiAgc2VsZWN0ICogaW50byBtIGZyb20gcHVibGljLm1hdGNoZXMgd2hlcmUgaWQ9ci5tYXRjaF9pZCBmb3IgdXBkYXRlOw0KICBpZiBub3QgZm91bmQgdGhlbiByZXR1cm4ganNvbl9idWlsZF9vYmplY3QoJ3N1Y2Nlc3MnLGZhbHNlLCdjb2RlJywnTk9UX0ZPVU5EJywnZXJyb3InLCdNYXRjaCBub3QgZm91bmQuJyk7IGVuZCBpZjsNCiAgaWYgbS5jYXB0YWluX2lkPD5wX2NhcHRhaW5faWQgdGhlbiByZXR1cm4ganNvbl9idWlsZF9vYmplY3QoJ3N1Y2Nlc3MnLGZhbHNlLCdjb2RlJywnRk9SQklEREVOJywnZXJyb3InLCdPbmx5IHRoZSBtYXRjaCBjYXB0YWluIGNhbiBhY2NlcHQgcmVxdWVzdHMuJyk7IGVuZCBpZjsNCiAgaWYgci5zdGF0dXM8PidQRU5ESU5HJyB0aGVuIHJldHVybiBqc29uX2J1aWxkX29iamVjdCgnc3VjY2VzcycsZmFsc2UsJ2NvZGUnLCdJTlZBTElEX1NUQVRVUycsJ2Vycm9yJywnT25seSBwZW5kaW5nIHJlcXVlc3RzIGNhbiBiZSBhY2NlcHRlZC4nKTsgZW5kIGlmOw0KICBzZWxlY3QgY291bnQoKikgaW50byBuIGZyb20gcHVibGljLm1hdGNoX3BhcnRpY2lwYW50cyB3aGVyZSBtYXRjaF9pZD1tLmlkOw0KICBpZiBtLm9wZW5fc2xvdHM8PTAgb3Igbj49bS50b3RhbF9jYXBhY2l0eSB0aGVuIHJldHVybiBqc29uX2J1aWxkX29iamVjdCgnc3VjY2VzcycsZmFsc2UsJ2NvZGUnLCdNQVRDSF9GVUxMJywnZXJyb3InLCdNYXRjaCBpcyBmdWxsLicpOyBlbmQgaWY7DQogIGlmIGV4aXN0cyhzZWxlY3QgMSBmcm9tIHB1YmxpYy5tYXRjaF9wYXJ0aWNpcGFudHMgd2hlcmUgbWF0Y2hfaWQ9bS5pZCBhbmQgcGxheWVyX2lkPXIucGxheWVyX2lkKSB0aGVuIHJldHVybiBqc29uX2J1aWxkX29iamVjdCgnc3VjY2VzcycsZmFsc2UsJ2NvZGUnLCdBTFJFQURZX1BBUlRJQ0lQQU5UJywnZXJyb3InLCdBbHJlYWR5IHBhcnRpY2lwYXRpbmcuJyk7IGVuZCBpZjsNCiAgaW5zZXJ0IGludG8gcHVibGljLm1hdGNoX3BhcnRpY2lwYW50cyhtYXRjaF9pZCxwbGF5ZXJfaWQsam9pbmVkX2F0KSB2YWx1ZXMobS5pZCxyLnBsYXllcl9pZCxzdGFtcCk7DQogIHNsb3RzOj1sZWFzdChtLm9wZW5fc2xvdHMtMSxtLnRvdGFsX2NhcGFjaXR5LW4tMSk7IHN0YXRlOj1jYXNlIHdoZW4gc2xvdHM9MCB0aGVuICdGVUxMJyBlbHNlICdPUEVOJyBlbmQ7DQogIHVwZGF0ZSBwdWJsaWMubWF0Y2hlcyBzZXQgb3Blbl9zbG90cz1zbG90cyxzdGF0dXM9c3RhdGUsdXBkYXRlZF9hdD1zdGFtcCB3aGVyZSBpZD1tLmlkOw0KICB1cGRhdGUgcHVibGljLmpvaW5fcmVxdWVzdHMgc2V0IHN0YXR1cz0nQUNDRVBURUQnLHVwZGF0ZWRfYXQ9c3RhbXAgd2hlcmUgaWQ9ci5pZDsNCiAgaW5zZXJ0IGludG8gcHVibGljLm5vdGlmaWNhdGlvbnModXNlcl9pZCx0eXBlLHRpdGxlLG1lc3NhZ2UsbWF0Y2hfaWQsam9pbl9yZXF1ZXN0X2lkKQ0KICAgIHZhbHVlcyhyLnBsYXllcl9pZCwnSk9JTl9SRVFVRVNUX0FDQ0VQVEVEJywnU1BPVCBDT05GSVJNRUQnLCdZb3VyIHNsb3QgZm9yICd8fG0udGl0bGV8fCcgaGFzIGJlZW4gY29uZmlybWVkLiBZb3UgYXJlIGluIHRoZSBsaW5ldXAhJyxtLmlkLHIuaWQpOw0KICByZXR1cm4ganNvbl9idWlsZF9vYmplY3QoJ3N1Y2Nlc3MnLHRydWUsJ3JlcXVlc3RJZCcsci5pZCwnbWF0Y2hJZCcsbS5pZCwncGxheWVySWQnLHIucGxheWVyX2lkLCdvcGVuU2xvdHMnLHNsb3RzLCdtYXRjaFN0YXR1cycsc3RhdGUsJ3VwZGF0ZWRBdCcsc3RhbXApOw0KZW5kIA==', 'bbe31c9b8d4f9ff3b88aeaa71c5627d105c60983f6844bc69283d715f7968a66'),
    ('public.update_match_recruitment(uuid,uuid,integer)', 'DQpkZWNsYXJlIG0gcHVibGljLm1hdGNoZXM7IG4gaW50ZWdlcjsNCmJlZ2luDQogIGlmIG5vdCBleGlzdHMoc2VsZWN0IDEgZnJvbSBwdWJsaWMudXNlcl9yb2xlcyB3aGVyZSB1c2VyX2lkPXBfY2FwdGFpbl9pZCBhbmQgcm9sZT0nVEVBTV9DQVBUQUlOJyBhbmQgc3RhdHVzPSdBQ1RJVkUnKSB0aGVuIHJhaXNlIGV4Y2VwdGlvbiAnQ2FwdGFpbiBjYXBhYmlsaXR5IHJlcXVpcmVkLic7IGVuZCBpZjsNCiAgc2VsZWN0ICogaW50byBtIGZyb20gcHVibGljLm1hdGNoZXMgd2hlcmUgaWQ9cF9tYXRjaF9pZCBmb3IgdXBkYXRlOw0KICBpZiBub3QgZm91bmQgdGhlbiByYWlzZSBleGNlcHRpb24gJ01hdGNoIG5vdCBmb3VuZC4nOyBlbmQgaWY7DQogIGlmIG0uY2FwdGFpbl9pZDw+cF9jYXB0YWluX2lkIHRoZW4gcmFpc2UgZXhjZXB0aW9uICdPbmx5IHRoZSBtYXRjaCBjYXB0YWluIGNhbiB1cGRhdGUgcmVjcnVpdG1lbnQuJzsgZW5kIGlmOw0KICBzZWxlY3QgY291bnQoKikgaW50byBuIGZyb20gcHVibGljLm1hdGNoX3BhcnRpY2lwYW50cyB3aGVyZSBtYXRjaF9pZD1wX21hdGNoX2lkOw0KICBpZiBwX29wZW5fc2xvdHMgaXMgbnVsbCBvciBwX29wZW5fc2xvdHM8MCBvciBwX29wZW5fc2xvdHM+bS50b3RhbF9jYXBhY2l0eS1uIHRoZW4gcmFpc2UgZXhjZXB0aW9uICdvcGVuU2xvdHMgZXhjZWVkcyByZW1haW5pbmcgY2FwYWNpdHkuJzsgZW5kIGlmOw0KICB1cGRhdGUgcHVibGljLm1hdGNoZXMgc2V0IG9wZW5fc2xvdHM9cF9vcGVuX3Nsb3RzLHN0YXR1cz1jYXNlIHdoZW4gcF9vcGVuX3Nsb3RzPTAgdGhlbiAnRlVMTCcgZWxzZSAnT1BFTicgZW5kLHVwZGF0ZWRfYXQ9bm93KCkgd2hlcmUgaWQ9cF9tYXRjaF9pZCByZXR1cm5pbmcgKiBpbnRvIG07DQogIHJldHVybiBtOw0KZW5kIA==', '8cbd7a02c74d4a56a97e098c79f61fda32acc069c350d01bc64c3a14a355d2db')
)
SELECT
  a.signature,
  'PRE_MIGRATION'::text AS baseline_scope,
  a.expected_sha256,
  pg_get_userbyid(p.proowner) AS actual_owner,
  p.prosecdef AS actual_security_definer,
  p.proconfig AS actual_configuration,
  p.proacl AS actual_acl,
  CASE WHEN p.oid IS NULL THEN NULL
       ELSE convert_to(p.prosrc, 'UTF8') = decode(a.body_base64, 'base64') END AS exact_prosrc_bytes_match,
  CASE WHEN p.oid IS NULL OR to_regrole('anon') IS NULL OR to_regrole('authenticated') IS NULL OR to_regrole('service_role') IS NULL
       THEN NULL ELSE has_function_privilege('anon', p.oid, 'EXECUTE') END AS anon_effective_execute,
  CASE WHEN p.oid IS NULL OR to_regrole('authenticated') IS NULL
       THEN NULL ELSE has_function_privilege('authenticated', p.oid, 'EXECUTE') END AS authenticated_effective_execute,
  CASE WHEN p.oid IS NULL OR to_regrole('service_role') IS NULL
       THEN NULL ELSE has_function_privilege('service_role', p.oid, 'EXECUTE') END AS service_role_effective_execute,
  CASE
    WHEN p.oid IS NULL THEN 'FAIL: exact function signature missing'
    WHEN convert_to(p.prosrc, 'UTF8') IS DISTINCT FROM decode(a.body_base64, 'base64') THEN 'FAIL: exact prosrc bytes differ from approved baseline'
    WHEN p.proowner IS DISTINCT FROM to_regrole('postgres')::oid THEN 'FAIL: owner differs'
    WHEN p.prosecdef IS DISTINCT FROM true THEN 'FAIL: SECURITY DEFINER differs'
    WHEN p.proconfig IS DISTINCT FROM ARRAY['search_path=public, pg_temp']::text[] THEN 'FAIL: search_path settings differ'
    WHEN p.proacl IS NULL
      OR (SELECT count(*) FROM pg_catalog.aclexplode(p.proacl)) <> 2
      OR NOT EXISTS (
        SELECT 1 FROM pg_catalog.aclexplode(p.proacl) acl
        WHERE acl.grantee = to_regrole('postgres')::oid
          AND acl.grantor = to_regrole('postgres')::oid
          AND acl.privilege_type = 'EXECUTE' AND NOT acl.is_grantable
      )
      OR NOT EXISTS (
        SELECT 1 FROM pg_catalog.aclexplode(p.proacl) acl
        WHERE acl.grantee = to_regrole('service_role')::oid
          AND acl.grantor = to_regrole('postgres')::oid
          AND acl.privilege_type = 'EXECUTE' AND NOT acl.is_grantable
      )
      OR EXISTS (
        SELECT 1 FROM pg_catalog.aclexplode(p.proacl) acl
        WHERE NOT (
          (acl.grantee = to_regrole('postgres')::oid AND acl.grantor = to_regrole('postgres')::oid
            AND acl.privilege_type = 'EXECUTE' AND NOT acl.is_grantable)
          OR
          (acl.grantee = to_regrole('service_role')::oid AND acl.grantor = to_regrole('postgres')::oid
            AND acl.privilege_type = 'EXECUTE' AND NOT acl.is_grantable)
        )
      ) THEN 'FAIL: explicit ACL differs'
    WHEN has_function_privilege('anon', p.oid, 'EXECUTE')
      OR has_function_privilege('authenticated', p.oid, 'EXECUTE')
      OR NOT has_function_privilege('service_role', p.oid, 'EXECUTE')
      THEN 'FAIL: effective role permissions differ'
    ELSE 'PASS: exact approved pre-migration production definition and metadata match'
  END AS status
FROM approved a
LEFT JOIN pg_catalog.pg_proc p ON p.oid = to_regprocedure(a.signature)
ORDER BY a.signature;

-- 7. Execution boundary for the three RPCs whose permissions are set by the
-- migration. Expected: no PUBLIC EXECUTE ACL, service_role effective EXECUTE,
-- and anon/authenticated no effective EXECUTE.
WITH functions(function_name, signature, function_oid) AS (
  VALUES
    ('update_match_recruitment'::text, 'public.update_match_recruitment(uuid,uuid,integer)'::text,
      to_regprocedure('public.update_match_recruitment(uuid,uuid,integer)')),
    ('accept_join_request', 'public.accept_join_request(uuid,uuid)', to_regprocedure('public.accept_join_request(uuid,uuid)')),
    ('reject_join_request', 'public.reject_join_request(uuid,uuid)', to_regprocedure('public.reject_join_request(uuid,uuid)'))
), roles(role_name, role_oid) AS (
  VALUES
    ('anon'::text, to_regrole('anon')::oid),
    ('authenticated'::text, to_regrole('authenticated')::oid),
    ('service_role'::text, to_regrole('service_role')::oid)
)
SELECT
  f.function_name,
  f.signature,
  r.role_name,
  r.role_oid IS NOT NULL AS role_exists,
  f.function_oid IS NOT NULL AS function_exists,
  CASE WHEN f.function_oid IS NULL THEN NULL ELSE EXISTS (
    SELECT 1
    FROM pg_catalog.aclexplode(COALESCE(p.proacl, pg_catalog.acldefault('f', p.proowner))) acl
    WHERE acl.grantee = 0 AND acl.privilege_type = 'EXECUTE'
  ) END AS public_execute_acl,
  CASE WHEN f.function_oid IS NULL OR to_regrole('service_role') IS NULL THEN NULL ELSE EXISTS (
    SELECT 1
    FROM pg_catalog.aclexplode(COALESCE(p.proacl, pg_catalog.acldefault('f', p.proowner))) acl
    WHERE acl.grantee = to_regrole('service_role')::oid AND acl.privilege_type = 'EXECUTE'
  ) END AS service_role_explicit_execute_acl,
  CASE WHEN f.function_oid IS NULL OR r.role_oid IS NULL THEN NULL
       ELSE has_function_privilege(r.role_oid, f.function_oid, 'EXECUTE') END AS effective_execute,
  CASE
    WHEN f.function_oid IS NULL THEN 'FAIL: function missing'
    WHEN r.role_oid IS NULL THEN 'FAIL: role missing'
    WHEN EXISTS (
      SELECT 1
      FROM pg_catalog.aclexplode(COALESCE(p.proacl, pg_catalog.acldefault('f', p.proowner))) acl
      WHERE acl.grantee = 0 AND acl.privilege_type = 'EXECUTE'
    ) THEN 'FAIL: PUBLIC has explicit EXECUTE'
    WHEN r.role_name = 'service_role'
      AND has_function_privilege(r.role_oid, f.function_oid, 'EXECUTE')
      AND EXISTS (
        SELECT 1
        FROM pg_catalog.aclexplode(COALESCE(p.proacl, pg_catalog.acldefault('f', p.proowner))) acl
        WHERE acl.grantee = r.role_oid AND acl.privilege_type = 'EXECUTE'
      ) THEN 'PASS'
    WHEN r.role_name = 'service_role' THEN 'FAIL: service_role lacks effective or explicit EXECUTE'
    WHEN r.role_name <> 'service_role' AND NOT has_function_privilege(r.role_oid, f.function_oid, 'EXECUTE') THEN 'PASS'
    ELSE 'FAIL: unexpected effective EXECUTE privilege'
  END AS status
FROM functions f
CROSS JOIN roles r
LEFT JOIN pg_catalog.pg_proc p ON p.oid = f.function_oid
ORDER BY f.function_name, r.role_name;

-- 8. New join-request RPC must still be absent before its own migration.
SELECT
  to_regprocedure('public.create_join_request(uuid, uuid, text)') IS NULL AS target_rpc_absent,
  CASE WHEN to_regprocedure('public.create_join_request(uuid, uuid, text)') IS NULL THEN 'PASS' ELSE 'FAIL: target RPC already exists' END AS status;
