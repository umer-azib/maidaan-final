-- Re-requests, spam, timed re-invites, leaving, cancelling and completing matches.
-- Every rule is checked here, in one transaction, using database time.
-- Lock order is always: match, then request / invite.
begin;

-- ---------------------------------------------------------------------------
-- 1. Schema
-- ---------------------------------------------------------------------------
alter table public.matches drop constraint if exists matches_status_check;
alter table public.matches add constraint matches_status_check
  check (status in ('OPEN','FULL','UPCOMING','CANCELLED','COMPLETED'));

alter table public.join_requests
  add column if not exists attempt integer not null default 1 check (attempt >= 1),
  add column if not exists is_spam boolean not null default false,
  add column if not exists rejected_at timestamptz;
alter table public.join_requests drop constraint if exists join_requests_status_check;
alter table public.join_requests add constraint join_requests_status_check
  check (status in ('PENDING','ACCEPTED','REJECTED','INVITED','DECLINED','EXPIRED','LEFT'));
update public.join_requests set rejected_at = updated_at where status = 'REJECTED' and rejected_at is null;

-- A player may ask again, but only one request can be pending at a time.
alter table public.join_requests drop constraint if exists uq_join_requests_match_player;
create unique index if not exists uq_join_requests_one_pending
  on public.join_requests(match_id, player_id) where status = 'PENDING';
create index if not exists idx_join_requests_match_player on public.join_requests(match_id, player_id);

create table if not exists public.match_invites (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  player_id uuid not null references public.profiles(id) on delete cascade,
  captain_id uuid not null references public.profiles(id) on delete cascade,
  request_id uuid not null references public.join_requests(id) on delete cascade,
  status text not null default 'SENT' check (status in ('SENT','OPENED','JOINED','DECLINED','EXPIRED','CANCELLED')),
  sent_at timestamptz not null default now(),
  open_by timestamptz not null,
  opened_at timestamptz,
  expires_at timestamptz,
  responded_at timestamptz,
  check (status <> 'OPENED' or (opened_at is not null and expires_at is not null))
);
create unique index if not exists uq_match_invites_one_active
  on public.match_invites(match_id, player_id) where status in ('SENT','OPENED');
create index if not exists idx_match_invites_player on public.match_invites(player_id, status);

create table if not exists public.match_invite_blocks (
  match_id uuid not null references public.matches(id) on delete cascade,
  player_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (match_id, player_id)
);

alter table public.match_invites enable row level security;
alter table public.match_invite_blocks enable row level security;
revoke all on public.match_invites, public.match_invite_blocks from public, anon, authenticated;
grant select, insert, update, delete on public.match_invites, public.match_invite_blocks to service_role;

alter table public.notifications
  add column if not exists invite_id uuid references public.match_invites(id) on delete cascade;
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'JOIN_REQUEST_RECEIVED','JOIN_REQUEST_ACCEPTED','JOIN_REQUEST_REJECTED',
  'MATCH_INVITE','MATCH_INVITE_JOINED','MATCH_INVITE_DECLINED','MATCH_INVITE_EXPIRED',
  'MATCH_PLAYER_LEFT','MATCH_CANCELLED','MATCH_COMPLETED'));

-- ---------------------------------------------------------------------------
-- 2. Internal helpers
-- ---------------------------------------------------------------------------
create or replace function public.match_starts_at(m public.matches) returns timestamptz
language sql stable set search_path=public,pg_temp as $$
  select (m.date + m.start_time) at time zone 'Asia/Karachi'
$$;

create or replace function public.match_failure(p_code text, p_error text) returns json
language sql immutable set search_path=public,pg_temp as $$
  select json_build_object('success', false, 'code', p_code, 'error', p_error)
$$;

-- Null when the match can still take players, otherwise the reason it cannot.
create or replace function public.match_closed_reason(m public.matches) returns json
language sql stable set search_path=public,pg_temp as $$
  select case
    when m.status = 'CANCELLED' then public.match_failure('MATCH_CANCELLED', 'This match was cancelled.')
    when m.status = 'COMPLETED' then public.match_failure('MATCH_CLOSED', 'This match is finished.')
    when public.match_starts_at(m) <= clock_timestamp() then public.match_failure('MATCH_CLOSED', 'This match has already started.')
  end
$$;

