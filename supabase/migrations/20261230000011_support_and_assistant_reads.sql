-- Contact support, and the two read-only lookups the AI Coach uses. Nothing existing is changed or removed.
begin;

-- ---------------------------------------------------------------------------
-- 1. Support queries
-- ---------------------------------------------------------------------------
create table if not exists public.support_queries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  -- The sender's roles when it was sent, for the admin's filter.
  roles text[] not null,
  type text not null check (type in ('PROBLEM','SUGGESTION','QUESTION','BOOKING_VENUE')),
  subject text not null check (char_length(btrim(subject)) between 3 and 120),
  message text not null check (char_length(btrim(message)) between 10 and 2000),
  -- A file in the private support-screenshots bucket.
  screenshot_path text,
  status text not null default 'NEW' check (status in ('NEW','IN_PROGRESS','RESOLVED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists support_queries_user on public.support_queries(user_id, created_at desc);
create index if not exists support_queries_status on public.support_queries(status, created_at desc);

create table if not exists public.support_replies (
  id uuid primary key default gen_random_uuid(),
  query_id uuid not null references public.support_queries(id) on delete cascade,
  admin_id uuid references public.profiles(id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists support_replies_query on public.support_replies(query_id, created_at);

alter table public.support_queries enable row level security;
alter table public.support_replies enable row level security;
revoke all on public.support_queries, public.support_replies from public, anon, authenticated;
grant select, insert, update, delete on public.support_queries, public.support_replies to service_role;

-- Private: files are only reachable through short-lived links made by the backend.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('support-screenshots', 'support-screenshots', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

alter table public.notifications add column if not exists support_query_id uuid references public.support_queries(id) on delete cascade;
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'JOIN_REQUEST_RECEIVED','JOIN_REQUEST_ACCEPTED','JOIN_REQUEST_REJECTED',
  'MATCH_INVITE','MATCH_INVITE_JOINED','MATCH_INVITE_DECLINED','MATCH_INVITE_EXPIRED',
  'MATCH_PLAYER_LEFT','MATCH_CANCELLED','MATCH_COMPLETED',
  'CHAT_MESSAGE','BOOKING_CREATED','BOOKING_CONFIRMED','BOOKING_CANCELLED',
  'VENUE_APPROVED','VENUE_REJECTED','VENUE_CHANGES_NEEDED','CAPTAIN_ACCESS',
  'SUPPORT_QUERY','SUPPORT_REPLY'));

-- The same as before, plus supportQueryId.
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
        'venueId', x.venue_id, 'supportQueryId', x.support_query_id, 'messageCount', x.message_count, 'isRead', x.is_read, 'createdAt', x.created_at) order by x.created_at desc)
      from (select * from public.notifications where user_id = p_user_id and not is_read order by created_at desc limit 10) x), '[]'::json))
$$;

-- Why this person cannot send a query right now. Null when they can.
create or replace function public.support_refusal(p_user uuid, p_subject text, p_message text) returns json
language sql stable security definer set search_path=public,pg_temp as $$
  select case
    when not (public.is_active_account(p_user, 'PLAYER') or public.is_active_account(p_user, 'TEAM_CAPTAIN') or public.is_active_account(p_user, 'HUB_OWNER'))
      then public.match_failure('FORBIDDEN', 'Only players, captains and venue owners can contact support.')
    when exists (select 1 from public.support_queries where user_id = p_user and status <> 'RESOLVED'
        and lower(btrim(subject)) = lower(btrim(p_subject)) and lower(btrim(message)) = lower(btrim(p_message)))
      then public.match_failure('SUPPORT_DUPLICATE', 'You already sent this. See My queries for its status.')
    when (select count(*) from public.support_queries where user_id = p_user and created_at > now() - interval '1 hour') >= 3
      or (select count(*) from public.support_queries where user_id = p_user and created_at > now() - interval '1 day') >= 10
      then public.match_failure('SUPPORT_LIMIT', 'You have sent several queries. Please wait an hour and try again.')
  end
$$;

