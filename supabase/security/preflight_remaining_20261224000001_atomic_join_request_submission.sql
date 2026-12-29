-- Supplementary read-only preflight for
-- 20261224000001_atomic_join_request_submission.sql.
-- Run BEFORE the migration in Supabase SQL Editor.
-- Every executable statement is SELECT-only. query_to_xml is used only to
-- execute fixed, generated SELECT statements when optional columns/relations
-- exist; it is not used with any mutating SQL.

-- 1. profiles.account_status metadata and actual distinct values/counts.
-- Expected: PASS, data_type=text, is_nullable=NO. Review returned values;
-- the repository migration allows ACTIVE and SUSPENDED.
WITH column_check AS (
  SELECT c.data_type, c.udt_name, c.is_nullable
  FROM information_schema.columns c
  WHERE c.table_schema = 'public'
    AND c.table_name = 'profiles'
    AND c.column_name = 'account_status'
)
SELECT
  CASE
    WHEN NOT EXISTS (SELECT 1 FROM column_check) THEN 'FAIL'
    WHEN (SELECT data_type = 'text' AND is_nullable = 'NO' FROM column_check) THEN 'PASS'
    ELSE 'FAIL'
  END AS status,
  COALESCE((SELECT data_type FROM column_check), '<missing>') AS data_type,
  COALESCE((SELECT udt_name FROM column_check), '<missing>') AS udt_name,
  COALESCE((SELECT is_nullable FROM column_check), '<missing>') AS is_nullable,
  CASE
    WHEN EXISTS (SELECT 1 FROM column_check) THEN query_to_xml(
      'SELECT account_status::text AS account_status, count(*)::bigint AS row_count, '
      'CASE WHEN account_status::text IN (''ACTIVE'', ''SUSPENDED'') THEN ''PASS'' '
      'WHEN account_status IS NULL THEN ''FAIL: NULL status'' ELSE ''FAIL: unexpected status value'' END AS value_status '
      'FROM public.profiles GROUP BY account_status::text ORDER BY account_status::text',
      true, false, ''
    )
    ELSE XMLPARSE(DOCUMENT '<table/>')
  END AS account_status_values_and_counts;

-- 1b. All columns read or written by the new function, with repository-derived
-- expected types. Expected: every row PASS. This catches missing columns even
-- when the tables themselves already exist.
WITH required_columns(table_name, column_name, expected_data_type) AS (
  VALUES
    ('profiles'::text, 'id'::text, 'uuid'::text),
    ('profiles', 'name', 'text'),
    ('profiles', 'account_status', 'text'),
    ('user_roles', 'user_id', 'uuid'),
    ('user_roles', 'role', 'text'),
    ('user_roles', 'status', 'text'),
    ('matches', 'id', 'uuid'),
    ('matches', 'captain_id', 'uuid'),
    ('matches', 'status', 'text'),
    ('matches', 'open_slots', 'integer'),
    ('matches', 'date', 'date'),
    ('matches', 'start_time', 'time without time zone'),
    ('matches', 'title', 'text'),
    ('join_requests', 'id', 'uuid'),
    ('join_requests', 'match_id', 'uuid'),
    ('join_requests', 'player_id', 'uuid'),
    ('join_requests', 'status', 'text'),
    ('join_requests', 'message', 'text'),
    ('join_requests', 'created_at', 'timestamp with time zone'),
    ('join_requests', 'updated_at', 'timestamp with time zone'),
    ('match_participants', 'match_id', 'uuid'),
    ('match_participants', 'player_id', 'uuid'),
    ('notifications', 'user_id', 'uuid'),
    ('notifications', 'type', 'text'),
    ('notifications', 'title', 'text'),
    ('notifications', 'message', 'text'),
    ('notifications', 'match_id', 'uuid'),
    ('notifications', 'join_request_id', 'uuid')
)
SELECT
  r.table_name,
  r.column_name,
  r.expected_data_type,
  c.data_type AS actual_data_type,
  c.udt_name AS actual_udt_name,
  c.is_nullable AS actual_is_nullable,
  CASE
    WHEN c.column_name IS NULL THEN 'FAIL: missing column'
    WHEN c.data_type <> r.expected_data_type THEN 'FAIL: unexpected data type'
    ELSE 'PASS'
  END AS status
