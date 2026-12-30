-- One-hour slots that start on the hour, bookings of several hours in a row, closing after midnight and hours per court.
-- A day belongs to the evening it opens on: with hours 18:00 to 02:00, the 1 AM slot is listed under the day before.
begin;

-- Closing at or before the opening time means the next day. 24:00 still means midnight.
do $$ declare c record; begin
  for c in select conname from pg_constraint where conrelid = 'public.venue_opening_hours'::regclass and contype = 'c' and pg_get_constraintdef(oid) ~ 'closes > opens' loop
    execute format('alter table public.venue_opening_hours drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.venue_opening_hours drop constraint if exists venue_opening_hours_differ;
alter table public.venue_opening_hours add constraint venue_opening_hours_differ check (closes <> opens);

-- Only courts with their own hours have rows here.
create table if not exists public.court_opening_hours (
  court_id uuid not null references public.hub_courts(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6), -- 0 is Sunday
  is_open boolean not null default true,
  opens time not null,
  closes time not null,
  primary key (court_id, weekday),
  check (closes <> opens)
);
alter table public.court_opening_hours enable row level security;
revoke all on public.court_opening_hours from public, anon, authenticated;
grant select, insert, update, delete on public.court_opening_hours to service_role;

-- Prices are per hour now. A price for a longer slot becomes its hourly rate, to the nearest Rs 50.
update public.hub_courts set slot_price = greatest(round(slot_price * 60 / slot_minutes / 50) * 50, 50), slot_minutes = 60 where slot_minutes <> 60;

-- The database refuses two active bookings that overlap on one court.
alter table public.venue_bookings add column if not exists court_id uuid references public.hub_courts(id) on delete restrict;
update public.venue_bookings b set court_id = s.court_id from public.hub_slots s where s.id = b.slot_id and b.court_id is null;
alter table public.venue_bookings alter column court_id set not null;
create index if not exists venue_bookings_owner_start on public.venue_bookings(owner_id, starts_at);
alter table public.venue_bookings drop constraint if exists venue_bookings_no_overlap;
alter table public.venue_bookings add constraint venue_bookings_no_overlap exclude using gist (
  court_id with =, tstzrange(starts_at, ends_at, '[)') with &&) where (status in ('PAYMENT_PENDING','CONFIRMED'));

create or replace function public.set_booking_court() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  select court_id into new.court_id from public.hub_slots where id = new.slot_id;
  if not exists (select 1 from public.hub_courts where id = new.court_id and approval_status = 'APPROVED') then
    raise exception 'This court is not open for booking.' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists set_booking_court on public.venue_bookings;
create trigger set_booking_court before insert on public.venue_bookings
for each row execute function public.set_booking_court();

-- Old owner-made slots no longer decide the times, so they must not stand in the way of a booking.
alter table public.hub_slots drop constraint if exists hub_slots_no_overlap;
alter table public.hub_slots add constraint hub_slots_no_overlap exclude using gist (
  court_id with =, tstzrange(starts_at, ends_at, '[)') with &&) where (status = 'AVAILABLE' and not is_generated);

update public.matches m set duration_minutes = extract(epoch from b.ends_at - b.starts_at) / 60
  from public.venue_bookings b where b.id = m.booking_id and m.duration_minutes is null;

-- The hours of every open court on one day, in Pakistan time.
create or replace function public.court_sessions(p_venue uuid, p_date date) returns table(court_id uuid, opens_at timestamp, closes_at timestamp)
language sql stable set search_path=public,pg_temp as $$
  select c.id, p_date + h.opens, p_date + h.closes + case when h.closes < h.opens then interval '1 day' else interval '0' end
  from public.hub_courts c cross join lateral (
    select * from (
      select 1 n, is_open, opens, closes from public.court_opening_hours where court_id = c.id and weekday = extract(dow from p_date)
      union all select 2, is_open, opens, closes from public.venue_opening_hours where venue_id = p_venue and weekday = extract(dow from p_date)) x order by n limit 1) h
  where c.hub_owner_id = p_venue and h.is_open
$$;

-- Every one-hour slot of a venue on one day, with the booking that covers it.
-- A booking that no longer falls in the opening hours is listed with its own times.
drop function if exists public.venue_day_slots(uuid, date);
create or replace function public.venue_day_slots(p_venue uuid, p_date date)
returns table(court_id uuid, starts_at timestamptz, ends_at timestamptz, price numeric, booking_id uuid, is_closed boolean)
language sql stable set search_path=public,pg_temp as $$
  with hourly as (
    select c.id court, c.slot_price, t.hr at time zone 'Asia/Karachi' s, (t.hr + interval '1 hour') at time zone 'Asia/Karachi' e,
      c.status = 'UNAVAILABLE' or exists (select 1 from public.venue_closed_dates where venue_id = p_venue and closed_on = p_date) shut
    from public.court_sessions(p_venue, p_date) o join public.hub_courts c on c.id = o.court_id
    cross join lateral generate_series(date_trunc('hour', o.opens_at + interval '59 minutes'), o.closes_at - interval '1 hour', interval '1 hour') t(hr)
    where c.slot_price is not null),
  booked as (
    select b.* from public.venue_bookings b join public.hub_courts c on c.id = b.court_id
    where c.hub_owner_id = p_venue and public.booking_is_active(b)
      and b.starts_at < (p_date + 2)::timestamp at time zone 'Asia/Karachi' and b.ends_at > p_date::timestamp at time zone 'Asia/Karachi')
  select h.court, h.s, h.e, h.slot_price, b.id,
      b.id is null and (h.shut or exists (select 1 from public.hub_slots x where x.court_id = h.court and not x.is_generated and x.status = 'UNAVAILABLE' and x.starts_at < h.e and x.ends_at > h.s))
    from hourly h left join lateral (select id from booked where booked.court_id = h.court and booked.starts_at < h.e and booked.ends_at > h.s order by booked.starts_at limit 1) b on true
  union all
  select b.court_id, b.starts_at, b.ends_at, b.total_minor / 100.0, b.id, false from booked b
    where (b.starts_at at time zone 'Asia/Karachi')::date = p_date
      and not exists (select 1 from hourly h where h.court = b.court_id and h.s < b.ends_at and h.e > b.starts_at)
      and not exists (select 1 from public.court_sessions(p_venue, p_date - 1) y where y.court_id = b.court_id and y.closes_at > b.starts_at at time zone 'Asia/Karachi')
$$;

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
    'isOpen', closed.closed_on is null and exists (select 1 from public.court_sessions(p_venue, wanted)), 'closedReason', closed.reason,
    'opens', to_char(hours.opens, 'HH24:MI'), 'closes', case when hours.closes = '24:00' then '24:00' else to_char(hours.closes, 'HH24:MI') end,
    'courts', (select coalesce(json_agg(json_build_object('id', c.id, 'name', c.name, 'areaName', c.area_name, 'sport', c.sport, 'price', c.slot_price, 'hasPrice', c.slot_price is not null,
      'photoUrls', c.photo_urls, 'approvalStatus', case when owns then c.approval_status end,
      'slots', (select coalesce(json_agg(json_build_object(
          'startsAt', s.starts_at, 'endsAt', s.ends_at, 'price', s.price, 'nextDay', (s.starts_at at time zone 'Asia/Karachi')::date > wanted,
          'state', case when s.starts_at <= clock_timestamp() then 'PASSED'
                        when s.booking_id is not null then case when m.id is null then 'BOOKED' when m.open_slots > 0 then 'OPEN_MATCH' else 'MATCH_FULL' end
                        when s.is_closed then 'CLOSED' else 'AVAILABLE' end,
          'matchId', m.id, 'spotsLeft', m.open_slots, 'isMine', coalesce(b.customer_id = p_viewer, false),
          'bookingId', case when owns or b.customer_id = p_viewer then b.id end,
          'customerName', case when owns then (select name from public.profiles where id = b.customer_id) end) order by s.starts_at), '[]'::json)
        from (select distinct on (z.starts_at) z.* from (
            select 1 n, d.* from public.venue_day_slots(p_venue, wanted) d where d.court_id = c.id
            -- Just after midnight, last night's remaining slots can still be booked today.
            union all select 2, d.* from public.venue_day_slots(p_venue, today - 1) d where wanted = today and d.court_id = c.id and d.starts_at > clock_timestamp()) z
          order by z.starts_at, z.n) s
        left join public.venue_bookings b on b.id = s.booking_id
        left join public.matches m on m.booking_id = b.id and m.status in ('OPEN','UPCOMING','FULL')
          and exists (select 1 from public.profiles where id = m.captain_id and account_status = 'ACTIVE'))) order by c.name), '[]'::json)
      from public.hub_courts c where c.hub_owner_id = p_venue and (owns or (c.status <> 'UNAVAILABLE' and c.approval_status = 'APPROVED'))));
