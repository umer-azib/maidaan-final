begin;

-- Serialize join submissions with match acceptance and create the request plus
-- captain notification in one transaction. The backend remains responsible for
-- authenticating the player; this RPC repeats domain checks at the write boundary.
create or replace function public.create_join_request(
  p_match_id uuid,
  p_player_id uuid,
  p_message text
)
returns json
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m public.matches;
  request_row public.join_requests;
  player_name text;
begin
  if p_message is not null and char_length(p_message) > 300 then
    return json_build_object('success', false, 'code', 'INVALID_MESSAGE', 'error', 'Message cannot exceed 300 characters.');
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = p_player_id and p.account_status = 'ACTIVE'
  ) or not exists (
    select 1 from public.user_roles r
    where r.user_id = p_player_id and r.role = 'PLAYER' and r.status = 'ACTIVE'
  ) then
    return json_build_object('success', false, 'code', 'PLAYER_UNAVAILABLE', 'error', 'An active player account is required.');
  end if;

  select * into m from public.matches where id = p_match_id for update;
  if not found then
    return json_build_object('success', false, 'code', 'NOT_FOUND', 'error', 'Match fixture not found.');
  end if;
  if m.captain_id = p_player_id then
    return json_build_object('success', false, 'code', 'SELF_REQUEST', 'error', 'You cannot request to join your own match.');
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = m.captain_id and p.account_status = 'ACTIVE'
  ) or not exists (
    select 1 from public.user_roles r
    where r.user_id = m.captain_id and r.role = 'TEAM_CAPTAIN' and r.status = 'ACTIVE'
  ) then
    return json_build_object('success', false, 'code', 'MATCH_UNAVAILABLE', 'error', 'This match is currently unavailable.');
  end if;
  if m.status = 'FULL' or m.open_slots <= 0 then
    return json_build_object('success', false, 'code', 'MATCH_FULL', 'error', 'Match is already full.');
  end if;
  if m.status not in ('OPEN', 'UPCOMING') or (m.date + m.start_time) at time zone 'Asia/Karachi' <= now() then
    return json_build_object('success', false, 'code', 'MATCH_CLOSED', 'error', 'This match is no longer accepting join requests.');
  end if;
  if exists (
    select 1 from public.match_participants p
    where p.match_id = p_match_id and p.player_id = p_player_id
  ) then
    return json_build_object('success', false, 'code', 'ALREADY_PARTICIPANT', 'error', 'You are already a confirmed participant in this match.');
  end if;
  if exists (
    select 1 from public.join_requests r
    where r.match_id = p_match_id and r.player_id = p_player_id
  ) then
    return json_build_object('success', false, 'code', 'DUPLICATE_REQUEST', 'error', 'You already submitted a request for this match.');
  end if;

  insert into public.join_requests(match_id, player_id, status, message)
  values (p_match_id, p_player_id, 'PENDING', nullif(trim(p_message), ''))
  returning * into request_row;

  select p.name into player_name from public.profiles p where p.id = p_player_id;
  insert into public.notifications(user_id, type, title, message, match_id, join_request_id)
  values (
    m.captain_id,
    'JOIN_REQUEST_RECEIVED',
    'NEW JOIN REQUEST',
    coalesce(player_name, 'A player') || ' requested a slot for ' || m.title || '.',
    m.id,
    request_row.id
  );

  return json_build_object(
    'success', true,
    'request', json_build_object(
      'id', request_row.id,
      'matchId', request_row.match_id,
      'playerId', request_row.player_id,
      'status', request_row.status,
      'message', request_row.message,
      'createdAt', request_row.created_at,
      'updatedAt', request_row.updated_at
    )
  );
end;
$$;

revoke all on function public.create_join_request(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.create_join_request(uuid, uuid, text) to service_role;

commit;
