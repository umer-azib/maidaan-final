-- Venue calendar. Slots come from each venue's weekly opening hours, so any future day works
-- without stored rows. hub_slots keeps the owner's own extra slots and the slots people book.
-- All days and hours are Pakistan time.
begin;

create table if not exists public.venue_opening_hours (
  venue_id uuid not null references public.hub_owner_profiles(user_id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6), -- 0 is Sunday
  is_open boolean not null default true,
  opens time not null default '07:00',
  closes time not null default '23:00', -- 24:00 means midnight
  primary key (venue_id, weekday),
  check (closes > opens)
);
create table if not exists public.venue_closed_dates (
  venue_id uuid not null references public.hub_owner_profiles(user_id) on delete cascade,
  closed_on date not null,
  reason text not null default '' check (length(reason) <= 100),
  primary key (venue_id, closed_on)
);
alter table public.venue_opening_hours enable row level security;
alter table public.venue_closed_dates enable row level security;
revoke all on public.venue_opening_hours, public.venue_closed_dates from public, anon, authenticated;
grant select, insert, update, delete on public.venue_opening_hours, public.venue_closed_dates to service_role;

alter table public.hub_courts
  add column if not exists slot_minutes integer not null default 60 check (slot_minutes between 30 and 240),
  add column if not exists slot_price numeric(10,2) check (slot_price > 0 and slot_price <= 1000000);
-- True for a slot made from the opening hours when someone booked it.
alter table public.hub_slots add column if not exists is_generated boolean not null default false;
alter table public.matches add column if not exists booking_id uuid references public.venue_bookings(id) on delete set null;
create unique index if not exists uq_matches_live_booking on public.matches(booking_id) where status in ('OPEN','UPCOMING','FULL');
create index if not exists venue_bookings_slot on public.venue_bookings(slot_id);

-- Courts that already have slots keep that length and price.
update public.hub_courts c set
  slot_minutes = case when s.minutes between 30 and 240 then s.minutes else c.slot_minutes end,
  slot_price = case when s.price > 0 then s.price else c.slot_price end
from (select distinct on (court_id) court_id, price, round(extract(epoch from ends_at - starts_at) / 60)::int minutes
      from public.hub_slots order by court_id, starts_at desc) s
where s.court_id = c.id and c.slot_price is null;

create or replace function public.add_default_opening_hours() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  insert into public.venue_opening_hours(venue_id, weekday) select new.user_id, d from generate_series(0, 6) d on conflict do nothing;
  return null;
end $$;
drop trigger if exists add_default_opening_hours on public.hub_owner_profiles;
create trigger add_default_opening_hours after insert on public.hub_owner_profiles
for each row execute function public.add_default_opening_hours();
insert into public.venue_opening_hours(venue_id, weekday)
  select h.user_id, d from public.hub_owner_profiles h cross join generate_series(0, 6) d on conflict do nothing;

create or replace function public.pakistan_today() returns date
language sql stable set search_path=public,pg_temp as $$ select (clock_timestamp() at time zone 'Asia/Karachi')::date $$;

create or replace function public.booking_is_active(b public.venue_bookings) returns boolean
language sql stable set search_path=public,pg_temp as $$
  select b.status = 'CONFIRMED' or (b.status = 'PAYMENT_PENDING' and b.hold_expires_at > clock_timestamp())
$$;

-- Every slot of a venue on one day. The owner's own slots and booked slots come first;
-- slots from the opening hours fill the time that is left.
create or replace function public.venue_day_slots(p_venue uuid, p_date date)
returns table(court_id uuid, starts_at timestamptz, ends_at timestamptz, price numeric, slot_id uuid, is_generated boolean, booking_id uuid, is_closed boolean)
language sql stable set search_path=public,pg_temp as $$
  with day as (
    select exists (select 1 from public.venue_closed_dates where venue_id = p_venue and closed_on = p_date) shut,
           p_date::timestamp at time zone 'Asia/Karachi' starts, (p_date + 1)::timestamp at time zone 'Asia/Karachi' ends),
  saved as (
    select s.*, b.id booked, s.status = 'UNAVAILABLE' or c.status = 'UNAVAILABLE' off
    from public.hub_courts c cross join day join public.hub_slots s on s.court_id = c.id and s.starts_at < day.ends and s.ends_at > day.starts
    left join public.venue_bookings b on b.slot_id = s.id and public.booking_is_active(b)
    where c.hub_owner_id = p_venue and (not s.is_generated or b.id is not null)),
  hourly as (
    select c.id court, c.slot_price, c.status = 'UNAVAILABLE' off,
      (p_date + h.opens + make_interval(mins => n * c.slot_minutes)) at time zone 'Asia/Karachi' s,
      (p_date + h.opens + make_interval(mins => (n + 1) * c.slot_minutes)) at time zone 'Asia/Karachi' e
    from public.hub_courts c
    join public.venue_opening_hours h on h.venue_id = c.hub_owner_id and h.weekday = extract(dow from p_date) and h.is_open
    cross join lateral generate_series(0, floor(extract(epoch from h.closes - h.opens) / 60 / c.slot_minutes)::int - 1) n
    where c.hub_owner_id = p_venue and c.slot_price is not null)
  select v.court_id, v.starts_at, v.ends_at, v.price, v.id, v.is_generated, v.booked, v.booked is null and (v.off or day.shut)
    from saved v cross join day where v.starts_at >= day.starts
  union all
  select g.court, g.s, g.e, g.slot_price, null, true, null, g.off or day.shut from hourly g cross join day
    where not exists (select 1 from saved v where v.court_id = g.court and v.starts_at < g.e and v.ends_at > g.s)
