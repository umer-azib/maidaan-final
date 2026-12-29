-- Read-only production compatibility preflight for
-- 20261224000001_atomic_join_request_submission.sql.
-- Run before applying that migration. Every executable statement is SELECT-only.
-- This script does not invoke application RPCs or inspect row-level user data.

-- A. Object manifest from 20261022000001_atomic_match_capacity.sql.
-- That migration defines/replaces four functions, conditionally hardens
-- reject_join_request, and creates two triggers.
-- It creates no indexes or table constraints directly (it enforces capacity
-- through triggers). Expected: five function rows PASS and two trigger rows
-- PASS. The migration has no direct index/constraint creation statements.
WITH expected_functions(function_name, signature, expected_result, expected_security_definer) AS (
  VALUES
    ('guard_match_capacity'::text, 'public.guard_match_capacity()'::text, 'trigger'::text, false),
    ('guard_match_participant_capacity', 'public.guard_match_participant_capacity()', 'trigger', false),
    ('update_match_recruitment', 'public.update_match_recruitment(uuid,uuid,integer)', 'public.matches', true),
    ('accept_join_request', 'public.accept_join_request(uuid,uuid)', 'json', true),
    ('reject_join_request', 'public.reject_join_request(uuid,uuid)', 'json', true)
), function_results AS (
  SELECT
    e.function_name,
    e.signature AS expected_signature,
    p.oid::regprocedure::text AS actual_signature,
    pg_get_function_result(p.oid) AS actual_result,
    p.prosecdef AS actual_security_definer,
    p.proconfig AS actual_configuration,
    pg_get_userbyid(p.proowner) AS actual_owner,
    p.oid IS NOT NULL AS function_exists,
    CASE
      WHEN p.oid IS NULL THEN 'FAIL: missing exact signature'
      WHEN e.expected_result = 'public.matches'
        AND (to_regtype('public.matches') IS NULL OR p.prorettype <> to_regtype('public.matches')) THEN 'FAIL: return type differs'
      WHEN e.expected_result <> 'public.matches'
        AND pg_get_function_result(p.oid) <> e.expected_result THEN 'FAIL: return type differs'
      WHEN p.prosecdef IS DISTINCT FROM e.expected_security_definer THEN 'FAIL: SECURITY DEFINER differs'
      WHEN NOT EXISTS (
        SELECT 1
        FROM unnest(COALESCE(p.proconfig, ARRAY[]::text[])) AS config(setting)
        WHERE regexp_replace(lower(config.setting), '\s+', '', 'g') = 'search_path=public,pg_temp'
      ) THEN 'FAIL: expected search_path differs'
      ELSE 'PASS'
    END AS status,
    CASE WHEN p.oid IS NULL THEN NULL ELSE pg_get_functiondef(p.oid) END AS actual_definition
  FROM expected_functions e
  LEFT JOIN pg_catalog.pg_proc p ON p.oid = to_regprocedure(e.signature)
)
SELECT * FROM function_results ORDER BY function_name;

-- B. Unexpected overloads for the capacity functions. Expected: no rows.
-- An overload with a different signature is not a replacement for the exact
-- signature required by the application or trigger.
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
  'REVIEW: same-name overload has a different signature' AS status
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'guard_match_capacity', 'guard_match_participant_capacity',
    'update_match_recruitment', 'accept_join_request', 'reject_join_request'
  )
  AND NOT EXISTS (
    SELECT 1 FROM expected_signatures e
    WHERE to_regprocedure(e.signature) = p.oid
  )
ORDER BY p.proname, unexpected_signature;