end $$;

create or replace function public.get_venue_schedule(p_venue uuid) returns json
language sql stable security definer set search_path=public,pg_temp as $$
  select json_build_object('today', public.pakistan_today(),
    'hours', (select coalesce(json_agg(json_build_object('weekday', weekday, 'isOpen', is_open, 'opens', to_char(opens, 'HH24:MI'),
        'closes', case when closes = '24:00' then '24:00' else to_char(closes, 'HH24:MI') end) order by weekday), '[]'::json)
      from public.venue_opening_hours where venue_id = p_venue),
    'closedDates', (select coalesce(json_agg(json_build_object('date', closed_on, 'reason', reason) order by closed_on), '[]'::json)
      from public.venue_closed_dates where venue_id = p_venue and closed_on >= public.pakistan_today()),
    'courts', (select coalesce(json_agg(json_build_object('id', c.id, 'name', c.name, 'sport', c.sport, 'price', c.slot_price,
        'hours', (select json_agg(json_build_object('weekday', weekday, 'isOpen', is_open, 'opens', to_char(opens, 'HH24:MI'),
          'closes', case when closes = '24:00' then '24:00' else to_char(closes, 'HH24:MI') end) order by weekday) from public.court_opening_hours where court_id = c.id)) order by c.name), '[]'::json)
      from public.hub_courts c where c.hub_owner_id = p_venue))