$$;

create or replace function public.venue_is_public(p_venue uuid) returns boolean
language sql stable set search_path=public,pg_temp as $$
  select exists (select 1 from public.hub_owner_profiles h where h.user_id = p_venue and h.is_verified and public.is_active_account(h.owner_id, 'HUB_OWNER'))
$$;

-- One day of a venue, as the viewer may see it. Only the owner learns who booked.
create or replace function public.get_venue_calendar(p_venue uuid, p_date date, p_viewer uuid) returns json
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare owns boolean; today date := public.pakistan_today(); wanted date := coalesce(p_date, public.pakistan_today()); hours public.venue_opening_hours; closed public.venue_closed_dates;
begin
  select h.owner_id = p_viewer into owns from public.hub_owner_profiles h where h.user_id = p_venue;
  if owns is null or not (owns or public.venue_is_public(p_venue)) then return public.match_failure('NOT_FOUND', 'Venue not found.'); end if;
  if wanted < today or wanted > today + 60 then return public.match_failure('DATE_OUT_OF_RANGE', 'Choose a date from today up to 60 days ahead.'); end if;
  select * into hours from public.venue_opening_hours where venue_id = p_venue and weekday = extract(dow from wanted);
  select * into closed from public.venue_closed_dates where venue_id = p_venue and closed_on = wanted;
  return json_build_object('success', true, 'date', wanted, 'today', today, 'lastDate', today + 60, 'serverNow', clock_timestamp(), 'isOwner', owns,
    'isOpen', coalesce(hours.is_open, false) and closed.closed_on is null, 'closedReason', closed.reason,
    'opens', to_char(hours.opens, 'HH24:MI'), 'closes', case when hours.closes = '24:00' then '24:00' else to_char(hours.closes, 'HH24:MI') end,
    'courts', (select coalesce(json_agg(json_build_object('id', c.id, 'name', c.name, 'areaName', c.area_name, 'sport', c.sport, 'hasPrice', c.slot_price is not null,
      'slots', (select coalesce(json_agg(json_build_object(
          'startsAt', s.starts_at, 'endsAt', s.ends_at, 'price', s.price,
          'state', case when s.starts_at <= clock_timestamp() then 'PASSED'
                        when s.booking_id is not null then case when m.id is null then 'BOOKED' when m.open_slots > 0 then 'OPEN_MATCH' else 'MATCH_FULL' end
                        when s.is_closed then 'CLOSED' else 'AVAILABLE' end,
          'matchId', m.id, 'spotsLeft', m.open_slots, 'isMine', coalesce(b.customer_id = p_viewer, false),
          'bookingId', case when owns or b.customer_id = p_viewer then b.id end,
          'customerName', case when owns then (select name from public.profiles where id = b.customer_id) end) order by s.starts_at), '[]'::json)
        from public.venue_day_slots(p_venue, wanted) s
        left join public.venue_bookings b on b.id = s.booking_id
        left join public.matches m on m.booking_id = b.id and m.status in ('OPEN','UPCOMING','FULL')
          and exists (select 1 from public.profiles where id = m.captain_id and account_status = 'ACTIVE')
        where s.court_id = c.id)) order by c.name), '[]'::json)
      from public.hub_courts c where c.hub_owner_id = p_venue and (owns or c.status <> 'UNAVAILABLE')));
end $$;

create or replace function public.get_venue_schedule(p_venue uuid) returns json
language sql stable security definer set search_path=public,pg_temp as $$
  select json_build_object('today', public.pakistan_today(),
    'hours', (select coalesce(json_agg(json_build_object('weekday', weekday, 'isOpen', is_open, 'opens', to_char(opens, 'HH24:MI'),
        'closes', case when closes = '24:00' then '24:00' else to_char(closes, 'HH24:MI') end) order by weekday), '[]'::json)
      from public.venue_opening_hours where venue_id = p_venue),
    'closedDates', (select coalesce(json_agg(json_build_object('date', closed_on, 'reason', reason) order by closed_on), '[]'::json)
      from public.venue_closed_dates where venue_id = p_venue and closed_on >= public.pakistan_today()),
    'courts', (select coalesce(json_agg(json_build_object('id', id, 'name', name, 'sport', sport, 'slotMinutes', slot_minutes, 'price', slot_price) order by name), '[]'::json)
      from public.hub_courts where hub_owner_id = p_venue))