create or replace function public.invite_is_live(i public.match_invites) returns boolean
language sql stable set search_path=public,pg_temp as $$
  select case i.status when 'SENT' then i.open_by > clock_timestamp()
                       when 'OPENED' then i.expires_at > clock_timestamp()
                       else false end
$$;

create or replace function public.invite_json(i public.match_invites) returns json
language sql stable set search_path=public,pg_temp as $$
  select json_build_object(
    'id', i.id, 'matchId', i.match_id, 'playerId', i.player_id, 'captainId', i.captain_id, 'requestId', i.request_id,
    'status', case when i.status in ('SENT','OPENED') and not public.invite_is_live(i) then 'EXPIRED' else i.status end,
    'sentAt', i.sent_at, 'openBy', i.open_by, 'openedAt', i.opened_at, 'expiresAt', i.expires_at, 'respondedAt', i.responded_at,
    'matchTitle', m.title, 'sport', m.sport, 'venueName', m.venue_name, 'area', m.area,
    'date', m.date, 'startTime', to_char(m.start_time, 'HH24:MI'),
    'captainName', c.name, 'playerName', p.name)
  from public.matches m
  join public.profiles c on c.id = i.captain_id
  join public.profiles p on p.id = i.player_id
  where m.id = i.match_id
$$;

create or replace function public.is_active_account(p_user uuid, p_role text) returns boolean
language sql stable set search_path=public,pg_temp as $$
  select exists (select 1 from public.profiles p join public.user_roles r on r.user_id = p.id
    where p.id = p_user and p.account_status = 'ACTIVE' and r.role = p_role and r.status = 'ACTIVE')
$$;

-- Adds a player to a locked match. The caller has already checked space.
create or replace function public.add_match_player(m public.matches, p_player uuid) returns json
language plpgsql set search_path=public,pg_temp as $$
declare n integer; slots integer; state text;
begin
  select count(*) into n from public.match_participants where match_id = m.id;
  slots := least(m.open_slots - 1, m.total_capacity - n - 1);
  state := case when slots = 0 then 'FULL' else 'OPEN' end;
  update public.matches set open_slots = slots, status = state, updated_at = now() where id = m.id;
  insert into public.match_participants(match_id, player_id) values (m.id, p_player);
  return json_build_object('openSlots', slots, 'matchStatus', state);
end $$;

-- Marks lapsed invites as expired and tells the captain once.
create or replace function public.expire_match_invites() returns json
language plpgsql security definer set search_path=public,pg_temp as $$
declare mid uuid; i public.match_invites; result jsonb := '[]'::jsonb;
begin
  for mid in select distinct x.match_id from public.match_invites x
    where x.status in ('SENT','OPENED') and not public.invite_is_live(x) order by 1
  loop
    perform 1 from public.matches where id = mid for update;
    for i in update public.match_invites x set status = 'EXPIRED'
      where x.match_id = mid and x.status in ('SENT','OPENED') and not public.invite_is_live(x) returning x.*
    loop
      update public.join_requests set status = 'EXPIRED', updated_at = now() where id = i.request_id and status = 'INVITED';
      insert into public.notifications(user_id, type, title, message, match_id, join_request_id, invite_id)
        select i.captain_id, 'MATCH_INVITE_EXPIRED', 'INVITE EXPIRED',
          p.name || ' did not answer your invite to ' || m.title || ' in time.', mid, i.request_id, i.id
        from public.profiles p, public.matches m where p.id = i.player_id and m.id = mid;
      result := result || public.invite_json(i)::jsonb;
    end loop;
  end loop;
  return result::json;
end $$;