create or replace function public.create_support_query(p_user uuid, p_type text, p_subject text, p_message text, p_screenshot text) returns json
language plpgsql security definer set search_path=public,pg_temp as $$
declare refusal json; q public.support_queries; who text; admins uuid[];
begin
  -- Two taps at the same time are counted one after the other.
  perform pg_advisory_xact_lock(hashtextextended('support:' || p_user, 0));
  refusal := public.support_refusal(p_user, p_subject, p_message);
  if refusal is not null then return refusal; end if;
  select name into who from public.profiles where id = p_user;
  insert into public.support_queries(user_id, roles, type, subject, message, screenshot_path)
    values (p_user, array(select role from public.user_roles where user_id = p_user and status = 'ACTIVE' and role <> 'ADMIN' order by role),
      p_type, btrim(p_subject), btrim(p_message), p_screenshot) returning * into q;
  with sent as (
    insert into public.notifications(user_id, type, title, message, support_query_id)
      select r.user_id, 'SUPPORT_QUERY', 'NEW SUPPORT QUERY', left(who || ': ' || q.subject, 200), q.id
      from public.user_roles r where r.role = 'ADMIN' and r.user_id <> p_user and public.is_active_account(r.user_id, 'ADMIN') returning user_id)
  select array_agg(user_id) into admins from sent;
  return json_build_object('success', true, 'id', q.id, 'adminIds', coalesce(to_json(admins), '[]'::json));
end $$;

-- An admin replies, changes the status, or both. A reply to a new query moves it to In progress.
create or replace function public.answer_support_query(p_admin uuid, p_query uuid, p_status text, p_reply text) returns json
language plpgsql security definer set search_path=public,pg_temp as $$
declare q public.support_queries; body text := nullif(btrim(p_reply), '');
begin
  if not public.is_active_account(p_admin, 'ADMIN') then return public.match_failure('FORBIDDEN', 'Only an admin can answer support queries.'); end if;
  select * into q from public.support_queries where id = p_query for update;
  if not found then return public.match_failure('NOT_FOUND', 'Query not found.'); end if;
  update public.support_queries set updated_at = now(),
      status = coalesce(p_status, case when body is not null and q.status = 'NEW' then 'IN_PROGRESS' else q.status end) where id = q.id;
  if body is not null then
    insert into public.support_replies(query_id, admin_id, body) values (q.id, p_admin, body);
    insert into public.notifications(user_id, type, title, message, support_query_id)
      values (q.user_id, 'SUPPORT_REPLY', 'SUPPORT REPLIED', left(q.subject || ': ' || body, 200), q.id);
  end if;
  return json_build_object('success', true, 'userId', q.user_id);
end $$;

-- A person's own queries, or every query for an admin.
create or replace function public.list_support_queries(p_viewer uuid, p_inbox boolean, p_type text, p_role text, p_status text) returns json
language sql stable security definer set search_path=public,pg_temp as $$
  select coalesce(json_agg(json_build_object('id', q.id, 'type', q.type, 'subject', q.subject, 'status', q.status, 'createdAt', q.created_at, 'updatedAt', q.updated_at,
      'hasScreenshot', q.screenshot_path is not null, 'replyCount', q.replies, 'roles', q.roles,
      'senderName', case when p_inbox then q.name end) order by q.created_at desc), '[]'::json)
  from (select s.*, p.name, (select count(*)::int from public.support_replies where query_id = s.id) replies
    from public.support_queries s join public.profiles p on p.id = s.user_id
    where case when p_inbox then public.is_active_account(p_viewer, 'ADMIN') else s.user_id = p_viewer end
      and (p_type is null or s.type = p_type) and (p_role is null or p_role = any(s.roles)) and (p_status is null or s.status = p_status)
    order by s.created_at desc limit 200) q
$$;

-- One query with its replies, for its sender or an admin. Null for everyone else.
create or replace function public.get_support_query(p_viewer uuid, p_query uuid) returns json
language sql stable security definer set search_path=public,pg_temp as $$
  select json_build_object('id', q.id, 'type', q.type, 'subject', q.subject, 'message', q.message, 'status', q.status, 'roles', q.roles,
    'createdAt', q.created_at, 'updatedAt', q.updated_at, 'screenshotPath', q.screenshot_path, 'isMine', q.user_id = p_viewer,
    'senderName', (select name from public.profiles where id = q.user_id),
    'replies', (select coalesce(json_agg(json_build_object('id', r.id, 'body', r.body, 'createdAt', r.created_at) order by r.created_at), '[]'::json)
      from public.support_replies r where r.query_id = q.id))
  from public.support_queries q
  where q.id = p_query and (q.user_id = p_viewer or public.is_active_account(p_viewer, 'ADMIN'))
