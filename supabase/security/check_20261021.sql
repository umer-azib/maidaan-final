-- Migration 20261021000001_database_security_reconciliation.sql checks.
-- READ ONLY. Run the PRE section before considering the migration and POST
-- section after it has been applied through the approved controlled workflow.

-- PRE: confirm prerequisites from earlier migrations exist.
select name, to_regclass('public.'||name) as relation
from (values ('chat_rooms'),('chat_room_members'),('chat_messages'),
             ('match_participants'),('join_requests'),('matches'),('teams'),
             ('team_members'),('user_roles')) v(name)
order by name;
select p.oid::regprocedure as required_function, p.prosecdef,
       p.proconfig, p.proacl
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in
 ('accept_join_request','reject_join_request','update_match_recruitment',
  'find_or_create_direct_chat','review_hub_verification','moderate_account',
  'manage_superuser','start_venue_booking','settle_venue_booking',
  'cancel_venue_booking','record_venue_refund','record_venue_balance',
  'is_chat_member','is_match_member')
order by 1;
select tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies where schemaname='public' and tablename in
 ('chat_rooms','chat_room_members','chat_messages','match_participants',
  'join_requests','teams','team_members')
order by tablename,policyname;
-- PRE expectations: all listed relations exist; is_chat_member(uuid) and
-- is_match_member(uuid) exist from 20261018; expected migration-era broad
-- participant/join-request policies may exist. Preserve output and compare.

-- POST: policies should have these names/predicates; inspect any additional
-- permissive policy because permissive policies OR together.
select tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies where schemaname='public' and tablename in
 ('chat_rooms','chat_room_members','chat_messages','match_participants',
  'join_requests','teams','team_members')
order by tablename,policyname;
select p.oid::regprocedure as function_signature,
       pg_get_userbyid(p.proowner) as owner, p.prosecdef, p.proconfig,
       has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
       has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute,
       has_function_privilege('service_role',p.oid,'EXECUTE') as service_role_execute
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in
 ('accept_join_request','reject_join_request','update_match_recruitment',
  'find_or_create_direct_chat','review_hub_verification','moderate_account',
  'manage_superuser','start_venue_booking','settle_venue_booking',
  'cancel_venue_booking','record_venue_refund','record_venue_balance',
  'is_chat_member','is_match_member')
order by 1;
select c.relname, c.relrowsecurity, c.relforcerowsecurity
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in
 ('chat_rooms','chat_room_members','chat_messages','match_participants',
  'join_requests','teams','team_members') order by c.relname;
-- POST expectations: member-read policies call auth.uid-bound helpers;
-- join-request SELECT is requester or match-captain scoped; broad team/team
-- mutation policies named in the migration are absent. Listed SECURITY DEFINER
-- routines have search_path public,pg_temp and service_role execution; only
-- is_chat_member/is_match_member additionally remain executable by authenticated.