$$;

-- Why an existing booking no longer matches the schedule. Null when it still fits.
create or replace function public.booking_conflict(b public.venue_bookings) returns text
language sql stable set search_path=public,pg_temp as $$
  with t as (select b.starts_at at time zone 'Asia/Karachi' s, b.ends_at at time zone 'Asia/Karachi' e, (select hub_owner_id from public.hub_courts where id = b.court_id) venue),
  fits as (select d.on_day from t cross join lateral (values (t.s::date), (t.s::date - 1)) d(on_day)
    where exists (select 1 from public.court_sessions(t.venue, d.on_day) o where o.court_id = b.court_id and o.opens_at <= t.s and o.closes_at >= t.e))
  select case
    when exists (select 1 from fits where not exists (select 1 from public.venue_closed_dates where venue_id = t.venue and closed_on = fits.on_day)) then null
    when exists (select 1 from public.venue_closed_dates where venue_id = t.venue and (closed_on = t.s::date or closed_on in (select on_day from fits))) then 'CLOSED_DATE'
    when not exists (select 1 from public.court_sessions(t.venue, t.s::date) o where o.court_id = b.court_id) then 'CLOSED_DAY'
    else 'OUTSIDE_HOURS' end
  from t
$$;

-- Saves the opening hours of the venue and of courts with their own hours, or returns the bookings they clash with.
create or replace function public.save_venue_schedule(p_venue uuid, p_hours jsonb, p_courts jsonb, p_closed jsonb, p_confirm boolean) returns json
language plpgsql security definer set search_path=public,pg_temp as $$
declare before jsonb; clashes json;
begin
  -- Booking a slot locks its court too, so nobody can book halfway through this change.
  perform 1 from public.hub_courts where hub_owner_id = p_venue order by id for update;
  if exists (select 1 from jsonb_array_elements(p_courts) x where not exists (select 1 from public.hub_courts where hub_owner_id = p_venue and id = (x->>'id')::uuid)) then
    return public.match_failure('NOT_FOUND', 'Playing space not found.');
  end if;
  select coalesce(jsonb_object_agg(b.id, public.booking_conflict(b)), '{}') into before
    from public.venue_bookings b join public.hub_courts c on c.id = b.court_id
    where c.hub_owner_id = p_venue and b.starts_at > clock_timestamp() and public.booking_is_active(b);
  begin
    insert into public.venue_opening_hours(venue_id, weekday, is_open, opens, closes)
      select p_venue, (x->>'weekday')::smallint, (x->>'isOpen')::boolean, (x->>'opens')::time, (x->>'closes')::time from jsonb_array_elements(p_hours) x
      on conflict (venue_id, weekday) do update set is_open = excluded.is_open, opens = excluded.opens, closes = excluded.closes;
    delete from public.court_opening_hours where court_id in (select (x->>'id')::uuid from jsonb_array_elements(p_courts) x);
    insert into public.court_opening_hours(court_id, weekday, is_open, opens, closes)
      select (x->>'id')::uuid, (d->>'weekday')::smallint, (d->>'isOpen')::boolean, (d->>'opens')::time, (d->>'closes')::time
      from jsonb_array_elements(p_courts) x cross join lateral jsonb_array_elements(case when jsonb_typeof(x->'hours') = 'array' then x->'hours' else '[]' end) d;
    delete from public.venue_closed_dates where venue_id = p_venue and closed_on >= public.pakistan_today();
    insert into public.venue_closed_dates(venue_id, closed_on, reason)
      select p_venue, (x->>'date')::date, coalesce(x->>'reason', '') from jsonb_array_elements(p_closed) x on conflict do nothing;
    update public.hub_owner_profiles set hours_saved_at = now() where user_id = p_venue;
    select json_agg(json_build_object('bookingId', b.id, 'courtName', c.name, 'startsAt', b.starts_at, 'endsAt', b.ends_at,
        'customerName', p.name, 'reason', public.booking_conflict(b)) order by b.starts_at) into clashes
      from public.venue_bookings b join public.hub_courts c on c.id = b.court_id join public.profiles p on p.id = b.customer_id
      where c.hub_owner_id = p_venue and before ? b.id::text and public.booking_conflict(b) is distinct from before->>b.id::text
        and public.booking_conflict(b) is not null;
    -- Raising undoes the changes above; the owner confirms first.
    if clashes is not null and not coalesce(p_confirm, false) then raise exception using errcode = 'MD001', message = clashes::text; end if;
  exception when sqlstate 'MD001' then
    return json_build_object('success', false, 'code', 'SCHEDULE_CONFLICT', 'error', 'Some bookings do not fit the new schedule.', 'conflicts', sqlerrm::json);
  end;
  return json_build_object('success', true, 'keptBookings', coalesce(json_array_length(clashes), 0));
