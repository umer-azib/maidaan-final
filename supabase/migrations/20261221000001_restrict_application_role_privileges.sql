-- Restrict direct database access for application-facing roles.
-- Backend requests use service_role; this migration preserves all service_role ACLs.
-- No RLS policies, table data, function definitions, Storage settings, or Auth
-- settings are changed here.

begin;

do $migration$
declare
  missing_tables text[];
  application_tables constant text[] := array[
    'profiles',
    'player_profiles',
    'captain_profiles',
    'hub_owner_profiles',
    'matches',
    'join_requests',
    'match_participants',
    'hub_courts',
    'chat_rooms',
    'chat_room_members',
    'chat_messages',
    'notifications',
    'hub_verification_requests',
    'reports',
    'user_roles',
    'teams',
    'team_members',
    'hub_slots',
    'account_moderation_log',
    'venue_bookings',
    'booking_payment_events',
    'booking_audit_log',
    'assistant_conversations',
    'assistant_messages'
  ];
  table_name text;
begin
  select array_agg(t.name order by t.name)
    into missing_tables
  from unnest(application_tables) as t(name)
  where to_regclass(format('public.%I', t.name)) is null;

  if missing_tables is not null then
    raise exception 'Required Maidaan application tables are missing from public schema: %', missing_tables;
  end if;

  foreach table_name in array application_tables loop
    execute format(
      'revoke all privileges on table public.%I from anon, authenticated',
      table_name
    );
  end loop;
end
$migration$;

-- Revoke direct access to all current sequences in public, including sequences
-- not attached to the 24 application tables.
do $sequences$
declare
  sequence_record record;
begin
  for sequence_record in
    select n.nspname as schema_name, c.relname as sequence_name
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'S'
  loop
    execute format(
      'revoke all privileges on sequence %I.%I from anon, authenticated',
      sequence_record.schema_name,
      sequence_record.sequence_name
    );
  end loop;
end
$sequences$;

-- PostgreSQL schema-specific defaults are additive: a schema-level REVOKE
-- cannot cancel a privilege inherited from the creator's global defaults.
-- Remove the built-in global PUBLIC function EXECUTE default and any explicit
-- global role defaults first, then clear public-specific function defaults.
-- Only postgres defaults are changed; supabase_admin defaults are untouched.
alter default privileges for role postgres
  revoke execute on functions from public, anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all privileges on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all privileges on sequences from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke execute on functions from public, anon, authenticated;

commit;

-- ---------------------------------------------------------------------------
-- Read-only verification queries (run after migration)
-- ---------------------------------------------------------------------------

-- 1. Object presence is checked separately from ACL checks. Expected: zero
--    rows. A missing table is not treated as a privilege success/failure.
with audited_tables(table_name) as (
  values
    ('profiles'), ('player_profiles'), ('captain_profiles'), ('hub_owner_profiles'),
    ('matches'), ('join_requests'), ('match_participants'), ('hub_courts'),
    ('chat_rooms'), ('chat_room_members'), ('chat_messages'), ('notifications'),
    ('hub_verification_requests'), ('reports'), ('user_roles'), ('teams'),
    ('team_members'), ('hub_slots'), ('account_moderation_log'), ('venue_bookings'),
    ('booking_payment_events'), ('booking_audit_log'), ('assistant_conversations'),
    ('assistant_messages')
)
select t.table_name
from audited_tables t
where to_regclass(format('public.%I', t.table_name)) is null
order by t.table_name;