-- Sends one invite. The caller holds the match lock and has checked ownership.
create or replace function public.send_match_invite(m public.matches, r public.join_requests) returns json
language plpgsql set search_path=public,pg_temp as $$
declare i public.match_invites; target uuid;
begin
  perform public.expire_match_invites();
  if exists (select 1 from public.match_invite_blocks where match_id = m.id and player_id = r.player_id) then
    return public.match_failure('INVITES_BLOCKED', 'This player does not want more invites for this match.');
  end if;
  if exists (select 1 from public.match_invites where match_id = m.id and player_id = r.player_id and status in ('SENT','OPENED')) then
    return public.match_failure('INVITE_ACTIVE', 'This player already has an open invite. You can send another when it expires or is declined.');
  end if;
  -- If the player has asked again, the invite answers that newer request.
  select coalesce((select id from public.join_requests where match_id = m.id and player_id = r.player_id and status = 'PENDING'), r.id) into target;
  insert into public.match_invites(match_id, player_id, captain_id, request_id, open_by)
    values (m.id, r.player_id, m.captain_id, target, least(now() + interval '30 minutes', public.match_starts_at(m)))
    returning * into i;
  update public.join_requests set status = 'INVITED', updated_at = now() where id = target;
  insert into public.notifications(user_id, type, title, message, match_id, join_request_id, invite_id)
    values (r.player_id, 'MATCH_INVITE', 'YOU ARE INVITED', 'The captain invited you to join ' || m.title || '. Open it to answer.', m.id, target, i.id);
  return json_build_object('success', true, 'outcome', 'INVITED', 'requestId', target, 'matchId', m.id,
    'playerId', r.player_id, 'openSlots', m.open_slots, 'matchStatus', m.status, 'updatedAt', now(),
    'invite', public.invite_json(i));
end $$;

-- ---------------------------------------------------------------------------
-- 3. Requests
-- ---------------------------------------------------------------------------
create or replace function public.create_join_request(p_match_id uuid, p_player_id uuid, p_message text) returns json
language plpgsql security definer set search_path=public,pg_temp as $$
declare m public.matches; r public.join_requests; player_name text; tries integer; closed json;
begin
  if char_length(p_message) > 300 then return public.match_failure('INVALID_MESSAGE', 'Message cannot exceed 300 characters.'); end if;
  if not public.is_active_account(p_player_id, 'PLAYER') then
    return public.match_failure('PLAYER_UNAVAILABLE', 'An active player account is required.');
  end if;
  select * into m from public.matches where id = p_match_id for update;
  if not found then return public.match_failure('NOT_FOUND', 'Match fixture not found.'); end if;
  if m.captain_id = p_player_id then return public.match_failure('SELF_REQUEST', 'You are the captain of this match, so you cannot request to join it.'); end if;
  if not public.is_active_account(m.captain_id, 'TEAM_CAPTAIN') then
    return public.match_failure('MATCH_UNAVAILABLE', 'This match is currently unavailable.');
  end if;
  if exists (select 1 from public.match_participants where match_id = m.id and player_id = p_player_id) then
    return public.match_failure('ALREADY_PARTICIPANT', 'You are already in this match.');
  end if;
  closed := public.match_closed_reason(m);
  if closed is not null then return closed; end if;
  if m.status = 'FULL' or m.open_slots <= 0 then return public.match_failure('MATCH_FULL', 'This match is full.'); end if;
  if exists (select 1 from public.join_requests where match_id = m.id and player_id = p_player_id and status = 'PENDING') then
    return public.match_failure('DUPLICATE_REQUEST', 'Your request is already waiting for the captain.');
  end if;
  if exists (select 1 from public.match_invites i where i.match_id = m.id and i.player_id = p_player_id and public.invite_is_live(i)) then
    return public.match_failure('INVITE_ACTIVE', 'The captain has invited you. Open the invite to join.');
  end if;

  select count(*) + 1 into tries from public.join_requests where match_id = m.id and player_id = p_player_id;
  insert into public.join_requests(match_id, player_id, status, message, attempt, is_spam)
    values (m.id, p_player_id, 'PENDING', nullif(trim(p_message), ''), tries, tries > 3) returning * into r;
  -- Asking to join again is a clear sign that the player wants to hear back.
  delete from public.match_invite_blocks where match_id = m.id and player_id = p_player_id;

  if not r.is_spam then
    select name into player_name from public.profiles where id = p_player_id;
    insert into public.notifications(user_id, type, title, message, match_id, join_request_id)
      values (m.captain_id, 'JOIN_REQUEST_RECEIVED', 'NEW JOIN REQUEST',
        coalesce(player_name, 'A player') || ' requested a slot for ' || m.title || '.', m.id, r.id);
  end if;
  return json_build_object('success', true, 'captainId', m.captain_id, 'request', json_build_object(
    'id', r.id, 'matchId', r.match_id, 'playerId', r.player_id, 'status', r.status, 'message', r.message,
    'attempt', r.attempt, 'isSpam', r.is_spam, 'createdAt', r.created_at, 'updatedAt', r.updated_at));
end $$;

