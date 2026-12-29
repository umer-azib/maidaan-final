-- Migration 20261023000001_restrict_public_roster_and_courts.sql checks.
-- READ ONLY. Run PRE before review/application and POST after controlled staging
-- application. Do not use production for behavior simulation.

-- PRE: exact schema columns and RLS state.
select table_name,column_name,data_type,is_nullable
from information_schema.columns
where table_schema='public' and (table_name,column_name) in
 (('profiles','id'),('profiles','account_status'),('hub_owner_profiles','user_id'),
  ('hub_owner_profiles','is_verified'),('hub_courts','hub_owner_id'),
  ('team_members','team_id'),('team_members','status'),('teams','id'),('teams','captain_id'),
  ('user_roles','user_id'),('user_roles','role'),('user_roles','status'))
order by table_name,column_name;
select c.relname,c.relrowsecurity,c.relforcerowsecurity
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in
 ('profiles','hub_owner_profiles','hub_courts','team_members','teams','user_roles')
order by c.relname;
select tablename,policyname,permissive,roles,cmd,qual,with_check
from pg_policies where schemaname='public' and tablename in ('hub_courts','team_members')
order by tablename,policyname;
select p.oid::regprocedure as helper,pg_get_userbyid(p.proowner) as owner,
       p.prosecdef,p.proconfig,p.proacl
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in
 ('maidaan_can_view_hub_court','maidaan_is_active_team_captain') order by 1;
-- PRE expectation: required columns exist; RLS enabled; known broad legacy
-- policies are identified; new helper functions are absent or separately
-- investigated (never overwrite an unexplained live helper).

-- POST: all policies, with permissive/restrictive mode. No unexplained extra
-- permissive SELECT policy may broaden hub_courts or team_members access.
select tablename,policyname,permissive,roles,cmd,qual,with_check
from pg_policies where schemaname='public' and tablename in ('hub_courts','team_members')
order by tablename,policyname;
select p.oid::regprocedure as helper,pg_get_userbyid(p.proowner) as owner,
       owner_role.rolbypassrls,p.prosecdef,p.proconfig,p.proacl,
       has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
       has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute,
       has_function_privilege('service_role',p.oid,'EXECUTE') as service_role_execute
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
join pg_roles owner_role on owner_role.oid=p.proowner
where n.nspname='public' and p.proname in
 ('maidaan_can_view_hub_court','maidaan_is_active_team_captain') order by 1;
select c.relname,c.relrowsecurity,c.relforcerowsecurity
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in
 ('profiles','hub_owner_profiles','hub_courts','team_members','teams','user_roles')
order by c.relname;
-- POST expectations: court policy calls maidaan_can_view_hub_court(hub_owner_id);
-- roster policy permits ACTIVE rows to active users and all own-team statuses
-- only to active captains; both helpers are SECURITY DEFINER with search_path
-- public,pg_temp and authenticated execution but no anon execution. Confirm
-- helper owner can safely read its source tables and no other permissive policy
-- exists. Test owner/outsider/captain/suspended behavior using staging API/JWT,
-- not by impersonating JWT claims in production SQL Editor.