-- C. Trigger inventory and expected definitions from 20261022000001.
-- Expected: both named triggers exist, are enabled, and call the expected
-- trigger functions on the expected tables. pg_get_triggerdef shows the
-- actual event/timing definition for comparison with the repository migration.
WITH expected_triggers(trigger_name, table_name, trigger_function) AS (
  VALUES
    ('protect_match_capacity'::text, 'matches'::text, 'public.guard_match_capacity()'::text),
    ('protect_match_participant_capacity', 'match_participants', 'public.guard_match_participant_capacity()')
)
SELECT
  e.trigger_name,
  e.table_name AS expected_table,
  c.relname AS actual_table,
  e.trigger_function AS expected_function,
  t.tgfoid::regprocedure::text AS actual_function,
  t.tgenabled AS enabled_code,
  CASE t.tgenabled WHEN 'O' THEN 'enabled' WHEN 'D' THEN 'disabled' WHEN 'R' THEN 'replica only' WHEN 'A' THEN 'always' ELSE '<missing>' END AS enabled_state,
  CASE WHEN t.oid IS NULL THEN NULL ELSE pg_get_triggerdef(t.oid, false) END AS actual_definition,
  CASE
    WHEN t.oid IS NULL THEN 'FAIL: trigger missing'
    WHEN c.relname <> e.table_name THEN 'FAIL: attached to unexpected table'
    WHEN t.tgfoid <> to_regprocedure(e.trigger_function) THEN 'FAIL: calls unexpected function'
    WHEN t.tgenabled <> 'O' THEN 'FAIL: trigger is not normally enabled'
    WHEN e.trigger_name = 'protect_match_capacity'
      AND position(
        'BEFORE INSERT OR UPDATE OF TOTAL_CAPACITY, OPEN_SLOTS ON PUBLIC.MATCHES'
        IN upper(regexp_replace(pg_get_triggerdef(t.oid, false), '\s+', ' ', 'g'))
      ) = 0 THEN 'FAIL: event/timing differs from migration'
    WHEN e.trigger_name = 'protect_match_participant_capacity'
      AND position(
        'BEFORE INSERT ON PUBLIC.MATCH_PARTICIPANTS'
        IN upper(regexp_replace(pg_get_triggerdef(t.oid, false), '\s+', ' ', 'g'))
      ) = 0 THEN 'FAIL: event/timing differs from migration'
    ELSE 'PASS'
  END AS status
FROM expected_triggers e
LEFT JOIN pg_catalog.pg_trigger t
  ON t.tgname = e.trigger_name
 AND t.tgrelid = to_regclass('public.' || e.table_name)
 AND NOT t.tgisinternal
LEFT JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
ORDER BY e.trigger_name;

-- C2. Triggers that can run indirectly during this workflow. create_join_request
-- inserts join_requests and notifications; accept_join_request updates matches
-- and inserts match_participants. Expected: only the two capacity triggers on
-- matches/match_participants; any other trigger is REVIEW and its full function
-- definition is returned for inspection.
WITH workflow_tables(table_name, relation_oid) AS (
  VALUES
    ('matches'::text, to_regclass('public.matches')),
    ('match_participants', to_regclass('public.match_participants')),
    ('join_requests', to_regclass('public.join_requests')),
    ('notifications', to_regclass('public.notifications'))
)
SELECT
  w.table_name,
  t.tgname AS trigger_name,
  t.tgfoid::regprocedure::text AS trigger_function,
  t.tgenabled AS enabled_code,
  CASE WHEN t.oid IS NULL THEN NULL ELSE pg_get_triggerdef(t.oid, false) END AS trigger_definition,
  CASE WHEN t.oid IS NULL THEN NULL ELSE pg_get_functiondef(t.tgfoid) END AS invoked_function_definition,
  CASE
    WHEN w.relation_oid IS NULL THEN 'FAIL: workflow table missing'
    WHEN t.oid IS NULL THEN 'PASS: no additional trigger'
    WHEN (w.table_name = 'matches' AND t.tgname = 'protect_match_capacity')
      OR (w.table_name = 'match_participants' AND t.tgname = 'protect_match_participant_capacity') THEN 'PASS: expected capacity trigger'
    ELSE 'REVIEW: additional trigger runs in this workflow'
  END AS status
FROM workflow_tables w
LEFT JOIN pg_catalog.pg_trigger t ON t.tgrelid = w.relation_oid AND NOT t.tgisinternal
ORDER BY w.table_name, t.tgname;