-- First approval adds the player. Anyone turned down before gets an invite instead.
create or replace function public.accept_join_request(p_request_id uuid, p_captain_id uuid) returns json
language plpgsql security definer set search_path=public,pg_temp as $$
declare r public.join_requests; m public.matches; closed json; added json; mid uuid; n integer;
begin
  if not public.is_active_account(p_captain_id, 'TEAM_CAPTAIN') then return public.match_failure('FORBIDDEN', 'Captain capability required.'); end if;
  select match_id into mid from public.join_requests where id = p_request_id;
  if not found then return public.match_failure('NOT_FOUND', 'Join request not found.'); end if;
  select * into m from public.matches where id = mid for update;
  select * into r from public.join_requests where id = p_request_id for update;
  if m.captain_id <> p_captain_id then return public.match_failure('FORBIDDEN', 'Only the match captain can accept requests.'); end if;
  if exists (select 1 from public.match_participants where match_id = m.id and player_id = r.player_id) then
    return public.match_failure('ALREADY_PARTICIPANT', 'This player is already in the match.');
  end if;
  closed := public.match_closed_reason(m);
  if closed is not null then return closed; end if;
  select count(*) into n from public.match_participants where match_id = m.id;
  if m.open_slots <= 0 or n >= m.total_capacity then return public.match_failure('MATCH_FULL', 'This match is full.'); end if;
  if not public.is_active_account(r.player_id, 'PLAYER') then return public.match_failure('PLAYER_UNAVAILABLE', 'This player account is not available.'); end if;

  if r.status <> 'PENDING' or exists (
    select 1 from public.join_requests where match_id = m.id and player_id = r.player_id and rejected_at is not null
  ) then
    return public.send_match_invite(m, r);
  end if;

  added := public.add_match_player(m, r.player_id);
  update public.join_requests set status = 'ACCEPTED', updated_at = now() where id = r.id;
  insert into public.notifications(user_id, type, title, message, match_id, join_request_id)
    values (r.player_id, 'JOIN_REQUEST_ACCEPTED', 'SPOT CONFIRMED',
      'Your slot for ' || m.title || ' has been confirmed. You are in the lineup!', m.id, r.id);
  return json_build_object('success', true, 'outcome', 'JOINED', 'requestId', r.id, 'matchId', m.id, 'playerId', r.player_id,
    'openSlots', added->'openSlots', 'matchStatus', added->'matchStatus', 'updatedAt', now());
end $$;

create or replace function public.reject_join_request(p_request_id uuid, p_captain_id uuid) returns json
language plpgsql security definer set search_path=public,pg_temp as $$
declare r public.join_requests; m public.matches; mid uuid;
begin
  if not public.is_active_account(p_captain_id, 'TEAM_CAPTAIN') then return public.match_failure('FORBIDDEN', 'Captain capability required.'); end if;
  select match_id into mid from public.join_requests where id = p_request_id;
  if not found then return public.match_failure('NOT_FOUND', 'Join request not found.'); end if;
  select * into m from public.matches where id = mid for update;
  select * into r from public.join_requests where id = p_request_id for update;
  if m.captain_id <> p_captain_id then return public.match_failure('FORBIDDEN', 'Only the match captain can reject requests.'); end if;
  if r.status <> 'PENDING' then return public.match_failure('INVALID_STATUS', 'Only pending requests can be rejected.'); end if;
  update public.join_requests set status = 'REJECTED', rejected_at = now(), updated_at = now() where id = r.id;
  insert into public.notifications(user_id, type, title, message, match_id, join_request_id)
    values (r.player_id, 'JOIN_REQUEST_REJECTED', 'REQUEST UPDATE',
      'Your request for ' || m.title || ' was not accepted.', m.id, r.id);
  return json_build_object('success', true, 'requestId', r.id, 'matchId', m.id, 'playerId', r.player_id, 'updatedAt', now());
end $$;

-- ---------------------------------------------------------------------------
-- 4. The player's answer to an invite
-- ---------------------------------------------------------------------------
-- Starts the 90 seconds on first open. Opening again returns the same deadline.
create or replace function public.open_match_invite(p_invite_id uuid, p_player_id uuid) returns json
language plpgsql security definer set search_path=public,pg_temp as $$
declare i public.match_invites; m public.matches; first_open boolean := false;
begin
  select * into i from public.match_invites where id = p_invite_id and player_id = p_player_id;
  if not found then return public.match_failure('NOT_FOUND', 'Invite not found.'); end if;
  select * into m from public.matches where id = i.match_id for update;
  select * into i from public.match_invites where id = p_invite_id for update;
  if i.status = 'SENT' and public.invite_is_live(i) then
    update public.match_invites set status = 'OPENED', opened_at = clock_timestamp(),
      expires_at = least(clock_timestamp() + interval '90 seconds', public.match_starts_at(m))
      where id = i.id returning * into i;
    update public.notifications set is_read = true where invite_id = i.id and user_id = p_player_id;
    first_open := true;
  end if;
  return json_build_object('success', true, 'firstOpen', first_open, 'invite', public.invite_json(i), 'serverNow', clock_timestamp());
