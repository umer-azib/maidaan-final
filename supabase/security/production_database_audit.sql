-- Maidaan consolidated PRODUCTION DATABASE AUDIT.
-- READ ONLY: catalog queries and aggregate counts only. No migration, DDL,
-- account/profile values, object names, tokens, or credential contents are read.
-- Safe to run in Supabase SQL Editor. Run the ledger query below only if the
-- first query confirms the standard ledger relation exists.

-- A. Migration ledger discovery (first).
select to_regclass('supabase_migrations.schema_migrations') as standard_ledger;
-- If standard_ledger is not NULL, run this separately. If NULL, inspect the
-- deployment's configured migration ledger and adapt the query there.
-- select version, name
-- from supabase_migrations.schema_migrations
-- order by version;

-- Local migration inventory, derived from this checkout. This list is not
-- evidence that any version was applied remotely. Compare it to the ledger.
with local_migrations(version, filename) as (
  values
    ('20261009000001','20261009000001_create_maidaan_tables.sql'),
    ('20261011000001','20261011000001_create_matches_table.sql'),
    ('20261013000001','20261013000001_create_join_requests_and_participants.sql'),
    ('20261013000002','20261013000002_accept_join_request_function.sql'),
    ('20261013000003','20261013000003_create_notifications_table.sql'),
    ('20261013000004','20261013000004_create_chat_schema.sql'),
    ('20261013000005','20261013000005_find_or_create_direct_chat_function.sql'),
    ('20261013000006','20261013000006_create_hub_courts_table.sql'),
    ('20261013000007','20261013000007_create_admin_hub_verification_and_reports_schema.sql'),
    ('20261013000008','20261013000008_review_hub_verification_function.sql'),
    ('20261016000001','20261016000001_create_user_roles_table.sql'),
    ('20261016000002','20261016000002_create_teams_and_team_members_tables.sql'),
    ('20261017000001','20261017000001_hub_availability_and_account_moderation.sql'),
    ('20261017000002','20261017000002_venue_bookings.sql'),
    ('20261017000003','20261017000003_location_profiles.sql'),
    ('20261018000001','20261018000001_f0_stabilization.sql'),
    ('20261020000001','20261020000001_assistant_history.sql'),
    ('20261021000001','20261021000001_database_security_reconciliation.sql'),
    ('20261022000001','20261022000001_atomic_match_capacity.sql'),
    ('20261023000001','20261023000001_restrict_public_roster_and_courts.sql')
)
select version, filename, 'compare manually with migration ledger' as review_action
from local_migrations order by version;
-- If and only if the standard ledger relation exists, this query computes
-- pending versions from this checkout. If not, adapt to the configured ledger.
-- with local_migrations(version,filename) as (values
--   ('20261009000001','20261009000001_create_maidaan_tables.sql'),
--   ('20261011000001','20261011000001_create_matches_table.sql'),
--   ('20261013000001','20261013000001_create_join_requests_and_participants.sql'),
--   ('20261013000002','20261013000002_accept_join_request_function.sql'),
--   ('20261013000003','20261013000003_create_notifications_table.sql'),
--   ('20261013000004','20261013000004_create_chat_schema.sql'),
--   ('20261013000005','20261013000005_find_or_create_direct_chat_function.sql'),
--   ('20261013000006','20261013000006_create_hub_courts_table.sql'),
--   ('20261013000007','20261013000007_create_admin_hub_verification_and_reports_schema.sql'),
--   ('20261013000008','20261013000008_review_hub_verification_function.sql'),
--   ('20261016000001','20261016000001_create_user_roles_table.sql'),
--   ('20261016000002','20261016000002_create_teams_and_team_members_tables.sql'),
--   ('20261017000001','20261017000001_hub_availability_and_account_moderation.sql'),
--   ('20261017000002','20261017000002_venue_bookings.sql'),
--   ('20261017000003','20261017000003_location_profiles.sql'),
--   ('20261018000001','20261018000001_f0_stabilization.sql'),
--   ('20261020000001','20261020000001_assistant_history.sql'),
--   ('20261021000001','20261021000001_database_security_reconciliation.sql'),
--   ('20261022000001','20261022000001_atomic_match_capacity.sql'),
--   ('20261023000001','20261023000001_restrict_public_roster_and_courts.sql')
-- )
-- select l.version,l.filename,'PENDING' as local_status
-- from local_migrations l
-- where not exists (select 1 from supabase_migrations.schema_migrations m
--                   where m.version=l.version)
-- order by l.version;

