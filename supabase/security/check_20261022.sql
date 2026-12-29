-- Migration 20261022000001_atomic_match_capacity.sql checks.
-- READ ONLY. Review current rows/functions before applying; run POST only after
-- the migration has been applied through the approved controlled workflow.

-- PRE: schema prerequisites, types and routines.
select name, to_regclass('public.'||name) as relation
from (values ('matches'),('match_participants'),('join_requests'),('user_roles')) v(name)
order by name;
select table_name,column_name,data_type,is_nullable,column_default
from information_schema.columns
where table_schema='public' and table_name in ('matches','match_participants')
  and column_name in ('id','match_id','player_id','total_capacity','open_slots','status','captain_id')
order by table_name,ordinal_position;
select p.oid::regprocedure as function_signature, p.prosecdef,p.proconfig,p.proacl
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in
 ('guard_match_capacity','guard_match_participant_capacity','update_match_recruitment','accept_join_request')
order by 1;
select t.tgrelid::regclass as table_name,t.tgname,p.oid::regprocedure as trigger_function,
       t.tgenabled,pg_get_triggerdef(t.oid,true) as trigger_definition
from pg_trigger t join pg_proc p on p.oid=t.tgfoid
where not t.tgisinternal and t.tgname in ('protect_match_capacity','protect_match_participant_capacity')
order by 1,2;
-- PRE data preflight. Both relations are migration prerequisites, so run these
-- only after the relation check above shows both present. Expected counts: zero.
select count(*) as capacity_anomalies
from public.matches m left join lateral
  (select count(*)::integer n from public.match_participants p where p.match_id=m.id) x on true
where m.total_capacity is null or m.total_capacity<0 or m.open_slots is null
   or m.open_slots<0 or m.open_slots>m.total_capacity or x.n+m.open_slots>m.total_capacity;
select count(*) as duplicate_confirmed_player_pairs from
  (select match_id,player_id from public.match_participants group by match_id,player_id having count(*)>1) d;

-- POST: expected triggers and function definitions/permissions.
select t.tgrelid::regclass as table_name,t.tgname,p.oid::regprocedure as trigger_function,
       t.tgenabled,pg_get_triggerdef(t.oid,true) as trigger_definition
from pg_trigger t join pg_proc p on p.oid=t.tgfoid
where not t.tgisinternal and t.tgname in ('protect_match_capacity','protect_match_participant_capacity')
order by 1,2;
select p.oid::regprocedure as function_signature,pg_get_userbyid(p.proowner) as owner,
       p.prosecdef,p.proconfig,pg_get_functiondef(p.oid) as definition,
       has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
       has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute,
       has_function_privilege('service_role',p.oid,'EXECUTE') as service_role_execute
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in
 ('guard_match_capacity','guard_match_participant_capacity','update_match_recruitment','accept_join_request')
order by 1;
-- POST data audit: same preflight queries must still return zero counts.
select count(*) as capacity_anomalies
from public.matches m left join lateral
  (select count(*)::integer n from public.match_participants p where p.match_id=m.id) x on true
where m.total_capacity is null or m.total_capacity<0 or m.open_slots is null
   or m.open_slots<0 or m.open_slots>m.total_capacity or x.n+m.open_slots>m.total_capacity;
select count(*) as duplicate_confirmed_player_pairs from
  (select match_id,player_id from public.match_participants group by match_id,player_id having count(*)>1) d;
-- POST expectations: both enabled triggers exist; guard and RPC definitions
-- match reviewed migration; update_match_recruitment and accept_join_request
-- have pinned search_path, are not executable by anon/authenticated/PUBLIC, and
-- are executable by service_role. Do not apply if signatures differ.