end $$;

create or replace function public.join_match_invite(p_invite_id uuid, p_player_id uuid) returns json
language plpgsql security definer set search_path=public,pg_temp as $$
declare i public.match_invites; m public.matches; closed json; added json; n integer; player_name text;
begin
  select * into i from public.match_invites where id = p_invite_id and player_id = p_player_id;
  if not found then return public.match_failure('NOT_FOUND', 'Invite not found.'); end if;
  select * into m from public.matches where id = i.match_id for update;
  select * into i from public.match_invites where id = p_invite_id for update;
  if i.status = 'JOINED' and exists (select 1 from public.match_participants where match_id = m.id and player_id = p_player_id) then
    return json_build_object('success', true, 'repeated', true, 'openSlots', m.open_slots, 'matchStatus', m.status, 'invite', public.invite_json(i));
  end if;
  closed := public.match_closed_reason(m);
  if closed is not null then return closed; end if;
  if i.status = 'DECLINED' then return public.match_failure('INVITE_DECLINED', 'You already declined this invite.'); end if;
  if not public.invite_is_live(i) then return public.match_failure('INVITE_EXPIRED', 'This invite has expired.'); end if;
  if not public.is_active_account(p_player_id, 'PLAYER') then return public.match_failure('PLAYER_UNAVAILABLE', 'An active player account is required.'); end if;
  if exists (select 1 from public.match_participants where match_id = m.id and player_id = p_player_id) then
    return public.match_failure('ALREADY_PARTICIPANT', 'You are already in this match.');
  end if;
  select count(*) into n from public.match_participants where match_id = m.id;
  if m.open_slots <= 0 or n >= m.total_capacity then
    return public.match_failure('MATCH_FULL', 'This match filled up before you joined. Invites do not hold a spot.');
  end if;
  added := public.add_match_player(m, p_player_id);
  update public.match_invites set status = 'JOINED', opened_at = coalesce(opened_at, now()), responded_at = now() where id = i.id returning * into i;
  update public.join_requests set status = 'ACCEPTED', updated_at = now()
    where match_id = m.id and player_id = p_player_id and (id = i.request_id or status = 'PENDING');
  update public.notifications set is_read = true where invite_id = i.id and user_id = p_player_id;
  select name into player_name from public.profiles where id = p_player_id;
  insert into public.notifications(user_id, type, title, message, match_id, join_request_id, invite_id)
    values (m.captain_id, 'MATCH_INVITE_JOINED', 'PLAYER JOINED', player_name || ' accepted your invite to ' || m.title || '.', m.id, i.request_id, i.id);
  return json_build_object('success', true, 'repeated', false, 'openSlots', added->'openSlots', 'matchStatus', added->'matchStatus', 'invite', public.invite_json(i));
end $$;