-- B. All public base tables and RLS flags.
select n.nspname as schema_name, c.relname as table_name,
       c.relrowsecurity as rls_enabled, c.relforcerowsecurity as rls_forced,
       pg_get_userbyid(c.relowner) as owner
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind in ('r','p')
order by c.relname;

-- C. All public columns and types (no row values).
select table_name, ordinal_position, column_name, data_type, udt_name,
       is_nullable, column_default, is_generated, generation_expression
from information_schema.columns
where table_schema='public'
order by table_name, ordinal_position;

-- D. Primary/unique/check/exclusion constraints and foreign keys.
select con.conrelid::regclass as table_name, con.conname as constraint_name,
       case con.contype when 'p' then 'PRIMARY KEY' when 'u' then 'UNIQUE'
         when 'c' then 'CHECK' when 'f' then 'FOREIGN KEY'
         when 'x' then 'EXCLUSION' else con.contype::text end as constraint_type,
       pg_get_constraintdef(con.oid, true) as definition,
       con.convalidated as validated
from pg_constraint con join pg_namespace n on n.oid=con.connamespace
where n.nspname='public'
order by con.conrelid::regclass::text, con.conname;

-- E. All public indexes, definitions, validity and readiness.
select tbl.relname as table_name, idx.relname as index_name,
       i.indisprimary as is_primary, i.indisunique as is_unique,
       i.indisvalid as is_valid, i.indisready as is_ready,
       pg_get_indexdef(i.indexrelid) as definition
from pg_index i join pg_class tbl on tbl.oid=i.indrelid
join pg_class idx on idx.oid=i.indexrelid
join pg_namespace n on n.oid=tbl.relnamespace
where n.nspname='public'
order by tbl.relname, idx.relname;

-- F. Every public RLS policy, including permissive/restrictive mode and both
-- predicates. PostgreSQL permissive policies OR together; restrictive policies
-- AND together. Check all policies, not just the expected names.
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies where schemaname='public'
order by tablename, policyname;

-- G. Explicit table/schema ACL entries, including PUBLIC (grantee_oid=0).
-- This shows ACL entries, not owner implicit rights or default privileges.
select n.nspname as schema_name, c.relname as table_name,
       case a.grantee when 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end as grantee,
       a.privilege_type, a.is_grantable
from pg_class c join pg_namespace n on n.oid=c.relnamespace
cross join lateral aclexplode(coalesce(c.relacl, acldefault(case when c.relkind='S' then 'S' else 'r' end,c.relowner))) a
where n.nspname='public' and c.relkind in ('r','p','v','m','S','f')
order by c.relname, grantee, a.privilege_type;

select n.nspname as schema_name,
       case a.grantee when 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end as grantee,
       a.privilege_type, a.is_grantable
from pg_namespace n
cross join lateral aclexplode(coalesce(n.nspacl, acldefault('n',n.nspowner))) a
where n.nspname in ('public','storage')
order by n.nspname, grantee, a.privilege_type;