FROM required_columns r
LEFT JOIN information_schema.columns c
  ON c.table_schema = 'public'
 AND c.table_name = r.table_name
 AND c.column_name = r.column_name
ORDER BY r.table_name, r.column_name;

-- 2a. Actual user_roles columns. The function reads user_id, role, and status.
-- Expected: those columns are present with uuid/text/text types; all other
-- returned columns are reported for review rather than treated as errors.
SELECT
  c.ordinal_position,
  c.column_name,
  c.data_type,
  c.udt_name,
  c.is_nullable,
  CASE
    WHEN c.column_name = 'user_id' AND c.data_type = 'uuid' THEN 'PASS: required column/type'
    WHEN c.column_name IN ('role', 'status') AND c.data_type = 'text' THEN 'PASS: required column/type'
    WHEN c.column_name IN ('user_id', 'role', 'status') THEN 'FAIL: unexpected required-column type'
    ELSE 'INFO: additional actual column'
  END AS check_status
FROM information_schema.columns c
WHERE c.table_schema = 'public'
  AND c.table_name = 'user_roles'
ORDER BY c.ordinal_position;

-- 2b. Required user_roles columns, including absent-column results.
-- Expected: three rows, all PASS.
WITH required(column_name, expected_data_type) AS (
  VALUES ('user_id'::text, 'uuid'::text), ('role'::text, 'text'::text), ('status'::text, 'text'::text)
)
SELECT
  r.column_name,
  r.expected_data_type,
  c.data_type AS actual_data_type,
  c.udt_name AS actual_udt_name,
  c.is_nullable AS actual_is_nullable,
  CASE
    WHEN c.column_name IS NULL THEN 'FAIL: missing column'
    WHEN c.data_type <> r.expected_data_type THEN 'FAIL: unexpected data type'
    ELSE 'PASS'
  END AS status
FROM required r
LEFT JOIN information_schema.columns c
  ON c.table_schema = 'public'
 AND c.table_name = 'user_roles'
 AND c.column_name = r.column_name
ORDER BY r.column_name;

-- 2c. Actual distinct role names and role statuses with counts.
-- Expected: XML containing role_counts and status_counts, each with a
-- per-value PASS/FAIL. The underlying
-- SELECTs run only when all three required columns exist.
WITH required_columns AS (
  SELECT count(*) = 3 AS ready
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'user_roles'
    AND column_name IN ('user_id', 'role', 'status')
)
SELECT
  CASE WHEN (SELECT ready FROM required_columns) THEN 'PASS' ELSE 'FAIL: required columns missing' END AS status,
  CASE
    WHEN (SELECT ready FROM required_columns) THEN query_to_xml(
      'SELECT ''role_counts'' AS result_set, role::text AS value, count(*)::bigint AS row_count, '
      'CASE WHEN role::text IN (''PLAYER'', ''TEAM_CAPTAIN'', ''HUB_OWNER'', ''ADMIN'') THEN ''PASS'' '
      'WHEN role IS NULL THEN ''FAIL: NULL role'' ELSE ''FAIL: unexpected role value'' END AS value_status '
      'FROM public.user_roles GROUP BY role::text '
      'UNION ALL '
      'SELECT ''status_counts'' AS result_set, status::text AS value, count(*)::bigint AS row_count, '
      'CASE WHEN status::text IN (''ACTIVE'', ''REVOKED'') THEN ''PASS'' '
      'WHEN status IS NULL THEN ''FAIL: NULL role status'' ELSE ''FAIL: unexpected role status value'' END AS value_status '
      'FROM public.user_roles GROUP BY status::text '
      'ORDER BY result_set, value',
      true, false, ''
    )
    ELSE XMLPARSE(DOCUMENT '<table/>')
  END AS role_and_status_values_and_counts;