-- p_block also stores "Don't invite me again for this match", even if time ran out.
create or replace function public.decline_match_invite(p_invite_id uuid, p_player_id uuid, p_block boolean) returns json
language plpgsql security definer set search_path=public,pg_temp as $$
declare i public.match_invites; m public.matches; player_name text;
begin
  select * into i from public.match_invites where id = p_invite_id and player_id = p_player_id;
  if not found then return public.match_failure('NOT_FOUND', 'Invite not found.'); end if;
  select * into m from public.matches where id = i.match_id for update;
  select * into i from public.match_invites where id = p_invite_id for update;
  if coalesce(p_block, false) then
    insert into public.match_invite_blocks(match_id, player_id) values (m.id, p_player_id) on conflict do nothing;
  end if;
  if i.status = 'DECLINED' then return json_build_object('success', true, 'repeated', true, 'invite', public.invite_json(i)); end if;
  if i.status = 'JOINED' then return public.match_failure('ALREADY_PARTICIPANT', 'You already joined this match. You can leave it from the match page.'); end if;
  if not public.invite_is_live(i) then
    if coalesce(p_block, false) then return json_build_object('success', true, 'repeated', true, 'invite', public.invite_json(i)); end if;
    return public.match_failure('INVITE_EXPIRED', 'This invite has already expired.');
  end if;
  update public.match_invites set status = 'DECLINED', opened_at = coalesce(opened_at, now()), responded_at = now() where id = i.id returning * into i;
  update public.join_requests set status = 'DECLINED', updated_at = now() where id = i.request_id;
  update public.notifications set is_read = true where invite_id = i.id and user_id = p_player_id;
  select name into player_name from public.profiles where id = p_player_id;
  insert into public.notifications(user_id, type, title, message, match_id, join_request_id, invite_id)
    values (m.captain_id, 'MATCH_INVITE_DECLINED', 'INVITE DECLINED', player_name || ' declined your invite to ' || m.title || '.', m.id, i.request_id, i.id);
  return json_build_object('success', true, 'repeated', false, 'invite', public.invite_json(i));
end $$;

-- ---------------------------------------------------------------------------
-- 5. Leaving, cancelling and completing
-- ---------------------------------------------------------------------------
create or replace function public.leave_match(p_match_id uuid, p_player_id uuid) returns json
language plpgsql security definer set search_path=public,pg_temp as $$
declare m public.matches; closed json; n integer; player_name text; slots integer; room uuid;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then return public.match_failure('NOT_FOUND', 'Match fixture not found.'); end if;
  if not exists (select 1 from public.match_participants where match_id = m.id and player_id = p_player_id) then
    return public.match_failure('NOT_PARTICIPANT', 'You are not in this match.');
  end if;
  closed := public.match_closed_reason(m);
  if closed is not null then return closed; end if;
  delete from public.match_participants where match_id = m.id and player_id = p_player_id;
  select count(*) into n from public.match_participants where match_id = m.id;
  slots := least(m.open_slots + 1, m.total_capacity - n);
  update public.matches set open_slots = slots, status = 'OPEN', updated_at = now() where id = m.id;
  update public.join_requests set status = 'LEFT', updated_at = now()
    where match_id = m.id and player_id = p_player_id and status = 'ACCEPTED';
  select id into room from public.chat_rooms where match_id = m.id and type = 'GROUP';
  delete from public.chat_room_members where room_id = room and user_id = p_player_id;
  select name into player_name from public.profiles where id = p_player_id;
  insert into public.notifications(user_id, type, title, message, match_id)
    values (m.captain_id, 'MATCH_PLAYER_LEFT', 'PLAYER LEFT', player_name || ' left ' || m.title || '. Their spot is open again.', m.id);
  return json_build_object('success', true, 'captainId', m.captain_id, 'openSlots', slots, 'matchStatus', 'OPEN', 'chatRoomId', room);
end $$;

create or replace function public.close_match(p_match_id uuid, p_captain_id uuid, p_action text) returns json
language plpgsql security definer set search_path=public,pg_temp as $$
declare m public.matches; affected uuid[]; started boolean;
begin
  if p_action is null or p_action not in ('CANCEL','COMPLETE') then return public.match_failure('INVALID_ACTION', 'Choose cancel or complete.'); end if;
  if not public.is_active_account(p_captain_id, 'TEAM_CAPTAIN') then return public.match_failure('FORBIDDEN', 'Captain capability required.'); end if;
  select * into m from public.matches where id = p_match_id for update;
  if not found then return public.match_failure('NOT_FOUND', 'Match fixture not found.'); end if;
  if m.captain_id <> p_captain_id then return public.match_failure('FORBIDDEN', 'Only the match captain can do this.'); end if;
  if m.status = 'CANCELLED' then return public.match_failure('MATCH_CANCELLED', 'This match is already cancelled.'); end if;
  if m.status = 'COMPLETED' then return public.match_failure('MATCH_CLOSED', 'This match is already completed.'); end if;
  started := public.match_starts_at(m) <= clock_timestamp();
  if p_action = 'CANCEL' and started then return public.match_failure('MATCH_CLOSED', 'This match has already started, so it can only be completed.'); end if;
  if p_action = 'COMPLETE' and not started then return public.match_failure('MATCH_NOT_STARTED', 'You can complete a match after it starts.'); end if;

  -- Cancelling also affects players who are still waiting for an answer.
  select coalesce(array_agg(distinct u), '{}') into affected from (
    select player_id u from public.match_participants where match_id = m.id
    union select player_id from public.join_requests where match_id = m.id and p_action = 'CANCEL' and status in ('PENDING','INVITED')
  ) x;
  update public.matches set status = case p_action when 'CANCEL' then 'CANCELLED' else 'COMPLETED' end, updated_at = now() where id = m.id returning * into m;
  update public.match_invites set status = 'CANCELLED', responded_at = now() where match_id = m.id and status in ('SENT','OPENED');
  update public.join_requests set status = 'EXPIRED', updated_at = now() where match_id = m.id and status in ('PENDING','INVITED');
  if p_action = 'COMPLETE' then
    update public.player_profiles set matches_played = coalesce(matches_played, 0) + 1
      where user_id in (select player_id from public.match_participants where match_id = m.id);
  end if;
  insert into public.notifications(user_id, type, title, message, match_id)
    select u, 'MATCH_' || m.status, 'MATCH ' || m.status,
      case p_action when 'CANCEL' then 'The captain cancelled ' || m.title || '.' else m.title || ' is complete. Thanks for playing!' end, m.id
    from unnest(affected) u;
  return json_build_object('success', true, 'matchStatus', m.status, 'affected', to_json(affected));
