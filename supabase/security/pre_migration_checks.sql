-- Maidaan security migration PRE-CHECKS.
-- Run BEFORE 20261023000001_restrict_public_roster_and_courts.sql.
-- Read-only: metadata and aggregate SELECTs only. Do not run any migration here.

-- 1) Locate Supabase's migration ledger. If NULL, inspect the deployment's
-- configured migration ledger instead; a local filename is not proof of deploy.
select to_regclass('supabase_migrations.schema_migrations') as migration_ledger;
-- When present, run:
-- select version, name from supabase_migrations.schema_migrations
-- where version in ('20261013000006','20261016000002','20261017000001',
--                   '20261018000001','20261021000001','20261022000001',
--                   '20261023000001') order by version;
-- Expected before applying this migration: 20261023000001 is absent.

-- 2) Confirm required relations and columns exist.
select table_name, column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and (table_name, column_name) in (
    ('hub_courts','hub_owner_id'), ('team_members','team_id'),
    ('team_members','user_id'), ('team_members','status'),
    ('hub_owner_profiles','user_id'), ('hub_owner_profiles','is_verified'),
    ('profiles','account_status'), ('teams','captain_id'),
    ('user_roles','role'), ('user_roles','status')
  )
order by table_name, ordinal_position;
-- Expected: every listed column exists. account_status is added in
-- 20261017000001_hub_availability_and_account_moderation.sql.

-- 3) Confirm RLS is enabled on the two affected and related tables.
select c.relname as table_name, c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in (
  'hub_courts','team_members','teams','hub_owner_profiles','profiles','user_roles'
)
order by c.relname;
-- Expected: rls_enabled = true on every returned table.

-- 4) Inventory all policies. Extra permissive SELECT policies matter because
-- PostgreSQL combines permissive policies with OR.
select tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('hub_courts','team_members','teams','hub_owner_profiles','profiles','user_roles')
order by tablename, policyname;
-- Known older broad policies:
--   hub_courts: "Authenticated users can view hub courts"
--   team_members: "Authenticated users can view team members"
-- If other SELECT policies exist on either table, review their predicates before
-- applying. Do not proceed while an unexplained permissive policy remains.

-- 5) Effective table and schema grants.
select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in ('hub_courts','team_members','teams','hub_owner_profiles','profiles','user_roles')
  and grantee in ('anon','authenticated','service_role')
order by table_name, grantee, privilege_type;
select grantee, privilege_type
from information_schema.role_schema_grants
where schema_name = 'public' and grantee in ('anon','authenticated','service_role')
order by grantee, privilege_type;
-- The migration adds/revokes no grants. Do not blanket-revoke privileges to
-- compensate for permissive RLS; inspect table grants and policies together.

-- 6) Relevant function execution privileges and definer/search_path metadata.
select p.oid::regprocedure as function_signature, p.prosecdef as security_definer,
       p.proconfig as function_settings,
       has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
       has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute,
       has_function_privilege('service_role',p.oid,'EXECUTE') as service_role_execute
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('maidaan_can_view_hub_court','is_chat_member','is_match_member','accept_join_request',
    'update_match_recruitment','manage_superuser','moderate_account',
    'review_hub_verification','start_venue_booking','cancel_venue_booking')
order by 1;
-- Expected before migration: maidaan_can_view_hub_court(uuid) and
-- maidaan_is_active_team_captain(uuid) are absent. If either exists, inspect
-- definition, owner, and ACL before applying CREATE OR REPLACE.

-- 7) Relevant triggers and trigger functions.
select t.tgrelid::regclass as table_name, t.tgname as trigger_name,
       p.oid::regprocedure as trigger_function, p.prosecdef as security_definer,
       p.proconfig as function_settings
from pg_trigger t join pg_proc p on p.oid = t.tgfoid
join pg_namespace n on n.oid = p.pronamespace
where not t.tgisinternal and n.nspname = 'public'
  and t.tgrelid::regclass::text in ('hub_courts','team_members','teams','hub_owner_profiles','profiles')
order by 1,2;
-- Expected: no trigger changes in this migration.

-- 8) Counts only, to identify suitable rows in staging for post-checks.
select is_verified, count(*) as hub_count
from public.hub_owner_profiles group by is_verified order by is_verified;
select status, count(*) as roster_count
from public.team_members group by status order by status;
-- Do not paste private identifiers or profile data into audit notes.

-- 9) Storage state is not changed by this migration, but verify current bucket
-- privacy and object-policy state. Public buckets allow public downloads by
-- design; direct uploads still require a policy or trusted service_role.
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets order by id;
select c.relname as table_name, c.relrowsecurity as rls_enabled
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'storage' and c.relname = 'objects';
select policyname, permissive, roles, cmd, qual, with_check
from pg_policies where schemaname = 'storage' and tablename = 'objects'
order by policyname;
select bucket_id, count(*) as object_count
from storage.objects group by bucket_id order by bucket_id;
-- Expected known app buckets: hub-photos and profile-photos, public=true,
-- max size 5 MiB and MIME allowlist JPEG/PNG/WebP. No verification-document
-- bucket is referenced by current app code. Inspect any additional bucket.