-- D. Constraints and indexes relevant to capacity/request integrity.
-- None are created by the atomic capacity migration itself. These are
-- pre-existing safeguards established by earlier migrations; expected: five
-- PASS rows for the four named checks/unique constraints and supporting index.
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
    WHEN c.oid IS NULL THEN 'FAIL: required pre-existing constraint missing'
    WHEN c.contype::text <> e.expected_type THEN 'FAIL: unexpected constraint type'
    WHEN NOT c.convalidated THEN 'FAIL: constraint is not validated'
    WHEN e.constraint_name = 'matches_total_capacity_check'
      AND regexp_replace(lower(pg_get_constraintdef(c.oid, true)), '[[:space:]()]', '', 'g')
          <> 'checktotal_capacity>=2andtotal_capacity<=30'
      THEN 'FAIL: total-capacity constraint definition differs'
    WHEN e.constraint_name = 'matches_open_slots_check'
      AND regexp_replace(lower(pg_get_constraintdef(c.oid, true)), '[[:space:]()]', '', 'g')
          <> 'checkopen_slots>=0andopen_slots<=total_capacity'
      THEN 'FAIL: available-slot constraint definition differs'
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
    WHEN i.indexrelid IS NULL THEN 'FAIL: required pre-existing index missing'
    WHEN NOT i.indisvalid OR NOT i.indisready THEN 'FAIL: index is invalid or not ready'
    ELSE 'PASS'
  END
FROM expected_indexes e
LEFT JOIN pg_catalog.pg_index i
  ON i.indexrelid = to_regclass('public.' || e.index_name)
 AND i.indrelid = to_regclass('public.' || e.table_name)
ORDER BY object_type, table_name, object_name;

-- D2. Existing match rows must satisfy the capacity invariants before the
-- atomic join-request migration is considered. Expected: invalid_match_count=0.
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

-- E. Supplemental capacity invariant markers from actual function definitions.
-- PASS means only that a fragment is present. It does not prove that either
-- replaceable RPC matches the reviewed production body exactly. Query A
-- returns the complete current definitions for human comparison.
WITH definitions AS (
  SELECT
    p.proname,
    upper(regexp_replace(pg_get_functiondef(p.oid), '\s+', ' ', 'g')) AS definition
  FROM pg_catalog.pg_proc p
  JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.oid IN (
      to_regprocedure('public.guard_match_capacity()'),
      to_regprocedure('public.guard_match_participant_capacity()'),
      to_regprocedure('public.update_match_recruitment(uuid,uuid,integer)'),
      to_regprocedure('public.accept_join_request(uuid,uuid)')
    )
), checks(check_name, function_name, required_fragment) AS (
  VALUES
    ('capacity trigger rejects negative open slots', 'guard_match_capacity'::text, 'NEW.OPEN_SLOTS < 0'::text),
    ('capacity trigger rejects open slots above total capacity', 'guard_match_capacity', 'NEW.OPEN_SLOTS > NEW.TOTAL_CAPACITY'),
    ('capacity trigger rejects slots above capacity', 'guard_match_capacity'::text, 'CONFIRMED + NEW.OPEN_SLOTS > NEW.TOTAL_CAPACITY'::text),
    ('participant trigger locks the match row', 'guard_match_participant_capacity', 'FOR UPDATE'),
    ('participant trigger rejects a full match', 'guard_match_participant_capacity', 'CONFIRMED >= M.TOTAL_CAPACITY'),
    ('participant trigger protects remaining capacity', 'guard_match_participant_capacity', 'CONFIRMED + 1 + M.OPEN_SLOTS > M.TOTAL_CAPACITY'),
    ('recruitment RPC locks the match row', 'update_match_recruitment', 'FOR UPDATE'),
    ('recruitment RPC checks remaining capacity', 'update_match_recruitment', 'P_OPEN_SLOTS > M.TOTAL_CAPACITY-N'),
    ('accept RPC locks the join request', 'accept_join_request', 'FROM PUBLIC.JOIN_REQUESTS WHERE ID=P_REQUEST_ID FOR UPDATE'),
    ('accept RPC locks the match row', 'accept_join_request', 'FROM PUBLIC.MATCHES WHERE ID=R.MATCH_ID FOR UPDATE'),
    ('accept RPC requires pending status', 'accept_join_request', 'R.STATUS<>''PENDING'''),
    ('accept RPC decrements open slots', 'accept_join_request', 'SLOTS:=LEAST(M.OPEN_SLOTS-1,M.TOTAL_CAPACITY-N-1)'),
    ('accept RPC inserts participant after capacity update', 'accept_join_request', 'INSERT INTO PUBLIC.MATCH_PARTICIPANTS')
)
SELECT
  c.check_name,
  c.function_name,
  CASE
    WHEN d.proname IS NULL THEN 'FAIL: function missing'
    WHEN c.function_name IN ('update_match_recruitment', 'accept_join_request')
      THEN 'INFO: supplemental fragment only; it does not determine exact-body compatibility'
    WHEN c.check_name = 'accept RPC inserts participant after capacity update'
      AND position('UPDATE PUBLIC.MATCHES' IN d.definition) > 0
      AND position('UPDATE PUBLIC.MATCHES' IN d.definition) < position(c.required_fragment IN d.definition) THEN 'PASS'
    WHEN position(c.required_fragment IN d.definition) > 0 THEN 'PASS'
    ELSE 'FAIL: expected invariant fragment missing'
  END AS status,
  c.required_fragment
