-- Read-only verification for the manual deployment of
-- 20261224000001_atomic_join_request_submission.sql.
-- Run this after the migration in Supabase SQL Editor.
-- Every statement below is SELECT-only.

-- Query 1 — function existence and exact identity signature.
-- Expected: one row; function_exists = true; signature matches
-- public.create_join_request(uuid, uuid, text).
with target as (
  select to_regprocedure('public.create_join_request(uuid, uuid, text)') as function_oid
)
select
  p.oid is not null as function_exists,
  case when p.oid is null then null else
    format(
      '%I.%I(%s)',
      n.nspname,
      p.proname,
      coalesce((
        select string_agg(format_type(args.arg_type, null), ', ' order by args.ordinality)
        from unnest(p.proargtypes::oid[]) with ordinality as args(arg_type, ordinality)
      ), '')
    )
  end as signature
from target t
left join pg_proc p on p.oid = t.function_oid
left join pg_namespace n on n.oid = p.pronamespace;

-- Query 2 — SECURITY DEFINER and pinned search_path.
-- Expected: one row; function_exists = true, security_definer = true,
-- has_expected_search_path = true, and function_config contains
-- search_path=public, pg_temp.
with target as (
  select to_regprocedure('public.create_join_request(uuid, uuid, text)') as function_oid
)
select
  p.oid is not null as function_exists,
  coalesce(p.prosecdef, false) as security_definer,
  p.proconfig as function_config,
  coalesce('search_path=public, pg_temp' = any(p.proconfig), false)
    as has_expected_search_path
from target t
left join pg_proc p on p.oid = t.function_oid;

-- Query 3 — effective and direct EXECUTE privileges.
-- Expected: four rows. PUBLIC, anon, and authenticated must each show
-- effective_execute = false and explicit_acl_execute = false.
-- service_role must show both values true. Every named role must exist.
with target as (
  select to_regprocedure('public.create_join_request(uuid, uuid, text)') as function_oid
), role_targets(role_name, is_public, role_oid) as (
  values
    ('PUBLIC'::text, true, null::oid),
    ('anon'::text, false, to_regrole('anon')::oid),
    ('authenticated'::text, false, to_regrole('authenticated')::oid),
    ('service_role'::text, false, to_regrole('service_role')::oid)
)
select
  r.role_name,
  (r.is_public or r.role_oid is not null) as role_exists,
  t.function_oid is not null as function_exists,
  case
    when t.function_oid is null then false
    when r.is_public then exists (
      select 1
      from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
      where acl.grantee = 0 and acl.privilege_type = 'EXECUTE'
    )
    when r.role_oid is null then false
    else coalesce(has_function_privilege(r.role_oid, p.oid, 'EXECUTE'), false)
  end as effective_execute,
  case
    when t.function_oid is null or p.proacl is null then false
    when r.is_public then exists (
      select 1
      from aclexplode(p.proacl) acl
      where acl.grantee = 0 and acl.privilege_type = 'EXECUTE'
    )
    when r.role_oid is null then false
    else exists (
      select 1
      from aclexplode(p.proacl) acl
      where acl.grantee = r.role_oid and acl.privilege_type = 'EXECUTE'
    )
  end as explicit_acl_execute
from role_targets r
cross join target t
left join pg_proc p on p.oid = t.function_oid
order by case r.role_name
  when 'PUBLIC' then 1
  when 'anon' then 2
  when 'authenticated' then 3
  else 4
end;