$$;

-- Why an existing booking no longer matches the schedule. Null when it still fits.
create or replace function public.booking_conflict(b public.venue_bookings) returns text
language sql stable set search_path=public,pg_temp as $$
  select case
    when exists (select 1 from public.venue_closed_dates where venue_id = c.hub_owner_id and closed_on = t.s::date) then 'CLOSED_DATE'
    when h.weekday is null or not h.is_open then 'CLOSED_DAY'
    when t.s < t.s::date + h.opens or t.e > t.s::date + h.closes then 'OUTSIDE_HOURS'
    when s.is_generated and (t.e - t.s <> make_interval(mins => c.slot_minutes)
      or mod((extract(epoch from t.s - (t.s::date + h.opens)) / 60)::int, c.slot_minutes) <> 0) then 'SLOT_LENGTH'
  end
  from public.hub_slots s join public.hub_courts c on c.id = s.court_id
  cross join lateral (select b.starts_at at time zone 'Asia/Karachi' s, b.ends_at at time zone 'Asia/Karachi' e) t
  left join public.venue_opening_hours h on h.venue_id = c.hub_owner_id and h.weekday = extract(dow from t.s)
  where s.id = b.slot_id
$$;

-- Saves the whole schedule, or returns the bookings it would clash with. Bookings are never changed here.
create or replace function public.save_venue_schedule(p_venue uuid, p_hours jsonb, p_courts jsonb, p_closed jsonb, p_confirm boolean) returns json
language plpgsql security definer set search_path=public,pg_temp as $$
declare before jsonb; clashes json;
begin
  -- Booking a slot locks its court too, so nobody can book halfway through this change.
  perform 1 from public.hub_courts where hub_owner_id = p_venue order by id for update;
  if (select count(*) from jsonb_array_elements(p_courts) x where not exists
      (select 1 from public.hub_courts where hub_owner_id = p_venue and id = (x->>'id')::uuid)) > 0 then
    return public.match_failure('NOT_FOUND', 'Playing space not found.');
  end if;
  select coalesce(jsonb_object_agg(b.id, public.booking_conflict(b)), '{}') into before
    from public.venue_bookings b join public.hub_slots s on s.id = b.slot_id join public.hub_courts c on c.id = s.court_id
    where c.hub_owner_id = p_venue and b.starts_at > clock_timestamp() and public.booking_is_active(b);
  begin
    insert into public.venue_opening_hours(venue_id, weekday, is_open, opens, closes)
      select p_venue, (x->>'weekday')::smallint, (x->>'isOpen')::boolean, (x->>'opens')::time, (x->>'closes')::time from jsonb_array_elements(p_hours) x
      on conflict (venue_id, weekday) do update set is_open = excluded.is_open, opens = excluded.opens, closes = excluded.closes;
    update public.hub_courts c set slot_minutes = (x->>'slotMinutes')::int, slot_price = (x->>'price')::numeric, updated_at = now()
      from jsonb_array_elements(p_courts) x where c.id = (x->>'id')::uuid and c.hub_owner_id = p_venue;
    delete from public.venue_closed_dates where venue_id = p_venue and closed_on >= public.pakistan_today();
    insert into public.venue_closed_dates(venue_id, closed_on, reason)
      select p_venue, (x->>'date')::date, coalesce(x->>'reason', '') from jsonb_array_elements(p_closed) x on conflict do nothing;
    select json_agg(json_build_object('bookingId', b.id, 'courtName', c.name, 'startsAt', b.starts_at, 'endsAt', b.ends_at,
        'customerName', p.name, 'reason', public.booking_conflict(b)) order by b.starts_at) into clashes
      from public.venue_bookings b join public.hub_slots s on s.id = b.slot_id join public.hub_courts c on c.id = s.court_id
      join public.profiles p on p.id = b.customer_id
      where c.hub_owner_id = p_venue and before ? b.id::text and public.booking_conflict(b) is distinct from before->>b.id::text
        and public.booking_conflict(b) is not null;
    -- Raising undoes the changes above; the owner confirms first.
    if clashes is not null and not coalesce(p_confirm, false) then raise exception using errcode = 'MD001', message = clashes::text; end if;
  exception when sqlstate 'MD001' then
    return json_build_object('success', false, 'code', 'SCHEDULE_CONFLICT', 'error', 'Some bookings do not fit the new schedule.', 'conflicts', sqlerrm::json);
  end;
  return json_build_object('success', true, 'keptBookings', coalesce(json_array_length(clashes), 0));
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('add_default_opening_hours','pakistan_today','booking_is_active','venue_day_slots','venue_is_public',
      'get_venue_calendar','get_venue_schedule','booking_conflict','save_venue_schedule')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