end $$;

create or replace function public.update_match_recruitment(p_match_id uuid, p_captain_id uuid, p_open_slots integer) returns public.matches
language plpgsql security definer set search_path=public,pg_temp as $$
declare m public.matches; n integer;
begin
  if p_open_slots is null or p_open_slots < 0 then raise exception 'openSlots must be a non-negative integer.' using errcode='22023'; end if;
  if not public.is_active_account(p_captain_id, 'TEAM_CAPTAIN') then raise exception 'Captain capability required.'; end if;
  select * into m from public.matches where id = p_match_id for update;
  if not found then raise exception 'Match not found.'; end if;
  if m.captain_id <> p_captain_id then raise exception 'Only the match captain can update recruitment.'; end if;
  if m.status in ('CANCELLED','COMPLETED') then raise exception 'This match is closed.'; end if;
  select count(*) into n from public.match_participants where match_id = p_match_id;
  if p_open_slots > m.total_capacity - n then raise exception 'openSlots exceeds remaining capacity.'; end if;
  update public.matches set open_slots = p_open_slots, status = case when p_open_slots = 0 then 'FULL' else 'OPEN' end, updated_at = now()
    where id = p_match_id returning * into m;
  return m;
end $$;

-- ---------------------------------------------------------------------------
-- 6. Reads
-- ---------------------------------------------------------------------------
create or replace function public.list_match_requests(p_match_id uuid, p_captain_id uuid) returns json
language sql stable security definer set search_path=public,pg_temp as $$
  select coalesce(json_agg(json_build_object(
      'id', r.id, 'matchId', r.match_id, 'playerId', r.player_id, 'playerName', p.name, 'avatarUrl', pp.avatar_url,
      'preferredSports', coalesce(to_json(pp.preferred_sports), '[]'::json), 'skillLevel', pp.sport_skills->>m.sport,
      'primaryLocation', coalesce(pp.primary_location, 'Area not set'), 'message', r.message, 'createdAt', r.created_at,
      'attempt', r.attempt, 'isSpam', r.is_spam, 'previouslyRejected', prior.rejected,
      'status', case when r.status = 'INVITED' and live.invite is null then 'EXPIRED' else r.status end,
      'isParticipant', prior.joined, 'invitesBlocked', prior.blocked, 'activeInvite', live.invite
    ) order by r.created_at desc), '[]'::json)
  from public.join_requests r
  join public.matches m on m.id = r.match_id and m.captain_id = p_captain_id
  join public.profiles p on p.id = r.player_id
  left join public.player_profiles pp on pp.user_id = r.player_id
  left join lateral (select public.invite_json(i) invite from public.match_invites i
    where i.match_id = r.match_id and i.player_id = r.player_id and public.invite_is_live(i) limit 1) live on true
  cross join lateral (select
    exists (select 1 from public.join_requests x where x.match_id = r.match_id and x.player_id = r.player_id and x.rejected_at is not null) rejected,
    exists (select 1 from public.match_participants x where x.match_id = r.match_id and x.player_id = r.player_id) joined,
    exists (select 1 from public.match_invite_blocks x where x.match_id = r.match_id and x.player_id = r.player_id) blocked) prior
  where r.match_id = p_match_id