FROM checks c
LEFT JOIN definitions d ON d.proname = c.function_name
ORDER BY c.function_name, c.check_name;

-- E2. Historical pre-capacity production baselines, captured in the adjacent
-- approved artifact. This 12/24 preflight runs after the capacity migration,
-- so these hashes are informational here and are not expected to match the
-- replaced live functions.
SELECT
  baseline.signature,
  baseline.sha256_of_exact_utf8_prosrc,
  'INFO: approved historical pre-10/22 baseline; use the 10/22 manual preflight for its compatibility comparison'::text AS status
FROM (VALUES
  ('public.accept_join_request(uuid,uuid)'::text, 'bbe31c9b8d4f9ff3b88aeaa71c5627d105c60983f6844bc69283d715f7968a66'::text),
  ('public.update_match_recruitment(uuid,uuid,integer)', '8cbd7a02c74d4a56a97e098c79f61fda32acc069c350d01bc64c3a14a355d2db')
) AS baseline(signature, sha256_of_exact_utf8_prosrc)
ORDER BY baseline.signature;

-- F. New-RPC compatibility facts.
-- The new create_join_request RPC does not call accept_join_request or another
-- application-defined function; it uses PostgreSQL built-ins, locks the target
-- matches row FOR UPDATE, and checks status/open_slots before inserting a
-- pending request. Expected before migration: exact target function absent.
SELECT
  to_regprocedure('public.create_join_request(uuid, uuid, text)') IS NULL AS target_rpc_absent,
  CASE WHEN to_regprocedure('public.create_join_request(uuid, uuid, text)') IS NULL THEN 'PASS' ELSE 'FAIL: target RPC already exists' END AS status,
  'Repository definition contains SELECT ... FROM public.matches WHERE id = p_match_id FOR UPDATE; requires status OPEN/UPCOMING and open_slots > 0.'::text AS repository_lock_and_slot_expectation;

-- G. Service-role boundaries reasserted by the capacity migration.
-- Expected: anon/authenticated cannot execute; service_role can execute for
-- each function defined or conditionally hardened by that migration.
-- Effective privilege includes role membership and PUBLIC grants.
WITH targets(function_name, signature, function_oid) AS (
  VALUES
    ('update_match_recruitment'::text, 'public.update_match_recruitment(uuid,uuid,integer)'::text,
      to_regprocedure('public.update_match_recruitment(uuid,uuid,integer)')),
    ('accept_join_request', 'public.accept_join_request(uuid,uuid)',
      to_regprocedure('public.accept_join_request(uuid,uuid)')),
    ('reject_join_request', 'public.reject_join_request(uuid,uuid)',
      to_regprocedure('public.reject_join_request(uuid,uuid)'))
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
  CASE WHEN f.function_oid IS NULL OR r.role_oid IS NULL THEN NULL
       ELSE has_function_privilege(r.role_oid, f.function_oid, 'EXECUTE') END AS effective_execute,
  CASE
    WHEN f.function_oid IS NULL THEN 'FAIL: function missing'
    WHEN r.role_oid IS NULL THEN 'FAIL: role missing'
    WHEN r.role_name = 'service_role' AND has_function_privilege(r.role_oid, f.function_oid, 'EXECUTE') THEN 'PASS'
    WHEN r.role_name <> 'service_role' AND NOT has_function_privilege(r.role_oid, f.function_oid, 'EXECUTE') THEN 'PASS'
    ELSE 'FAIL: unexpected effective EXECUTE privilege'
  END AS status
FROM targets f
CROSS JOIN roles r
ORDER BY f.function_name, r.role_name;