end $$;

create or replace function public.slot_label(b public.venue_bookings) returns text
language sql stable set search_path=public,pg_temp as $$
  select b.space_name || ' at ' || b.venue_name || ', ' || to_char(b.starts_at at time zone 'Asia/Karachi', 'Dy FMDD Mon, FMHH12:MI AM')
    || ' to ' || to_char(b.ends_at at time zone 'Asia/Karachi', 'FMHH12:MI AM')
$$;

-- Date, time, length, sport, venue and area always come from the booking.
create or replace function public.add_booking_match(b public.venue_bookings, p_match jsonb) returns uuid
language plpgsql set search_path=public,pg_temp as $$
declare new_id uuid;
begin
  insert into public.matches(captain_id, team_id, sport, title, format, date, start_time, duration_minutes, venue_name, area, area_id, sub_area_id, skill_level,
      total_capacity, open_slots, contribution_per_player, notes, status, schematic_x, schematic_y, booking_id)
    select b.customer_id, (select id from public.teams where captain_id = b.customer_id limit 1), c.sport, p_match->>'title', p_match->>'format',
      (b.starts_at at time zone 'Asia/Karachi')::date, (b.starts_at at time zone 'Asia/Karachi')::time, extract(epoch from b.ends_at - b.starts_at) / 60,
      b.venue_name, p_match->>'area', h.area_id, h.sub_area_id, p_match->>'skillLevel',
      (p_match->>'totalCapacity')::int, (p_match->>'openSlots')::int, (p_match->>'contributionPerPlayer')::numeric, p_match->>'notes',
      case when (p_match->>'openSlots')::int = 0 then 'FULL' else 'OPEN' end, 50, 50, b.id
    from public.hub_courts c join public.hub_owner_profiles h on h.user_id = c.hub_owner_id where c.id = b.court_id
    returning id into new_id;
  return new_id;
end $$;

-- Books one or more hours in a row on one court, all or none. The total is worked out here.
-- The court row is locked and venue_bookings_no_overlap is the last guard, so two people never get the same hour.
drop function if exists public.reserve_slot(uuid, uuid, timestamptz, numeric, jsonb);
create or replace function public.reserve_slots(p_user uuid, p_court uuid, p_starts timestamptz[], p_total numeric, p_match jsonb default null) returns json
language plpgsql security definer set search_path=public,pg_temp as $$
declare c public.hub_courts; h public.hub_owner_profiles; s record; b public.venue_bookings; slot uuid; match_id uuid; who text;
  starts timestamptz[]; hour_at timestamptz; hours int; total numeric := 0; today date := public.pakistan_today(); day date;
