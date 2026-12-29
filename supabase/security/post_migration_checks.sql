-- Maidaan security migration POST-CHECKS.
-- Run AFTER 20261023000001_restrict_public_roster_and_courts.sql.
-- Catalog checks are read-only. Access simulations below are read-only
-- transactions; run only in staging with existing test accounts/rows.
-- Replace every <...UUID> marker before running its block.

-- 1) Confirm migration ledger presence, then (if available) its version entry.
select to_regclass('supabase_migrations.schema_migrations') as migration_ledger;
-- When present, run and expect one row:
-- select version, name from supabase_migrations.schema_migrations
-- where version = '20261023000001';

-- 2) RLS remains enabled.
select c.relname as table_name, c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in (
  'hub_courts','team_members','teams','hub_owner_profiles','profiles','user_roles'
)
order by c.relname;
-- Expected: rls_enabled = true on each returned table.

-- 3) Review all policies. On hub_courts and team_members, no other permissive
-- SELECT policy may broaden access; permissive policies combine with OR.
select tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('hub_courts','team_members','teams','hub_owner_profiles','profiles','user_roles')
order by tablename, policyname;
-- Expected affected policies:
--   hub_courts: "Active accounts can view public courts and own courts"
--   team_members: "Captains and users can view active team members"
-- Former broad policy names must be absent. Investigate any other SELECT policy.

-- 4) Table grants remain as before; this migration changes no privileges.
select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in ('hub_courts','team_members','teams','hub_owner_profiles','profiles','user_roles')
  and grantee in ('anon','authenticated','service_role')
order by table_name, grantee, privilege_type;

-- 5) Function ACLs remain as before; this migration changes no functions.
select p.oid::regprocedure as function_signature, p.prosecdef as security_definer,
       p.proconfig as function_settings, p.proacl as function_acl,
       pg_get_userbyid(p.proowner) as function_owner,
       owner_role.rolbypassrls as owner_bypasses_rls,
       has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
       has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute,
       has_function_privilege('service_role',p.oid,'EXECUTE') as service_role_execute
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
join pg_roles owner_role on owner_role.oid = p.proowner
where n.nspname = 'public'
  and p.proname in ('maidaan_can_view_hub_court','is_chat_member','is_match_member','accept_join_request',
    'update_match_recruitment','manage_superuser','moderate_account',
    'review_hub_verification','start_venue_booking','cancel_venue_booking')
order by 1;
-- Expected both migration helpers: SECURITY DEFINER=true, function_settings
-- contains search_path=public, pg_temp, authenticated_execute=true,
-- anon_execute=false. Their owners must bypass RLS or own queried tables;
-- service_role execution is not required because API service_role bypasses RLS.

-- 6) Actor access expectations. In SQL Editor, SET LOCAL ROLE may be denied;
-- if so, use an authenticated staging PostgREST request with that user instead.
-- The test UUIDs must refer to existing rows. Transactions below roll back.

-- 6a) Active PLAYER/ordinary viewer: verified court visible, another owner's
-- unverified court hidden, inactive roster entries hidden.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','<ACTIVE_PLAYER_UUID>',true);
select count(*) as verified_court_visible
from public.hub_courts where id = '<VERIFIED_COURT_UUID>'::uuid;
-- Expected: 1.
select count(*) as unverified_other_court_visible
from public.hub_courts where id = '<UNVERIFIED_OTHER_COURT_UUID>'::uuid;
-- Expected: 0.
select count(*) as inactive_roster_rows_visible
from public.team_members
where team_id = '<KNOWN_TEAM_UUID>'::uuid and status <> 'ACTIVE';
-- Expected: 0.
rollback;

-- 6b) Active HUB_OWNER: own unverified court remains readable for owner
-- management; other owners' unverified courts remain hidden.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','<ACTIVE_HUB_OWNER_UUID>',true);
select count(*) as own_unverified_court_visible
from public.hub_courts where id = '<OWN_UNVERIFIED_COURT_UUID>'::uuid;
-- Expected: 1.
select count(*) as another_owners_unverified_court_visible
from public.hub_courts where id = '<UNVERIFIED_OTHER_COURT_UUID>'::uuid;
-- Expected: 0.
rollback;

-- 6c) Active TEAM_CAPTAIN: own team roster retains all existing states.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','<ACTIVE_CAPTAIN_UUID>',true);
select status, count(*) as visible_rows
from public.team_members
where team_id = '<OWN_TEAM_UUID>'::uuid
group by status order by status;
-- Expected: any existing ACTIVE/INVITED/LEFT/REMOVED rows for this captain's
-- own team are still visible; the team page uses this endpoint.
rollback;

-- 6d) Suspended user: no court or roster rows visible.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','<SUSPENDED_USER_UUID>',true);
select count(*) as suspended_user_courts_visible from public.hub_courts;
select count(*) as suspended_user_roster_rows_visible from public.team_members;
-- Expected: both counts = 0.
rollback;

-- 6e) Anon has no authenticated-policy access. If anon lacks table SELECT,
-- permission denied is the expected result; if a SELECT grant exists, RLS should
-- return zero rows because these policies target authenticated only.
-- (Run as a separate manual check with SET LOCAL ROLE anon in staging.)

-- 7) Storage must be unchanged by this RLS migration. Compare to pre-check:
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets order by id;
select policyname, permissive, roles, cmd, qual, with_check
from pg_policies where schemaname = 'storage' and tablename = 'objects'
order by policyname;
select bucket_id, count(*) as object_count
from storage.objects group by bucket_id order by bucket_id;
-- Expected: no difference caused by this migration. Public photo downloads are
-- intentional; uploads are currently API/service_role mediated. No current
-- application route stores verification documents.

-- Application-path note: mobile Team and hub-owner pages use the Express API,
-- whose repositories use service_role and bypass RLS. The API still checks team
-- ownership and hub-owner role. As of Phase 3, public venue list/detail and agent
-- search paths enforce verified + ACTIVE server-side; verify this separately in
-- HTTP tests because RLS checks alone do not cover service_role API behavior.
