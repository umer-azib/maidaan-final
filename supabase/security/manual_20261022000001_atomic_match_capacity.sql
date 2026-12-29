-- Guarded manual application of 20261022000001_atomic_match_capacity.sql.
-- The migration logic below is copied from the repository migration. The
-- preflight locks the capacity tables and checks schema/data prerequisites.
-- It compares the two replaced RPCs against exact approved prosrc bytes and
-- independently checks their owner, SECURITY DEFINER, search_path, and ACLs.
-- Review the separate read-only verification output before running this file.

BEGIN;

-- Prevent capacity writes between the existing-data check and trigger install.
LOCK TABLE public.matches, public.match_participants IN SHARE ROW EXCLUSIVE MODE;

DO $maidaan_capacity_preflight$
DECLARE
  missing_columns text;
  invalid_match_count bigint;
  expected record;
  function_oid oid;
  function_security_definer boolean;
  function_configuration text[];
  function_body text;
  function_owner oid;
  function_acl aclitem[];
  approved_body record;
BEGIN
  IF to_regclass('public.matches') IS NULL
    OR to_regclass('public.match_participants') IS NULL
    OR to_regclass('public.join_requests') IS NULL
    OR to_regclass('public.notifications') IS NULL
    OR to_regclass('public.user_roles') IS NULL THEN
    RAISE EXCEPTION 'Required Maidaan matchmaking tables are missing; no migration objects were changed.';
  END IF;

  SELECT string_agg(required.table_name || '.' || required.column_name, ', ' ORDER BY required.table_name, required.column_name)
  INTO missing_columns
  FROM (VALUES
    ('matches'::text, 'id'::text), ('matches', 'captain_id'), ('matches', 'status'),
    ('matches', 'total_capacity'), ('matches', 'open_slots'), ('matches', 'updated_at'),
    ('match_participants', 'id'), ('match_participants', 'match_id'), ('match_participants', 'player_id'), ('match_participants', 'joined_at'),
    ('join_requests', 'id'), ('join_requests', 'match_id'), ('join_requests', 'player_id'), ('join_requests', 'status'), ('join_requests', 'updated_at'),
    ('notifications', 'user_id'), ('notifications', 'type'), ('notifications', 'title'), ('notifications', 'message'), ('notifications', 'match_id'), ('notifications', 'join_request_id'),
    ('user_roles', 'user_id'), ('user_roles', 'role'), ('user_roles', 'status')
  ) AS required(table_name, column_name)
  WHERE NOT EXISTS (
    SELECT 1 FROM information_schema.columns c
    WHERE c.table_schema = 'public'
      AND c.table_name = required.table_name
      AND c.column_name = required.column_name
  );
  IF missing_columns IS NOT NULL THEN
    RAISE EXCEPTION 'Required columns are missing: %; no migration objects were changed.', missing_columns;
  END IF;

  IF to_regrole('anon') IS NULL OR to_regrole('authenticated') IS NULL OR to_regrole('service_role') IS NULL THEN
    RAISE EXCEPTION 'Required Supabase API roles are missing; no migration objects were changed.';
  END IF;

  IF to_regprocedure('public.guard_match_capacity()') IS NOT NULL
    OR to_regprocedure('public.guard_match_participant_capacity()') IS NOT NULL THEN
    RAISE EXCEPTION 'A capacity guard function already exists; inspect its definition before applying this migration.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger
    WHERE NOT tgisinternal
      AND ((tgrelid = to_regclass('public.matches') AND tgname = 'protect_match_capacity')
        OR (tgrelid = to_regclass('public.match_participants') AND tgname = 'protect_match_participant_capacity'))
  ) THEN
    RAISE EXCEPTION 'A capacity trigger already exists; inspect its definition before applying this migration.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'guard_match_capacity', 'guard_match_participant_capacity',
        'update_match_recruitment', 'accept_join_request', 'reject_join_request'
      )
      AND NOT EXISTS (
        SELECT 1
        FROM (VALUES
          ('public.guard_match_capacity()'::text),
          ('public.guard_match_participant_capacity()'),
          ('public.update_match_recruitment(uuid,uuid,integer)'),
          ('public.accept_join_request(uuid,uuid)'),
          ('public.reject_join_request(uuid,uuid)')
        ) AS expected(signature)
        WHERE to_regprocedure(expected.signature) = p.oid
      )
  ) THEN
    RAISE EXCEPTION 'Unexpected overload exists for a function this migration changes; no migration objects were changed.';
  END IF;

  FOR expected IN
    SELECT * FROM (VALUES
      ('update_match_recruitment'::text, 'public.update_match_recruitment(uuid,uuid,integer)'::text),
      ('accept_join_request', 'public.accept_join_request(uuid,uuid)'),
      ('reject_join_request', 'public.reject_join_request(uuid,uuid)')
    ) AS routines(function_name, signature)
  LOOP
    function_oid := to_regprocedure(expected.signature);
    IF function_oid IS NULL THEN
      RAISE EXCEPTION 'Required existing function % is missing; no migration objects were changed.', expected.signature;
    END IF;

    SELECT p.prosecdef, p.proconfig
    INTO function_security_definer, function_configuration
    FROM pg_catalog.pg_proc p
    WHERE p.oid = function_oid;
    IF NOT function_security_definer OR NOT EXISTS (
      SELECT 1
      FROM unnest(COALESCE(function_configuration, ARRAY[]::text[])) AS config(setting)
      WHERE regexp_replace(lower(config.setting), '\s+', '', 'g') = 'search_path=public,pg_temp'
    ) THEN
      RAISE EXCEPTION 'Existing function % has unexpected security configuration; no migration objects were changed.', expected.signature;
    END IF;

  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint c
    WHERE conrelid = to_regclass('public.matches')
      AND conname = 'matches_total_capacity_check'
      AND contype = 'c'
      AND convalidated
      AND regexp_replace(lower(pg_get_constraintdef(c.oid, true)), '[[:space:]()]', '', 'g')
          = 'checktotal_capacity>=2andtotal_capacity<=30'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = to_regclass('public.join_requests')
      AND conname = 'uq_join_requests_match_player' AND contype = 'u' AND convalidated
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = to_regclass('public.match_participants')
      AND conname = 'uq_match_participants_match_player' AND contype = 'u' AND convalidated
  ) OR NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_index i
    WHERE i.indexrelid = to_regclass('public.idx_match_participants_match_id')
      AND i.indrelid = to_regclass('public.match_participants')
      AND i.indisvalid
      AND i.indisready
  ) THEN
    RAISE EXCEPTION 'Required pre-existing request/participant uniqueness or index prerequisite is missing.';
  END IF;

  SELECT count(*)
  INTO invalid_match_count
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
  IF invalid_match_count > 0 THEN
    RAISE EXCEPTION 'Existing match capacity data violates the migration invariants (% rows); no migration objects were changed.', invalid_match_count;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint c
    WHERE c.conrelid = to_regclass('public.matches')
      AND c.conname = 'matches_open_slots_check'
      AND c.contype = 'c'
      AND c.convalidated
      AND regexp_replace(lower(pg_get_constraintdef(c.oid, true)), '[[:space:]()]', '', 'g')
          = 'checkopen_slots>=0andopen_slots<=total_capacity'
  ) THEN
    RAISE EXCEPTION 'matches_open_slots_check is missing, unvalidated, or differs from CHECK (open_slots >= 0 AND open_slots <= total_capacity); no migration objects were changed.';
  END IF;

  -- Compare exact UTF-8 bytes of pg_proc.prosrc with the approved body values
  -- decoded from base64. No whitespace, line-ending, case, or SQL formatting
  -- normalization is applied. SHA-256 values fingerprint those exact bytes.
  FOR approved_body IN
    SELECT * FROM (VALUES
      ('public.accept_join_request(uuid,uuid)'::text, 'DQpkZWNsYXJlIHIgcHVibGljLmpvaW5fcmVxdWVzdHM7IG0gcHVibGljLm1hdGNoZXM7IG4gaW50ZWdlcjsgc2xvdHMgaW50ZWdlcjsgc3RhdGUgdGV4dDsgc3RhbXAgdGltZXN0YW1wdHo6PW5vdygpOw0KYmVnaW4NCiAgaWYgbm90IGV4aXN0cyhzZWxlY3QgMSBmcm9tIHB1YmxpYy51c2VyX3JvbGVzIHdoZXJlIHVzZXJfaWQ9cF9jYXB0YWluX2lkIGFuZCByb2xlPSdURUFNX0NBUFRBSU4nIGFuZCBzdGF0dXM9J0FDVElWRScpIHRoZW4NCiAgICByZXR1cm4ganNvbl9idWlsZF9vYmplY3QoJ3N1Y2Nlc3MnLGZhbHNlLCdjb2RlJywnRk9SQklEREVOJywnZXJyb3InLCdDYXB0YWluIGNhcGFiaWxpdHkgcmVxdWlyZWQuJyk7DQogIGVuZCBpZjsNCiAgc2VsZWN0ICogaW50byByIGZyb20gcHVibGljLmpvaW5fcmVxdWVzdHMgd2hlcmUgaWQ9cF9yZXF1ZXN0X2lkIGZvciB1cGRhdGU7DQogIGlmIG5vdCBmb3VuZCB0aGVuIHJldHVybiBqc29uX2J1aWxkX29iamVjdCgnc3VjY2VzcycsZmFsc2UsJ2NvZGUnLCdOT1RfRk9VTkQnLCdlcnJvcicsJ0pvaW4gcmVxdWVzdCBub3QgZm91bmQuJyk7IGVuZCBpZjsNCiAgc2VsZWN0ICogaW50byBtIGZyb20gcHVibGljLm1hdGNoZXMgd2hlcmUgaWQ9ci5tYXRjaF9pZCBmb3IgdXBkYXRlOw0KICBpZiBub3QgZm91bmQgdGhlbiByZXR1cm4ganNvbl9idWlsZF9vYmplY3QoJ3N1Y2Nlc3MnLGZhbHNlLCdjb2RlJywnTk9UX0ZPVU5EJywnZXJyb3InLCdNYXRjaCBub3QgZm91bmQuJyk7IGVuZCBpZjsNCiAgaWYgbS5jYXB0YWluX2lkPD5wX2NhcHRhaW5faWQgdGhlbiByZXR1cm4ganNvbl9idWlsZF9vYmplY3QoJ3N1Y2Nlc3MnLGZhbHNlLCdjb2RlJywnRk9SQklEREVOJywnZXJyb3InLCdPbmx5IHRoZSBtYXRjaCBjYXB0YWluIGNhbiBhY2NlcHQgcmVxdWVzdHMuJyk7IGVuZCBpZjsNCiAgaWYgci5zdGF0dXM8PidQRU5ESU5HJyB0aGVuIHJldHVybiBqc29uX2J1aWxkX29iamVjdCgnc3VjY2VzcycsZmFsc2UsJ2NvZGUnLCdJTlZBTElEX1NUQVRVUycsJ2Vycm9yJywnT25seSBwZW5kaW5nIHJlcXVlc3RzIGNhbiBiZSBhY2NlcHRlZC4nKTsgZW5kIGlmOw0KICBzZWxlY3QgY291bnQoKikgaW50byBuIGZyb20gcHVibGljLm1hdGNoX3BhcnRpY2lwYW50cyB3aGVyZSBtYXRjaF9pZD1tLmlkOw0KICBpZiBtLm9wZW5fc2xvdHM8PTAgb3Igbj49bS50b3RhbF9jYXBhY2l0eSB0aGVuIHJldHVybiBqc29uX2J1aWxkX29iamVjdCgnc3VjY2VzcycsZmFsc2UsJ2NvZGUnLCdNQVRDSF9GVUxMJywnZXJyb3InLCdNYXRjaCBpcyBmdWxsLicpOyBlbmQgaWY7DQogIGlmIGV4aXN0cyhzZWxlY3QgMSBmcm9tIHB1YmxpYy5tYXRjaF9wYXJ0aWNpcGFudHMgd2hlcmUgbWF0Y2hfaWQ9bS5pZCBhbmQgcGxheWVyX2lkPXIucGxheWVyX2lkKSB0aGVuIHJldHVybiBqc29uX2J1aWxkX29iamVjdCgnc3VjY2VzcycsZmFsc2UsJ2NvZGUnLCdBTFJFQURZX1BBUlRJQ0lQQU5UJywnZXJyb3InLCdBbHJlYWR5IHBhcnRpY2lwYXRpbmcuJyk7IGVuZCBpZjsNCiAgaW5zZXJ0IGludG8gcHVibGljLm1hdGNoX3BhcnRpY2lwYW50cyhtYXRjaF9pZCxwbGF5ZXJfaWQsam9pbmVkX2F0KSB2YWx1ZXMobS5pZCxyLnBsYXllcl9pZCxzdGFtcCk7DQogIHNsb3RzOj1sZWFzdChtLm9wZW5fc2xvdHMtMSxtLnRvdGFsX2NhcGFjaXR5LW4tMSk7IHN0YXRlOj1jYXNlIHdoZW4gc2xvdHM9MCB0aGVuICdGVUxMJyBlbHNlICdPUEVOJyBlbmQ7DQogIHVwZGF0ZSBwdWJsaWMubWF0Y2hlcyBzZXQgb3Blbl9zbG90cz1zbG90cyxzdGF0dXM9c3RhdGUsdXBkYXRlZF9hdD1zdGFtcCB3aGVyZSBpZD1tLmlkOw0KICB1cGRhdGUgcHVibGljLmpvaW5fcmVxdWVzdHMgc2V0IHN0YXR1cz0nQUNDRVBURUQnLHVwZGF0ZWRfYXQ9c3RhbXAgd2hlcmUgaWQ9ci5pZDsNCiAgaW5zZXJ0IGludG8gcHVibGljLm5vdGlmaWNhdGlvbnModXNlcl9pZCx0eXBlLHRpdGxlLG1lc3NhZ2UsbWF0Y2hfaWQsam9pbl9yZXF1ZXN0X2lkKQ0KICAgIHZhbHVlcyhyLnBsYXllcl9pZCwnSk9JTl9SRVFVRVNUX0FDQ0VQVEVEJywnU1BPVCBDT05GSVJNRUQnLCdZb3VyIHNsb3QgZm9yICd8fG0udGl0bGV8fCcgaGFzIGJlZW4gY29uZmlybWVkLiBZb3UgYXJlIGluIHRoZSBsaW5ldXAhJyxtLmlkLHIuaWQpOw0KICByZXR1cm4ganNvbl9idWlsZF9vYmplY3QoJ3N1Y2Nlc3MnLHRydWUsJ3JlcXVlc3RJZCcsci5pZCwnbWF0Y2hJZCcsbS5pZCwncGxheWVySWQnLHIucGxheWVyX2lkLCdvcGVuU2xvdHMnLHNsb3RzLCdtYXRjaFN0YXR1cycsc3RhdGUsJ3VwZGF0ZWRBdCcsc3RhbXApOw0KZW5kIA==', 'bbe31c9b8d4f9ff3b88aeaa71c5627d105c60983f6844bc69283d715f7968a66'),
      ('public.update_match_recruitment(uuid,uuid,integer)', 'DQpkZWNsYXJlIG0gcHVibGljLm1hdGNoZXM7IG4gaW50ZWdlcjsNCmJlZ2luDQogIGlmIG5vdCBleGlzdHMoc2VsZWN0IDEgZnJvbSBwdWJsaWMudXNlcl9yb2xlcyB3aGVyZSB1c2VyX2lkPXBfY2FwdGFpbl9pZCBhbmQgcm9sZT0nVEVBTV9DQVBUQUlOJyBhbmQgc3RhdHVzPSdBQ1RJVkUnKSB0aGVuIHJhaXNlIGV4Y2VwdGlvbiAnQ2FwdGFpbiBjYXBhYmlsaXR5IHJlcXVpcmVkLic7IGVuZCBpZjsNCiAgc2VsZWN0ICogaW50byBtIGZyb20gcHVibGljLm1hdGNoZXMgd2hlcmUgaWQ9cF9tYXRjaF9pZCBmb3IgdXBkYXRlOw0KICBpZiBub3QgZm91bmQgdGhlbiByYWlzZSBleGNlcHRpb24gJ01hdGNoIG5vdCBmb3VuZC4nOyBlbmQgaWY7DQogIGlmIG0uY2FwdGFpbl9pZDw+cF9jYXB0YWluX2lkIHRoZW4gcmFpc2UgZXhjZXB0aW9uICdPbmx5IHRoZSBtYXRjaCBjYXB0YWluIGNhbiB1cGRhdGUgcmVjcnVpdG1lbnQuJzsgZW5kIGlmOw0KICBzZWxlY3QgY291bnQoKikgaW50byBuIGZyb20gcHVibGljLm1hdGNoX3BhcnRpY2lwYW50cyB3aGVyZSBtYXRjaF9pZD1wX21hdGNoX2lkOw0KICBpZiBwX29wZW5fc2xvdHMgaXMgbnVsbCBvciBwX29wZW5fc2xvdHM8MCBvciBwX29wZW5fc2xvdHM+bS50b3RhbF9jYXBhY2l0eS1uIHRoZW4gcmFpc2UgZXhjZXB0aW9uICdvcGVuU2xvdHMgZXhjZWVkcyByZW1haW5pbmcgY2FwYWNpdHkuJzsgZW5kIGlmOw0KICB1cGRhdGUgcHVibGljLm1hdGNoZXMgc2V0IG9wZW5fc2xvdHM9cF9vcGVuX3Nsb3RzLHN0YXR1cz1jYXNlIHdoZW4gcF9vcGVuX3Nsb3RzPTAgdGhlbiAnRlVMTCcgZWxzZSAnT1BFTicgZW5kLHVwZGF0ZWRfYXQ9bm93KCkgd2hlcmUgaWQ9cF9tYXRjaF9pZCByZXR1cm5pbmcgKiBpbnRvIG07DQogIHJldHVybiBtOw0KZW5kIA==', '8cbd7a02c74d4a56a97e098c79f61fda32acc069c350d01bc64c3a14a355d2db')
    ) AS approved(signature, body_base64, body_sha256)
  LOOP
    function_oid := to_regprocedure(approved_body.signature);
    IF function_oid IS NULL THEN
      RAISE EXCEPTION 'Approved baseline function % is missing; no migration objects were changed.', approved_body.signature;
    END IF;

    SELECT p.prosrc, p.proowner, p.proacl, p.prosecdef, p.proconfig
    INTO function_body, function_owner, function_acl, function_security_definer, function_configuration
    FROM pg_catalog.pg_proc p
    WHERE p.oid = function_oid;

    IF convert_to(function_body, 'UTF8') IS DISTINCT FROM decode(approved_body.body_base64, 'base64') THEN
      RAISE EXCEPTION 'Production body for % does not match approved exact-byte baseline SHA-256 %; no migration objects were changed.',
        approved_body.signature, approved_body.body_sha256;
    END IF;

    IF function_owner IS DISTINCT FROM to_regrole('postgres')::oid
      OR function_security_definer IS DISTINCT FROM true
      OR function_configuration IS DISTINCT FROM ARRAY['search_path=public, pg_temp']::text[]
      OR NOT EXISTS (
        SELECT 1 FROM unnest(COALESCE(function_configuration, ARRAY[]::text[])) AS config(setting)
        WHERE config.setting = 'search_path=public, pg_temp'
      )
      OR function_acl IS NULL
      OR (SELECT count(*) FROM pg_catalog.aclexplode(function_acl)) <> 2
      OR NOT EXISTS (
        SELECT 1 FROM pg_catalog.aclexplode(function_acl) acl
        WHERE acl.grantee = to_regrole('postgres')::oid
          AND acl.grantor = to_regrole('postgres')::oid
          AND acl.privilege_type = 'EXECUTE'
          AND NOT acl.is_grantable
      )
      OR NOT EXISTS (
        SELECT 1 FROM pg_catalog.aclexplode(function_acl) acl
        WHERE acl.grantee = to_regrole('service_role')::oid
          AND acl.grantor = to_regrole('postgres')::oid
          AND acl.privilege_type = 'EXECUTE'
          AND NOT acl.is_grantable
      )
      OR EXISTS (
        SELECT 1 FROM pg_catalog.aclexplode(function_acl) acl
        WHERE NOT (
          (acl.grantee = to_regrole('postgres')::oid AND acl.grantor = to_regrole('postgres')::oid
            AND acl.privilege_type = 'EXECUTE' AND NOT acl.is_grantable)
          OR
          (acl.grantee = to_regrole('service_role')::oid AND acl.grantor = to_regrole('postgres')::oid
            AND acl.privilege_type = 'EXECUTE' AND NOT acl.is_grantable)
        )
      )
      OR has_function_privilege('anon', function_oid, 'EXECUTE')
      OR has_function_privilege('authenticated', function_oid, 'EXECUTE')
      OR NOT has_function_privilege('service_role', function_oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'Security metadata or ACL for % differs from the supplied production baseline; no migration objects were changed.', approved_body.signature;
    END IF;
  END LOOP;
END
$maidaan_capacity_preflight$;

-- Original migration logic begins here.
-- Additive capacity invariants. Existing API/RPC response formats are preserved.

create or replace function public.guard_match_capacity()
returns trigger language plpgsql set search_path=public,pg_temp as $$
declare confirmed integer;
begin
  if new.total_capacity is null or new.total_capacity < 0 then
    raise exception 'Invalid match capacity' using errcode='22023';
  end if;
  if new.open_slots is null or new.open_slots < 0 or new.open_slots > new.total_capacity then
    raise exception 'Invalid open slots' using errcode='22023';
  end if;
  select count(*) into confirmed
    from public.match_participants where match_id=new.id;
  if confirmed + new.open_slots > new.total_capacity then
    raise exception 'confirmedParticipants plus openSlots exceeds totalCapacity' using errcode='23514';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_match_capacity on public.matches;
create trigger protect_match_capacity
before insert or update of total_capacity,open_slots on public.matches
for each row execute function public.guard_match_capacity();

create or replace function public.guard_match_participant_capacity()
returns trigger language plpgsql set search_path=public,pg_temp as $$
declare m public.matches; confirmed integer;
begin
  select * into m from public.matches where id=new.match_id for update;
  if not found then
    raise exception 'Match not found' using errcode='P0002';
  end if;
  select count(*) into confirmed
    from public.match_participants where match_id=new.match_id;
  if confirmed >= m.total_capacity then
    raise exception 'Match is full' using errcode='23514';
  end if;
  if confirmed + 1 + m.open_slots > m.total_capacity then
    raise exception 'confirmedParticipants plus openSlots exceeds totalCapacity' using errcode='23514';
  end if;
  if exists (
    select 1 from public.match_participants
    where match_id=new.match_id and player_id=new.player_id
  ) then
    raise exception 'Player is already confirmed' using errcode='23505';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_match_participant_capacity on public.match_participants;
create trigger protect_match_participant_capacity
before insert on public.match_participants
for each row execute function public.guard_match_participant_capacity();

-- Strengthen existing RPC definitions while preserving names and return shapes.
create or replace function public.update_match_recruitment(p_match_id uuid,p_captain_id uuid,p_open_slots integer)
returns public.matches language plpgsql security definer set search_path=public,pg_temp as $$
declare m public.matches; n integer;
begin
  if p_open_slots is null or p_open_slots < 0 then
    raise exception 'openSlots must be a non-negative integer.' using errcode='22023';
  end if;
  if not exists(select 1 from public.user_roles where user_id=p_captain_id and role='TEAM_CAPTAIN' and status='ACTIVE') then
    raise exception 'Captain capability required.';
  end if;
  select * into m from public.matches where id=p_match_id for update;
  if not found then raise exception 'Match not found.'; end if;
  if m.captain_id<>p_captain_id then raise exception 'Only the match captain can update recruitment.'; end if;
  select count(*) into n from public.match_participants where match_id=p_match_id;
  if p_open_slots > m.total_capacity-n then
    raise exception 'openSlots exceeds remaining capacity.';
  end if;
  update public.matches
    set open_slots=p_open_slots,
        status=case when p_open_slots=0 then 'FULL' else 'OPEN' end,
        updated_at=now()
    where id=p_match_id
    returning * into m;
  return m;
end $$;

create or replace function public.accept_join_request(p_request_id uuid,p_captain_id uuid)
returns json language plpgsql security definer set search_path=public,pg_temp as $$
declare r public.join_requests; m public.matches; n integer; slots integer; state text; stamp timestamptz:=now();
begin
  if not exists(select 1 from public.user_roles where user_id=p_captain_id and role='TEAM_CAPTAIN' and status='ACTIVE') then
    return json_build_object('success',false,'code','FORBIDDEN','error','Captain capability required.');
  end if;
  select * into r from public.join_requests where id=p_request_id for update;
  if not found then return json_build_object('success',false,'code','NOT_FOUND','error','Join request not found.'); end if;
  select * into m from public.matches where id=r.match_id for update;
  if not found then return json_build_object('success',false,'code','NOT_FOUND','error','Match not found.'); end if;
  if m.captain_id<>p_captain_id then return json_build_object('success',false,'code','FORBIDDEN','error','Only the match captain can accept requests.'); end if;
  if r.status<>'PENDING' then return json_build_object('success',false,'code','INVALID_STATUS','error','Only pending requests can be accepted.'); end if;
  select count(*) into n from public.match_participants where match_id=m.id;
  if m.open_slots<=0 or n>=m.total_capacity then
    return json_build_object('success',false,'code','MATCH_FULL','error','Match is full.');
  end if;
  if exists(select 1 from public.match_participants where match_id=m.id and player_id=r.player_id) then
    return json_build_object('success',false,'code','ALREADY_PARTICIPANT','error','Already participating.');
  end if;

  slots:=least(m.open_slots-1,m.total_capacity-n-1);
  state:=case when slots=0 then 'FULL' else 'OPEN' end;

  -- Update the match first, while the match row is locked, then add the participant.
  update public.matches set open_slots=slots,status=state,updated_at=stamp where id=m.id;
  insert into public.match_participants(match_id,player_id,joined_at) values(m.id,r.player_id,stamp);
  update public.join_requests set status='ACCEPTED',updated_at=stamp where id=r.id;
  insert into public.notifications(user_id,type,title,message,match_id,join_request_id)
    values(r.player_id,'JOIN_REQUEST_ACCEPTED','SPOT CONFIRMED','Your slot for '||m.title||' has been confirmed. You are in the lineup!',m.id,r.id);
  return json_build_object('success',true,'requestId',r.id,'matchId',m.id,'playerId',r.player_id,'openSlots',slots,'matchStatus',state,'updatedAt',stamp);
end $$;

-- Reapply the documented service-only execution boundary.
do $$ declare f record; begin
  for f in
    select p.oid::regprocedure as signature, p.proname
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.prosecdef and p.proname in
      ('update_match_recruitment','accept_join_request','reject_join_request')
  loop
    execute format('alter function %s set search_path=public,pg_temp',f.signature);
    execute format('revoke all on function %s from public,anon,authenticated',f.signature);
    execute format('grant execute on function %s to service_role',f.signature);
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
