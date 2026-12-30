-- Unread counts and message notifications.
-- Each chat member remembers how far they have read. One notification row per person and
-- chat collects new messages, so ten messages do not become ten notifications.
begin;

alter table public.chat_room_members
  add column if not exists last_read_at timestamptz not null default now();

alter table public.notifications
  add column if not exists room_id uuid references public.chat_rooms(id) on delete cascade,
  add column if not exists booking_id uuid references public.venue_bookings(id) on delete cascade,
  add column if not exists venue_id uuid references public.hub_owner_profiles(user_id) on delete cascade,
  add column if not exists message_count integer not null default 1 check (message_count >= 1);
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'JOIN_REQUEST_RECEIVED','JOIN_REQUEST_ACCEPTED','JOIN_REQUEST_REJECTED',
  'MATCH_INVITE','MATCH_INVITE_JOINED','MATCH_INVITE_DECLINED','MATCH_INVITE_EXPIRED',
  'MATCH_PLAYER_LEFT','MATCH_CANCELLED','MATCH_COMPLETED',
  'CHAT_MESSAGE','BOOKING_CREATED','BOOKING_CONFIRMED','BOOKING_CANCELLED',
  'VENUE_APPROVED','VENUE_REJECTED','CAPTAIN_ACCESS'));
create unique index if not exists uq_notifications_chat on public.notifications(user_id, room_id) where type = 'CHAT_MESSAGE';
create index if not exists idx_chat_messages_room_created on public.chat_messages(room_id, created_at);

-- Server time orders messages, whatever clock the sender's machine has.
create or replace function public.stamp_chat_message() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
  new.created_at := clock_timestamp();
  return new;
end $$;
drop trigger if exists stamp_chat_message on public.chat_messages;
create trigger stamp_chat_message before insert on public.chat_messages
for each row execute function public.stamp_chat_message();

create or replace function public.notify_chat_message() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare sender text; match_title text;
begin
  select name into sender from public.profiles where id = new.sender_id;
  select m.title into match_title from public.chat_rooms r join public.matches m on m.id = r.match_id where r.id = new.room_id;
  -- The sender has read everything up to their own message.
  update public.chat_room_members set last_read_at = greatest(last_read_at, new.created_at)
    where room_id = new.room_id and user_id = new.sender_id;
  update public.notifications set is_read = true
    where user_id = new.sender_id and room_id = new.room_id and type = 'CHAT_MESSAGE' and not is_read;
  insert into public.notifications(user_id, type, title, message, room_id, created_at)
    select cm.user_id, 'CHAT_MESSAGE', coalesce(match_title, sender),
      left(case when match_title is null then new.body else sender || ': ' || new.body end, 160), new.room_id, new.created_at
    from public.chat_room_members cm where cm.room_id = new.room_id and cm.user_id <> new.sender_id
    order by cm.user_id
  on conflict (user_id, room_id) where type = 'CHAT_MESSAGE' do update set
    title = excluded.title, message = excluded.message, created_at = excluded.created_at, is_read = false,
    message_count = case when notifications.is_read then 1 else notifications.message_count + 1 end;
  return null;
end $$;
drop trigger if exists notify_chat_message on public.chat_messages;
create trigger notify_chat_message after insert on public.chat_messages
for each row execute function public.notify_chat_message();

-- Someone who leaves a chat no longer needs its alert.
create or replace function public.clear_chat_notification() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  delete from public.notifications where user_id = old.user_id and room_id = old.room_id and type = 'CHAT_MESSAGE';
  return null;
end $$;
drop trigger if exists clear_chat_notification on public.chat_room_members;
create trigger clear_chat_notification after delete on public.chat_room_members
for each row execute function public.clear_chat_notification();

create or replace function public.mark_chat_read(p_room_id uuid, p_user_id uuid) returns boolean
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  update public.chat_room_members set last_read_at = greatest(last_read_at,
      coalesce((select max(created_at) from public.chat_messages where room_id = p_room_id), last_read_at))
    where room_id = p_room_id and user_id = p_user_id;
  if not found then return false; end if;
  update public.notifications set is_read = true
    where user_id = p_user_id and room_id = p_room_id and type = 'CHAT_MESSAGE' and not is_read;
  return true;
end $$;

-- Every number the app shows, in one call.
create or replace function public.get_inbox(p_user_id uuid) returns json
language sql stable security definer set search_path=public,pg_temp as $$
  with rooms as (
    select cm.room_id, count(*)::int n from public.chat_room_members cm
    join public.chat_messages msg on msg.room_id = cm.room_id and msg.sender_id <> p_user_id and msg.created_at > cm.last_read_at
    where cm.user_id = p_user_id group by cm.room_id)
  select json_build_object(
    'unreadNotifications', (select count(*)::int from public.notifications where user_id = p_user_id and not is_read),
    'unreadMessages', coalesce((select sum(n)::int from rooms), 0),
    'rooms', coalesce((select json_object_agg(room_id, n) from rooms), '{}'::json),
    'recent', coalesce((select json_agg(json_build_object(
        'id', x.id, 'userId', x.user_id, 'type', x.type, 'title', x.title, 'message', x.message, 'matchId', x.match_id,
        'joinRequestId', x.join_request_id, 'inviteId', x.invite_id, 'roomId', x.room_id, 'bookingId', x.booking_id,
        'venueId', x.venue_id, 'messageCount', x.message_count, 'isRead', x.is_read, 'createdAt', x.created_at) order by x.created_at desc)
      from (select * from public.notifications where user_id = p_user_id and not is_read order by created_at desc limit 10) x), '[]'::json))
$$;

-- Tells the owner when an admin approves or declines a venue.
create or replace function public.notify_venue_review() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if new.status is distinct from old.status and new.status in ('APPROVED','REJECTED') then
    insert into public.notifications(user_id, type, title, message, venue_id)
      select h.owner_id, 'VENUE_' || new.status, case new.status when 'APPROVED' then 'VENUE APPROVED' else 'VENUE NOT APPROVED' end,
        case new.status when 'APPROVED' then h.hub_name || ' is approved. Players can now find it.'
          else h.hub_name || ' was not approved.' || coalesce(' Note: ' || nullif(trim(new.admin_note), ''), '') end, h.user_id
      from public.hub_owner_profiles h where h.user_id = new.hub_owner_id;
  end if;
  return null;
end $$;
drop trigger if exists notify_venue_review on public.hub_verification_requests;
create trigger notify_venue_review after update on public.hub_verification_requests
for each row execute function public.notify_venue_review();

do $$ declare f record; begin
  for f in select p.oid::regprocedure sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('stamp_chat_message','notify_chat_message','clear_chat_notification','notify_venue_review','mark_chat_read','get_inbox')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('mark_chat_read','get_inbox') then execute format('grant execute on function %s to service_role', f.sig); end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