-- 2. Effective table privileges (including inherited and PUBLIC privileges).
--    Expected: zero rows. Missing objects are handled by check 1.
with audited_tables(table_name) as (
  values
    ('profiles'), ('player_profiles'), ('captain_profiles'), ('hub_owner_profiles'),
    ('matches'), ('join_requests'), ('match_participants'), ('hub_courts'),
    ('chat_rooms'), ('chat_room_members'), ('chat_messages'), ('notifications'),
    ('hub_verification_requests'), ('reports'), ('user_roles'), ('teams'),
    ('team_members'), ('hub_slots'), ('account_moderation_log'), ('venue_bookings'),
    ('booking_payment_events'), ('booking_audit_log'), ('assistant_conversations'),
    ('assistant_messages')
)
select r.rolname, t.table_name, p.privilege_type
from audited_tables t
join pg_class c on c.oid = to_regclass(format('public.%I', t.table_name))
join pg_roles r on r.rolname in ('anon', 'authenticated')
cross join lateral (
  values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'),
         ('REFERENCES'), ('TRIGGER')
) as p(privilege_type)
where has_table_privilege(r.oid, c.oid, p.privilege_type)
order by r.rolname, t.table_name, p.privilege_type;

-- 3. Direct explicit ACL entries for anon/authenticated on audited tables.
--    This is distinct from effective privileges above. Expected: zero rows.
with audited_tables(table_name) as (
  values
    ('profiles'), ('player_profiles'), ('captain_profiles'), ('hub_owner_profiles'),
    ('matches'), ('join_requests'), ('match_participants'), ('hub_courts'),
    ('chat_rooms'), ('chat_room_members'), ('chat_messages'), ('notifications'),
    ('hub_verification_requests'), ('reports'), ('user_roles'), ('teams'),
    ('team_members'), ('hub_slots'), ('account_moderation_log'), ('venue_bookings'),
    ('booking_payment_events'), ('booking_audit_log'), ('assistant_conversations'),
    ('assistant_messages')
)
select c.relname as table_name,
       case when a.grantee = 0 then 'PUBLIC' else grantee.rolname end as grantee,
       a.privilege_type,
       grantor.rolname as grantor
from audited_tables t
join pg_class c on c.oid = to_regclass(format('public.%I', t.table_name))
cross join lateral aclexplode(c.relacl) a
left join pg_roles grantee on grantee.oid = a.grantee
left join pg_roles grantor on grantor.oid = a.grantor
where a.grantee <> 0 and grantee.rolname in ('anon', 'authenticated')
order by table_name, grantee, a.privilege_type;

-- 3a. PUBLIC table ACL entries are shown separately because PUBLIC grants are
--     inherited by anon/authenticated and appear in effective check 2. This
--     migration intentionally does not revoke PUBLIC table ACLs.
select c.relname as table_name, a.privilege_type, grantor.rolname as grantor
from pg_class c
join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
cross join lateral aclexplode(c.relacl) a
left join pg_roles grantor on grantor.oid = a.grantor
where c.relkind in ('r', 'p', 'v', 'm', 'f')
  and a.grantee = 0
order by c.relname, a.privilege_type;

-- 4. Effective sequence privileges. Expected: zero rows.
select r.rolname, n.nspname, c.relname as sequence_name, p.privilege_type
from pg_class c
join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
join pg_roles r on r.rolname in ('anon', 'authenticated')
cross join lateral (values ('USAGE'), ('SELECT'), ('UPDATE')) as p(privilege_type)
where c.relkind = 'S'
  and has_sequence_privilege(r.oid, c.oid, p.privilege_type)
order by r.rolname, c.relname, p.privilege_type;

-- 5. Direct explicit sequence ACL entries for anon/authenticated.
--    Expected: zero rows.
select n.nspname, c.relname as sequence_name,
       case when a.grantee = 0 then 'PUBLIC' else grantee.rolname end as grantee,
       a.privilege_type,
       grantor.rolname as grantor
from pg_class c
join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
cross join lateral aclexplode(c.relacl) a
left join pg_roles grantee on grantee.oid = a.grantee
left join pg_roles grantor on grantor.oid = a.grantor
where c.relkind = 'S'
  and a.grantee <> 0 and grantee.rolname in ('anon', 'authenticated')
order by c.relname, grantee, a.privilege_type;

-- 5a. PUBLIC sequence ACL entries are reported separately; any such grant is
--     reflected in effective sequence check 4. This migration does not revoke
--     PUBLIC sequence ACLs.
select n.nspname, c.relname as sequence_name,
       a.privilege_type, grantor.rolname as grantor