-- Effective common table privileges for anon/authenticated/service_role on
-- critical tables. false is expected where no direct PostgREST access is needed.
with critical(table_name) as (values
 ('profiles'),('user_roles'),('player_profiles'),('captain_profiles'),('hub_owner_profiles'),
 ('teams'),('team_members'),('matches'),('match_participants'),('join_requests'),
 ('notifications'),('chat_rooms'),('chat_room_members'),('chat_messages'),('hub_courts'),
 ('hub_slots'),('hub_verification_requests'),('venue_bookings'),('reports'),('account_moderation_log')
)
select c.table_name, r.role_name,
       case when to_regclass('public.'||c.table_name) is null then null
         else has_table_privilege(r.role_name,to_regclass('public.'||c.table_name),'SELECT') end as can_select,
       case when to_regclass('public.'||c.table_name) is null then null
         else has_table_privilege(r.role_name,to_regclass('public.'||c.table_name),'INSERT') end as can_insert,
       case when to_regclass('public.'||c.table_name) is null then null
         else has_table_privilege(r.role_name,to_regclass('public.'||c.table_name),'UPDATE') end as can_update,
       case when to_regclass('public.'||c.table_name) is null then null
         else has_table_privilege(r.role_name,to_regclass('public.'||c.table_name),'DELETE') end as can_delete
from critical c cross join (values ('anon'),('authenticated'),('service_role')) r(role_name)
order by c.table_name, r.role_name;

-- H. All public routines: owner, identity, SECURITY DEFINER, volatility,
-- configured search_path and raw ACL. The next query reports effective execute.
select p.oid::regprocedure as function_signature,
       pg_get_userbyid(p.proowner) as function_owner,
       owner_role.rolsuper as owner_is_superuser,
       owner_role.rolbypassrls as owner_bypasses_rls,
       p.prosecdef as security_definer, p.provolatile as volatility,
       p.proconfig as function_settings, p.proacl as function_acl,
       pg_get_function_identity_arguments(p.oid) as identity_arguments
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
join pg_roles owner_role on owner_role.oid=p.proowner
where n.nspname='public' and p.prokind in ('f','p')
order by 1;

select p.oid::regprocedure as function_signature,
       has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
       has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute,
       has_function_privilege('service_role',p.oid,'EXECUTE') as service_role_execute
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.prokind in ('f','p')
order by 1;

-- I. Storage visibility and policy inventory. Never list object names/paths.
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets order by id;
select c.relname as storage_table, c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='storage' and c.relname in ('objects','buckets');
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies where schemaname='storage'
order by tablename, policyname;
select bucket_id, count(*) as object_count
from storage.objects group by bucket_id order by bucket_id;

-- J. Critical table presence, columns, RLS and grants as a compact checklist.
with critical(table_name) as (values
 ('profiles'),('user_roles'),('player_profiles'),('captain_profiles'),('hub_owner_profiles'),
 ('teams'),('team_members'),('matches'),('match_participants'),('join_requests'),
 ('notifications'),('chat_rooms'),('chat_room_members'),('chat_messages'),('hub_courts'),
 ('hub_slots'),('hub_verification_requests'),('venue_bookings'),('reports'),('account_moderation_log')
)
select x.table_name, to_regclass('public.'||x.table_name) is not null as exists,
       c.relrowsecurity as rls_enabled, c.relforcerowsecurity as rls_forced
from critical x left join pg_class c on c.oid=to_regclass('public.'||x.table_name)
order by x.table_name;

-- K. Data-level safety preflight: aggregate anomalies only; no IDs or row data.
-- Missing relations are expected to produce no row from the guarded catalog
-- checks above; run these two queries only if both relations exist.
-- select count(*) as match_capacity_anomalies
-- from public.matches m left join lateral (
--   select count(*)::integer as confirmed from public.match_participants mp where mp.match_id=m.id
-- ) p on true
-- where m.total_capacity is null or m.open_slots is null or m.total_capacity < 0
--    or m.open_slots < 0 or m.open_slots > m.total_capacity
--    or p.confirmed + m.open_slots > m.total_capacity;
-- select count(*) as duplicate_match_participant_pairs
-- from (select match_id,player_id from public.match_participants
--       group by match_id,player_id having count(*)>1) d;

-- Review notes: catalog visibility depends on the SQL Editor's operator role.
-- This audit does not prove application behavior, migration-file checksums,
-- Supabase Dashboard Auth settings, edge secrets, or that a listed migration is
-- the exact source previously applied. Preserve output securely and redact
-- identifiers before sharing.