-- 3a. Discover migration-ledger tables and their actual columns.
-- Expected: the standard supabase_migrations.schema_migrations relation is
-- present with a version column. Other locations/shapes require REVIEW.
SELECT
  n.nspname AS schema_name,
  c.relname AS relation_name,
  CASE c.relkind
    WHEN 'r' THEN 'table'
    WHEN 'p' THEN 'partitioned table'
    WHEN 'v' THEN 'view'
    WHEN 'm' THEN 'materialized view'
    ELSE c.relkind::text
  END AS relation_kind,
  string_agg(a.attname, ', ' ORDER BY a.attnum) AS actual_columns,
  CASE
    WHEN n.nspname = 'supabase_migrations' AND c.relname = 'schema_migrations'
      AND c.relkind IN ('r', 'p')
      AND bool_or(a.attname = 'version') THEN 'PASS: standard ledger shape usable'
    ELSE 'REVIEW: nonstandard location or structure'
  END AS status
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
WHERE c.relname = 'schema_migrations'
  AND n.nspname NOT IN ('pg_catalog', 'information_schema')
GROUP BY n.nspname, c.relname, c.relkind
ORDER BY n.nspname, c.relname;

-- 3b. Check migration history using exact repository versions and filenames.
-- The supplied ...00000 values do not match repository filenames; the exact
-- versions below are derived from those filenames. The notifications
-- migration is included because the new RPC inserts into public.notifications.
-- PASS means the exact repository version is recorded. FAIL means it is not.
-- REVIEW means the standard ledger is absent or has a different shape.
WITH repository_migrations(supplied_version, repository_version, filename, dependency) AS (
  VALUES
    ('20261009000000'::text, '20261009000001'::text, '20261009000001_create_maidaan_tables.sql'::text, 'profiles'),
    ('20261011000000'::text, '20261011000001'::text, '20261011000001_create_matches_table.sql'::text, 'matches'),
    ('20261013000000'::text, '20261013000001'::text, '20261013000001_create_join_requests_and_participants.sql'::text, 'join_requests and match_participants'),
    (NULL::text, '20261013000003'::text, '20261013000003_create_notifications_table.sql'::text, 'notifications; required by function body'),
    ('20261016000000'::text, '20261016000001'::text, '20261016000001_create_user_roles_table.sql'::text, 'user_roles'),
    ('20261017000000'::text, '20261017000001'::text, '20261017000001_hub_availability_and_account_moderation.sql'::text, 'profiles.account_status'),
    ('20261022000000'::text, '20261022000001'::text, '20261022000001_atomic_match_capacity.sql'::text, 'match-capacity invariants')
), ledger AS (
  SELECT
    to_regclass('supabase_migrations.schema_migrations') AS ledger_oid,
    EXISTS (
      SELECT 1
      FROM pg_catalog.pg_class c
      WHERE c.oid = to_regclass('supabase_migrations.schema_migrations')
        AND c.relkind IN ('r', 'p')
    ) AS is_table,
    EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'supabase_migrations'
        AND table_name = 'schema_migrations'
        AND column_name = 'version'
    ) AS has_version,
    (SELECT count(*) FROM information_schema.tables WHERE table_name = 'schema_migrations') AS same_named_ledger_count
)
SELECT
  m.supplied_version,
  m.repository_version,
  m.filename,
  m.dependency,
  (m.supplied_version IS NULL OR m.supplied_version = m.repository_version) AS supplied_version_matches_repository,
  CASE
    WHEN l.ledger_oid IS NULL OR NOT l.is_table OR NOT l.has_version THEN 'REVIEW: inspect actual migration ledger structure'
    WHEN l.same_named_ledger_count > 1 THEN 'REVIEW: multiple schema_migrations relations exist'
    WHEN COALESCE((xpath(
      '/table/row/recorded/text()',
      query_to_xml(
        format(
          'SELECT EXISTS (SELECT 1 FROM %I.%I WHERE %I::text = %L) AS recorded',
          'supabase_migrations', 'schema_migrations', 'version', m.repository_version
        ),
        true, false, ''
      )
    ))[1]::text::boolean, false) THEN 'PASS'
    ELSE 'FAIL: exact repository version is not recorded'
  END AS status,
  CASE
    WHEN l.ledger_oid IS NULL OR NOT l.is_table OR NOT l.has_version THEN NULL
    ELSE COALESCE((xpath(
      '/table/row/recorded/text()',
      query_to_xml(
        format(
          'SELECT EXISTS (SELECT 1 FROM %I.%I WHERE %I::text = %L) AS recorded',
          'supabase_migrations', 'schema_migrations', 'version', m.repository_version
        ),
        true, false, ''
      )
    ))[1]::text::boolean, false)
  END AS repository_version_recorded