from pg_class c
join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
cross join lateral aclexplode(c.relacl) a
left join pg_roles grantor on grantor.oid = a.grantor
where c.relkind = 'S' and a.grantee = 0
order by c.relname, a.privilege_type;

-- 6. Verify only direct table operations observed in the backend repository.
--    Tables touched only inside SECURITY DEFINER booking RPCs (for example
--    booking_payment_events and booking_audit_log) are intentionally omitted:
--    service_role calls the functions and does not query those tables directly.
--    Expected: zero rows. This is a check, not a grant.
with required(table_name, privilege_type) as (
  values
    ('profiles', 'SELECT'), ('profiles', 'INSERT'), ('profiles', 'UPDATE'),
    ('user_roles', 'SELECT'), ('user_roles', 'INSERT'), ('user_roles', 'UPDATE'),
    ('player_profiles', 'SELECT'), ('player_profiles', 'INSERT'), ('player_profiles', 'UPDATE'),
    ('captain_profiles', 'SELECT'), ('captain_profiles', 'INSERT'), ('captain_profiles', 'UPDATE'),
    ('hub_owner_profiles', 'SELECT'), ('hub_owner_profiles', 'INSERT'), ('hub_owner_profiles', 'UPDATE'),
    ('matches', 'SELECT'), ('matches', 'INSERT'), ('matches', 'UPDATE'),
    ('join_requests', 'SELECT'), ('join_requests', 'INSERT'),
    ('match_participants', 'SELECT'),
    ('notifications', 'SELECT'), ('notifications', 'INSERT'), ('notifications', 'UPDATE'),
    ('chat_rooms', 'SELECT'), ('chat_rooms', 'INSERT'), ('chat_rooms', 'UPDATE'),
    ('chat_room_members', 'SELECT'), ('chat_room_members', 'INSERT'),
    ('chat_messages', 'SELECT'), ('chat_messages', 'INSERT'),
    ('hub_courts', 'SELECT'), ('hub_courts', 'INSERT'), ('hub_courts', 'UPDATE'), ('hub_courts', 'DELETE'),
    ('hub_slots', 'SELECT'), ('hub_slots', 'INSERT'), ('hub_slots', 'UPDATE'), ('hub_slots', 'DELETE'),
    ('hub_verification_requests', 'SELECT'), ('hub_verification_requests', 'INSERT'),
    ('reports', 'SELECT'), ('reports', 'INSERT'), ('reports', 'UPDATE'),
    ('teams', 'SELECT'), ('teams', 'INSERT'), ('teams', 'UPDATE'), ('teams', 'DELETE'),
    ('team_members', 'SELECT'), ('team_members', 'INSERT'), ('team_members', 'UPDATE'), ('team_members', 'DELETE'),
    ('venue_bookings', 'SELECT'), ('venue_bookings', 'UPDATE'),
    ('account_moderation_log', 'SELECT'),
    ('assistant_conversations', 'SELECT'), ('assistant_conversations', 'INSERT'), ('assistant_conversations', 'UPDATE'), ('assistant_conversations', 'DELETE'),
    ('assistant_messages', 'SELECT'), ('assistant_messages', 'INSERT'), ('assistant_messages', 'UPDATE')
)
select q.table_name, q.privilege_type
from required q
join pg_class c on c.oid = to_regclass(format('public.%I', q.table_name))
where not has_table_privilege('service_role', c.oid, q.privilege_type)
order by q.table_name, q.privilege_type;

-- 7. assistant_messages uses an identity sequence and the repository inserts
--    rows into it. Confirm the sequence exists and service_role retains the
--    sequence privileges already granted by its owning migration.
select 'public.assistant_messages_id_seq' as missing_sequence
where to_regclass('public.assistant_messages_id_seq') is null;

select p.privilege_type
from (values ('USAGE'), ('SELECT')) as p(privilege_type)
where to_regclass('public.assistant_messages_id_seq') is not null
  and not has_sequence_privilege(
    'service_role', to_regclass('public.assistant_messages_id_seq'), p.privilege_type
  );