$$;

-- ---------------------------------------------------------------------------
-- 2. Read-only lookups for the AI Coach and the assistant
-- ---------------------------------------------------------------------------
-- Bookings a person made (CUSTOMER), or bookings at venues they own (OWNER). No customer, contact or payment details.
create or replace function public.assistant_bookings(p_user uuid, p_scope text, p_when text, p_from date, p_to date) returns json
language sql stable security definer set search_path=public,pg_temp as $$
  with found as (
    select b.id, b.venue_name, c.name court, c.sport, b.starts_at, b.ends_at, b.total_minor / 100.0 total, b.status, h.user_id venue_id,
      case when b.status in ('CANCELLED','EXPIRED') or b.ends_at <= clock_timestamp() or not public.booking_is_active(b) then 'PAST'
           when b.starts_at <= clock_timestamp() then 'CURRENT' else 'UPCOMING' end stage
    from public.venue_bookings b join public.hub_courts c on c.id = b.court_id join public.hub_owner_profiles h on h.user_id = c.hub_owner_id
    where case p_scope
        when 'CUSTOMER' then b.customer_id = p_user
        when 'OWNER' then b.owner_id = p_user and h.owner_id = p_user and public.is_active_account(p_user, 'HUB_OWNER')
        else false end
      and (p_from is null or (b.starts_at at time zone 'Asia/Karachi')::date >= p_from)
      and (p_to is null or (b.starts_at at time zone 'Asia/Karachi')::date <= p_to)),
  chosen as (select * from found where case p_when when 'ALL' then true when 'ACTIVE' then stage <> 'PAST' else stage = p_when end)
  select json_build_object('total', (select count(*)::int from chosen), 'bookings', coalesce((select json_agg(json_build_object(
      'id', x.id, 'venueName', x.venue_name, 'courtName', x.court, 'sport', x.sport, 'startsAt', x.starts_at, 'endsAt', x.ends_at,
      'total', x.total, 'stage', x.stage,
      'status', case when x.stage = 'PAST' and x.status = 'PAYMENT_PENDING' then 'EXPIRED' else x.status end) order by x.stage = 'PAST', x.near)
    from (select *, abs(extract(epoch from starts_at - clock_timestamp())) near from chosen order by stage = 'PAST', near limit 10) x), '[]'::json))
$$;

-- Every free hour for one sport over at most eight days, grouped by court and day. The same slots the calendar offers.
create or replace function public.find_free_slots(p_user uuid, p_sport text, p_from date, p_to date) returns json
language sql stable security definer set search_path=public,pg_temp as $$
  select coalesce(json_agg(json_build_object('venueId', h.user_id, 'venueName', h.hub_name, 'location', h.location, 'areaId', h.area_id, 'subAreaId', h.sub_area_id,
      'isDemo', h.is_demo, 'courtId', c.id, 'courtName', c.name, 'date', d.on_day, 'slots', s.free) order by d.on_day, h.hub_name, c.name), '[]'::json)
  from public.hub_owner_profiles h
  cross join lateral (select day::date on_day from generate_series(greatest(p_from, public.pakistan_today())::timestamp,
    least(p_to, p_from + 7, public.pakistan_today() + 60)::timestamp, interval '1 day') day) d
  cross join lateral (select z.court_id, json_agg(json_build_array(z.starts_at, z.price) order by z.starts_at) free
    from public.venue_day_slots(h.user_id, d.on_day) z where z.booking_id is null and not z.is_closed and z.starts_at > clock_timestamp() group by z.court_id) s
  join public.hub_courts c on c.id = s.court_id
  where h.owner_id <> p_user and public.venue_is_public(h.user_id) and c.sport = p_sport and c.approval_status = 'APPROVED' and c.status <> 'UNAVAILABLE'
    and exists (select 1 from public.hub_courts where hub_owner_id = h.user_id and sport = p_sport)
$$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('get_inbox','support_refusal','create_support_query','answer_support_query','list_support_queries','get_support_query',
      'assistant_bookings','find_free_slots')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