begin
  select p.name into who from public.profiles p where p.id = p_user and p.account_status = 'ACTIVE'
    and exists (select 1 from public.user_roles where user_id = p.id and status = 'ACTIVE');
  if who is null then return public.match_failure('FORBIDDEN', 'Your account cannot book right now.'); end if;
  if p_match is not null and not public.is_active_account(p_user, 'TEAM_CAPTAIN') then
    return public.match_failure('CAPTAIN_REQUIRED', 'Become a captain to create a match.');
  end if;
  select array_agg(x order by x) into starts from (select distinct unnest(p_starts) x) y where x is not null;
  hours := coalesce(cardinality(starts), 0);
  if hours = 0 or hours > 24 or hours <> cardinality(p_starts) then return public.match_failure('INVALID_SLOTS', 'Choose one or more slots.'); end if;
  if exists (select 1 from unnest(starts) x where x <> date_trunc('hour', x)) then
    return public.match_failure('INVALID_SLOTS', 'Slots start on the hour and last one hour.');
  end if;
  if starts[hours] <> starts[1] + make_interval(hours => hours - 1) then return public.match_failure('NOT_IN_A_ROW', 'Choose slots that follow each other on the same court.'); end if;
  select * into c from public.hub_courts where id = p_court for update;
  if not found or c.approval_status <> 'APPROVED' or c.status = 'UNAVAILABLE' or not public.venue_is_public(c.hub_owner_id) then return public.match_failure('NOT_FOUND', 'Venue not found.'); end if;
  select * into h from public.hub_owner_profiles where user_id = c.hub_owner_id;
  if h.owner_id = p_user then return public.match_failure('OWN_VENUE', 'You cannot book your own venue.'); end if;
  update public.venue_bookings set status = 'EXPIRED', updated_at = now() where court_id = c.id and status = 'PAYMENT_PENDING' and hold_expires_at <= clock_timestamp();
  foreach hour_at in array starts loop
    day := (hour_at at time zone 'Asia/Karachi')::date;
    if day < today or day > today + 61 then return public.match_failure('DATE_OUT_OF_RANGE', 'Choose a date from today up to 60 days ahead.'); end if;
    if hour_at <= clock_timestamp() then return public.match_failure('SLOT_PASSED', 'This time has passed. Please choose a later slot.'); end if;
    select x.* into s from (select d.on_day, z.* from (values (day), (day - 1)) d(on_day) cross join lateral public.venue_day_slots(c.hub_owner_id, d.on_day) z
        where d.on_day <= today + 60) x
      where x.court_id = c.id and (x.starts_at = hour_at or (x.booking_id is not null and x.starts_at < hour_at + interval '1 hour' and x.ends_at > hour_at))
      order by x.booking_id is null, x.is_closed, x.on_day desc limit 1;
    if not found then return public.match_failure('SLOT_GONE', 'The venue is not open at this time. Please choose another slot.'); end if;
    if s.booking_id is not null then return public.match_failure('SLOT_TAKEN', 'Someone just booked this time. Please choose another slot.'); end if;
    if s.is_closed then return public.match_failure('SLOT_CLOSED', 'This slot is closed. Please choose another one.'); end if;
    total := total + s.price;
  end loop;
  if total > 1000000 then return public.match_failure('INVALID_SLOTS', 'This booking is too large. Choose fewer slots.'); end if;
  if p_total is distinct from total then return public.match_failure('PRICE_CHANGED', 'The price changed. Please check it and try again.'); end if;
  begin
    insert into public.hub_slots(court_id, starts_at, ends_at, price, is_generated)
      values (c.id, starts[1], starts[hours] + interval '1 hour', total, true) returning id into slot;
    insert into public.venue_bookings(slot_id, customer_id, owner_id, venue_name, space_name, location, starts_at, ends_at, status, provider, payment_choice,
        total_minor, advance_minor, upfront_minor, cancel_before_hours, cancellation_refund, cancel_deadline, hold_expires_at)
      values (slot, p_user, h.owner_id, h.hub_name, concat_ws(' / ', nullif(c.area_name, ''), c.name), h.location, starts[1], starts[hours] + interval '1 hour', 'CONFIRMED', 'venue', 'FULL',
        (total * 100)::bigint, 0, 0, 0, 'FULL', starts[1], now()) returning * into b;
  exception when unique_violation or exclusion_violation then
    return public.match_failure('SLOT_TAKEN', 'Someone just booked this time. Please choose another slot.');
  end;
  insert into public.booking_audit_log(booking_id, actor_id, action) values (b.id, p_user, 'RESERVED');
  if p_match is not null then match_id := public.add_booking_match(b, p_match); end if;
  insert into public.notifications(user_id, type, title, message, booking_id, venue_id) values
    (b.owner_id, 'BOOKING_CREATED', 'NEW BOOKING', who || ' booked ' || public.slot_label(b) || '. Payment at the venue.', b.id, c.hub_owner_id),
    (p_user, 'BOOKING_CONFIRMED', 'BOOKING CONFIRMED', public.slot_label(b) || '. Pay at the venue.', b.id, c.hub_owner_id);
  return json_build_object('success', true, 'booking', to_json(b), 'matchId', match_id, 'venueId', c.hub_owner_id);
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('set_booking_court','court_sessions','venue_day_slots','get_venue_calendar','get_venue_schedule','booking_conflict',
      'save_venue_schedule','slot_label','add_booking_match','reserve_slots')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