FROM repository_migrations m
CROSS JOIN ledger l
ORDER BY m.repository_version;

-- 4a. Confirm exact target function absence and list every same-name overload.
-- Expected before migration: target_signature_exists = false and zero overload
-- rows in the following query. If overload rows appear, review their owner,
-- SECURITY DEFINER flag, search_path, and ACL before proceeding.
SELECT
  to_regprocedure('public.create_join_request(uuid, uuid, text)') IS NOT NULL AS target_signature_exists,
  CASE WHEN to_regprocedure('public.create_join_request(uuid, uuid, text)') IS NULL THEN 'PASS' ELSE 'FAIL: target signature already exists' END AS status,
  (SELECT count(*) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'create_join_request') AS same_name_overload_count;

SELECT
  p.oid::regprocedure::text AS existing_signature,
  pg_get_userbyid(p.proowner) AS function_owner,
  p.prosecdef AS security_definer,
  p.proconfig AS function_configuration,
  p.proacl AS explicit_function_acl
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname = 'create_join_request'
ORDER BY p.oid::regprocedure::text;

-- 4b. Custom roles with effective EXECUTE on any existing same-name overload.
-- Empty results are expected when no overload exists. Effective privilege
-- includes PUBLIC and inherited role membership.
SELECT
  p.oid::regprocedure::text AS existing_signature,
  r.rolname AS custom_role,
  r.rolinherit AS role_inherits_memberships,
  has_function_privilege(r.oid, p.oid, 'EXECUTE') AS effective_execute,
  CASE WHEN p.proacl IS NULL THEN false ELSE EXISTS (
    SELECT 1 FROM aclexplode(p.proacl) acl
    WHERE acl.grantee = r.oid AND acl.privilege_type = 'EXECUTE'
  ) END AS direct_explicit_acl_execute
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
CROSS JOIN pg_catalog.pg_roles r
WHERE n.nspname = 'public'
  AND p.proname = 'create_join_request'
  AND r.rolname !~ '^pg_'
  AND r.rolname NOT IN (
    'postgres', 'anon', 'authenticated', 'service_role', 'supabase_admin',
    'supabase_auth_admin', 'authenticator', 'dashboard_user', 'pgbouncer'
  )
  AND has_function_privilege(r.oid, p.oid, 'EXECUTE')
ORDER BY existing_signature, custom_role;

-- 4c. Custom roles with effective USAGE membership in service_role (and thus
-- able to inherit its function EXECUTE grant). Expected: PASS with an empty
-- array if none exist; REVIEW if any custom role is returned.
SELECT
  CASE WHEN to_regrole('service_role') IS NULL THEN 'FAIL: service_role is missing'
       WHEN count(*) = 0 THEN 'PASS: no custom inheritors found'
       ELSE 'REVIEW: custom inheritors found' END AS status,
  COALESCE(jsonb_agg(jsonb_build_object('role', r.rolname) ORDER BY r.rolname), '[]'::jsonb)
    AS custom_service_role_inheritors
FROM pg_catalog.pg_roles r
WHERE to_regrole('service_role') IS NOT NULL
  AND r.oid <> to_regrole('service_role')::oid
  AND r.rolname !~ '^pg_'
  AND r.rolname NOT IN (
    'postgres', 'anon', 'authenticated', 'service_role', 'supabase_admin',
    'supabase_auth_admin', 'authenticator', 'dashboard_user', 'pgbouncer'
  )
  AND pg_has_role(r.oid, to_regrole('service_role')::oid, 'USAGE');