-- 8. Confirm required backend RPCs exist. Expected: zero rows.
with required_functions(signature) as (
  values
    ('public.reject_join_request(uuid,uuid)'),
    ('public.accept_join_request(uuid,uuid)'),
    ('public.find_or_create_direct_chat(uuid,uuid)'),
    ('public.review_hub_verification(uuid,uuid,text,text)'),
    ('public.update_match_recruitment(uuid,uuid,integer)'),
    ('public.start_venue_booking(uuid,uuid,text,text,timestamp with time zone)'),
    ('public.settle_venue_booking(uuid,text,text,text,bigint,text,text)'),
    ('public.cancel_venue_booking(uuid,uuid,text)'),
    ('public.record_venue_refund(uuid,uuid,text)'),
    ('public.record_venue_balance(uuid,uuid)'),
    ('public.moderate_account(uuid,uuid,text,text)'),
    ('public.manage_superuser(uuid,uuid,boolean)')
)
select f.signature
from required_functions f
where to_regprocedure(f.signature) is null
order by f.signature;

-- 9. Confirm service_role has effective EXECUTE on each required RPC.
--    Expected: zero rows. This is separate from function existence above.
with required_functions(signature) as (
  values
    ('public.reject_join_request(uuid,uuid)'),
    ('public.accept_join_request(uuid,uuid)'),
    ('public.find_or_create_direct_chat(uuid,uuid)'),
    ('public.review_hub_verification(uuid,uuid,text,text)'),
    ('public.update_match_recruitment(uuid,uuid,integer)'),
    ('public.start_venue_booking(uuid,uuid,text,text,timestamp with time zone)'),
    ('public.settle_venue_booking(uuid,text,text,text,bigint,text,text)'),
    ('public.cancel_venue_booking(uuid,uuid,text)'),
    ('public.record_venue_refund(uuid,uuid,text)'),
    ('public.record_venue_balance(uuid,uuid)'),
    ('public.moderate_account(uuid,uuid,text,text)'),
    ('public.manage_superuser(uuid,uuid,boolean)')
)
select f.signature
from required_functions f
join pg_proc p on p.oid = to_regprocedure(f.signature)
where not has_function_privilege('service_role', p.oid, 'EXECUTE')
order by f.signature;

-- 10. Explicit global or public-schema defaults must not give unwanted
--    privileges. Global function ACL is included because schema defaults are
--    additive and cannot revoke the built-in/global PUBLIC EXECUTE default.
--    Expected: zero rows.
select d.defaclobjtype as object_type,
       r.rolname as default_creator,
       n.nspname as schema_name,
       x.grantee_name,
       x.privilege_type
from pg_default_acl d
join pg_roles r on r.oid = d.defaclrole and r.rolname = 'postgres'
left join pg_namespace n on n.oid = d.defaclnamespace
cross join lateral aclexplode(d.defaclacl) a
join lateral (
  select case when a.grantee = 0 then 'PUBLIC'
              else (select rolname from pg_roles where oid = a.grantee) end as grantee_name,
         a.privilege_type
) x on true
where (d.defaclobjtype = 'r' and n.nspname = 'public'
       and x.grantee_name in ('anon', 'authenticated'))
   or (d.defaclobjtype = 'S' and n.nspname = 'public'
       and x.grantee_name in ('anon', 'authenticated'))
   or (d.defaclobjtype = 'f' and x.privilege_type = 'EXECUTE'
       and (d.defaclnamespace = 0 or n.nspname = 'public')
       and x.grantee_name in ('PUBLIC', 'anon', 'authenticated'))
order by object_type, grantee_name, privilege_type;

-- 11. Confirm the postgres global function default ACL override exists, which
--    is required to suppress PostgreSQL's built-in default PUBLIC EXECUTE.
--    Expected: one row, global_function_defaults_restricted = true.
select exists (
  select 1
  from pg_default_acl d
  join pg_roles r on r.oid = d.defaclrole and r.rolname = 'postgres'
  where d.defaclnamespace = 0 and d.defaclobjtype = 'f'
) as global_function_defaults_restricted;