$$;

create or replace function public.get_match_state(p_match_id uuid, p_user_id uuid) returns json
language sql stable security definer set search_path=public,pg_temp as $$
  select json_build_object(
    'matchId', m.id, 'matchStatus', m.status, 'openSlots', m.open_slots,
    'started', public.match_starts_at(m) <= clock_timestamp(),
    'isCaptain', m.captain_id = p_user_id,
    'isParticipant', exists (select 1 from public.match_participants where match_id = m.id and player_id = p_user_id),
    'request', (select json_build_object('id', r.id, 'attempt', r.attempt, 'isSpam', r.is_spam, 'createdAt', r.created_at,
        'status', case when r.status = 'INVITED' and live.invite is null then 'EXPIRED' else r.status end)
      from public.join_requests r where r.match_id = m.id and r.player_id = p_user_id order by r.updated_at desc, r.attempt desc limit 1),
    'nextRequestIsSpam', (select count(*) >= 3 from public.join_requests where match_id = m.id and player_id = p_user_id),
    'invitesBlocked', exists (select 1 from public.match_invite_blocks where match_id = m.id and player_id = p_user_id),
    'invite', live.invite, 'serverNow', clock_timestamp())
  from public.matches m
  left join lateral (select public.invite_json(i) invite from public.match_invites i
    where i.match_id = m.id and i.player_id = p_user_id and public.invite_is_live(i) limit 1) live on true
  where m.id = p_match_id
$$;

create or replace function public.list_active_invites(p_player_id uuid) returns json
language sql stable security definer set search_path=public,pg_temp as $$
  select json_build_object('serverNow', clock_timestamp(), 'invites', coalesce(
    (select json_agg(public.invite_json(i) order by i.sent_at) from public.match_invites i
      where i.player_id = p_player_id and public.invite_is_live(i)), '[]'::json))
$$;

create or replace function public.get_match_roster(p_match_id uuid) returns json
language sql stable security definer set search_path=public,pg_temp as $$
  select coalesce(json_agg(x.j order by x.first desc, x.at), '[]'::json) from (
    select true first, m.created_at at, json_build_object('name', p.name, 'isCaptain', true,
      'skillLevel', coalesce(pp.sport_skills->>m.sport, cp.skill_level), 'avatarUrl', pp.avatar_url) j
    from public.matches m join public.profiles p on p.id = m.captain_id
    left join public.player_profiles pp on pp.user_id = p.id left join public.captain_profiles cp on cp.user_id = p.id
    where m.id = p_match_id
    union all
    select false, mp.joined_at, json_build_object('name', p.name, 'isCaptain', false,
      'skillLevel', pp.sport_skills->>m.sport, 'avatarUrl', pp.avatar_url)
    from public.match_participants mp join public.matches m on m.id = mp.match_id
    join public.profiles p on p.id = mp.player_id left join public.player_profiles pp on pp.user_id = p.id
    where mp.match_id = p_match_id) x
$$;

create or replace function public.list_my_matches(p_user_id uuid) returns json
language sql stable security definer set search_path=public,pg_temp as $$
  select coalesce(json_agg(json_build_object('id', m.id, 'title', m.title, 'sport', m.sport, 'venueName', m.venue_name, 'area', m.area,
      'date', m.date, 'startTime', to_char(m.start_time, 'HH24:MI'), 'status', m.status, 'isCaptain', m.captain_id = p_user_id,
      'started', public.match_starts_at(m) <= clock_timestamp()) order by m.date desc, m.start_time desc), '[]'::json)
  from public.matches m
  where m.captain_id = p_user_id or exists (select 1 from public.match_participants where match_id = m.id and player_id = p_user_id)
$$;

-- ---------------------------------------------------------------------------
-- 7. Only the backend may call any of these
-- ---------------------------------------------------------------------------
do $$ declare f record; begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('match_starts_at','match_failure','match_closed_reason','invite_is_live','invite_json',
      'is_active_account','add_match_player','expire_match_invites','send_match_invite','create_join_request','accept_join_request',
      'reject_join_request','open_match_invite','join_match_invite','decline_match_invite','leave_match','close_match',
      'update_match_recruitment','list_match_requests','get_match_state','list_active_invites','get_match_roster','list_my_matches')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
