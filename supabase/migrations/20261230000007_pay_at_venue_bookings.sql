-- Booking a slot without online payment, and matches linked to a booked slot.
begin;

alter table public.venue_bookings drop constraint if exists venue_bookings_provider_check;
alter table public.venue_bookings drop constraint if exists venue_bookings_advance_minor_check;
alter table public.venue_bookings drop constraint if exists venue_bookings_upfront_minor_check;
alter table public.venue_bookings drop constraint if exists venue_bookings_payment_check;
alter table public.venue_bookings add constraint venue_bookings_provider_check check (provider in ('safepay','jazzcash','venue'));
-- "venue" means pay at the venue: nothing is due online. The other two still need an upfront payment.
alter table public.venue_bookings add constraint venue_bookings_payment_check check (
  case when provider = 'venue' then advance_minor = 0 and upfront_minor = 0 and paid_minor = 0 else advance_minor > 0 and upfront_minor > 0 end);

-- A slot made from the opening hours is free again once its booking ends.
create or replace function public.release_generated_slot() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if new.status in ('CANCELLED','EXPIRED') and old.status not in ('CANCELLED','EXPIRED') then
    update public.hub_slots set status = 'UNAVAILABLE', updated_at = now() where id = new.slot_id and is_generated;
  end if;
  return null;
end $$;
drop trigger if exists release_generated_slot on public.venue_bookings;
create trigger release_generated_slot after update on public.venue_bookings
for each row execute function public.release_generated_slot();

create or replace function public.slot_label(b public.venue_bookings) returns text
language sql stable set search_path=public,pg_temp as $$
  select b.space_name || ' at ' || b.venue_name || ', ' || to_char(b.starts_at at time zone 'Asia/Karachi', 'Dy FMDD Mon, FMHH12:MI AM')
$$;

-- Creates the match for a booked slot. Date, time, sport and venue always come from the slot.
create or replace function public.add_booking_match(b public.venue_bookings, p_match jsonb) returns uuid
language plpgsql set search_path=public,pg_temp as $$
declare new_id uuid;
begin
  insert into public.matches(captain_id, team_id, sport, title, format, date, start_time, venue_name, area, skill_level, total_capacity, open_slots,
      contribution_per_player, notes, status, schematic_x, schematic_y, booking_id)
    select b.customer_id, (select id from public.teams where captain_id = b.customer_id limit 1), c.sport, p_match->>'title', p_match->>'format',
      (b.starts_at at time zone 'Asia/Karachi')::date, (b.starts_at at time zone 'Asia/Karachi')::time, b.venue_name, p_match->>'area', p_match->>'skillLevel',
      (p_match->>'totalCapacity')::int, (p_match->>'openSlots')::int, (p_match->>'contributionPerPlayer')::numeric, p_match->>'notes',
      case when (p_match->>'openSlots')::int = 0 then 'FULL' else 'OPEN' end, 50, 50, b.id
    from public.hub_slots s join public.hub_courts c on c.id = s.court_id where s.id = b.slot_id
    returning id into new_id;
  return new_id;
end $$;

-- Books a slot to pay at the venue. The court row is locked, so two people can never get the same time.
create or replace function public.reserve_slot(p_user uuid, p_court uuid, p_starts_at timestamptz, p_price numeric, p_match jsonb default null) returns json
language plpgsql security definer set search_path=public,pg_temp as $$
declare c public.hub_courts; h public.hub_owner_profiles; s record; b public.venue_bookings; slot uuid; match_id uuid; who text;
  today date := public.pakistan_today(); day date := (p_starts_at at time zone 'Asia/Karachi')::date;
begin
  select p.name into who from public.profiles p where p.id = p_user and p.account_status = 'ACTIVE'
    and exists (select 1 from public.user_roles where user_id = p.id and status = 'ACTIVE');
  if who is null then return public.match_failure('FORBIDDEN', 'Your account cannot book right now.'); end if;
  if p_match is not null and not public.is_active_account(p_user, 'TEAM_CAPTAIN') then
    return public.match_failure('CAPTAIN_REQUIRED', 'Become a captain to create a match.');
  end if;
  select * into c from public.hub_courts where id = p_court for update;
  if not found or not public.venue_is_public(c.hub_owner_id) then return public.match_failure('NOT_FOUND', 'Venue not found.'); end if;
  select * into h from public.hub_owner_profiles where user_id = c.hub_owner_id;
  if h.owner_id = p_user then return public.match_failure('OWN_VENUE', 'You cannot book your own venue.'); end if;
  if p_starts_at is null or day < today or day > today + 60 then return public.match_failure('DATE_OUT_OF_RANGE', 'Choose a date from today up to 60 days ahead.'); end if;
  select * into s from public.venue_day_slots(c.hub_owner_id, day) x where x.court_id = c.id and x.starts_at = p_starts_at;
  if not found then return public.match_failure('SLOT_GONE', 'The venue changed its times. Please choose another slot.'); end if;
  if s.starts_at <= clock_timestamp() then return public.match_failure('SLOT_PASSED', 'This time has passed. Please choose a later slot.'); end if;
  if s.booking_id is not null then return public.match_failure('SLOT_TAKEN', 'Someone just booked this slot. Please choose another one.'); end if;
  if s.is_closed then return public.match_failure('SLOT_CLOSED', 'This slot is closed. Please choose another one.'); end if;
  if s.price <= 0 then return public.match_failure('NO_PRICE', 'This slot has no price yet. Please contact the venue.'); end if;
  if p_price is distinct from s.price then return public.match_failure('PRICE_CHANGED', 'The price changed. Please check it and try again.'); end if;
  begin
    slot := s.slot_id;
    if slot is null then
      insert into public.hub_slots(court_id, starts_at, ends_at, price, is_generated) values (c.id, s.starts_at, s.ends_at, s.price, true) returning id into slot;
    else
      perform 1 from public.hub_slots where id = slot for update;
      update public.venue_bookings set status = 'EXPIRED', updated_at = now() where slot_id = slot and status = 'PAYMENT_PENDING' and hold_expires_at <= clock_timestamp();
    end if;
    insert into public.venue_bookings(slot_id, customer_id, owner_id, venue_name, space_name, location, starts_at, ends_at, status, provider, payment_choice,
        total_minor, advance_minor, upfront_minor, cancel_before_hours, cancellation_refund, cancel_deadline, hold_expires_at)
      values (slot, p_user, h.owner_id, h.hub_name, concat_ws(' / ', nullif(c.area_name, ''), c.name), h.location, s.starts_at, s.ends_at, 'CONFIRMED', 'venue', 'FULL',
        (s.price * 100)::bigint, 0, 0, 0, 'FULL', s.starts_at, now()) returning * into b;
  exception when unique_violation or exclusion_violation then
    return public.match_failure('SLOT_TAKEN', 'Someone just booked this slot. Please choose another one.');
  end;
  insert into public.booking_audit_log(booking_id, actor_id, action) values (b.id, p_user, 'RESERVED');
  if p_match is not null then match_id := public.add_booking_match(b, p_match); end if;
  insert into public.notifications(user_id, type, title, message, booking_id, venue_id) values
    (b.owner_id, 'BOOKING_CREATED', 'NEW BOOKING', who || ' booked ' || public.slot_label(b) || '. Payment at the venue.', b.id, c.hub_owner_id),
    (p_user, 'BOOKING_CONFIRMED', 'BOOKING CONFIRMED', public.slot_label(b) || '. Pay at the venue.', b.id, c.hub_owner_id);
  return json_build_object('success', true, 'booking', to_json(b), 'matchId', match_id, 'venueId', c.hub_owner_id);
end $$;

-- Adds a match to a slot the captain has already booked.
create or replace function public.create_booking_match(p_user uuid, p_booking uuid, p_match jsonb) returns json
language plpgsql security definer set search_path=public,pg_temp as $$
declare b public.venue_bookings; match_id uuid;
begin
  if not public.is_active_account(p_user, 'TEAM_CAPTAIN') then return public.match_failure('CAPTAIN_REQUIRED', 'Become a captain to create a match.'); end if;
  select * into b from public.venue_bookings where id = p_booking for update;
  if not found or b.customer_id <> p_user then return public.match_failure('NOT_FOUND', 'Booking not found.'); end if;
  if b.status <> 'CONFIRMED' or b.starts_at <= clock_timestamp() then return public.match_failure('BOOKING_CLOSED', 'This booking is no longer active.'); end if;
  if exists (select 1 from public.matches where booking_id = b.id and status in ('OPEN','UPCOMING','FULL')) then
    return public.match_failure('MATCH_EXISTS', 'This slot already has a match.');
  end if;
  match_id := public.add_booking_match(b, p_match);
  return json_build_object('success', true, 'matchId', match_id, 'venueId', (select c.hub_owner_id from public.hub_slots s join public.hub_courts c on c.id = s.court_id where s.id = b.slot_id));
end $$;

-- Ends a locked match and tells everyone in it. Used by cancelling a match and by cancelling its booking.
create or replace function public.finish_match(m public.matches, p_action text, p_message text) returns uuid[]
language plpgsql set search_path=public,pg_temp as $$
declare affected uuid[]; ended text := case p_action when 'CANCEL' then 'CANCELLED' else 'COMPLETED' end;
begin
  -- Cancelling also affects players who are still waiting for an answer.
  select coalesce(array_agg(distinct u), '{}') into affected from (
    select player_id u from public.match_participants where match_id = m.id
    union select player_id from public.join_requests where match_id = m.id and p_action = 'CANCEL' and status in ('PENDING','INVITED')
  ) x;
  update public.matches set status = ended, updated_at = now() where id = m.id;
  update public.match_invites set status = 'CANCELLED', responded_at = now() where match_id = m.id and status in ('SENT','OPENED');
  update public.join_requests set status = 'EXPIRED', updated_at = now() where match_id = m.id and status in ('PENDING','INVITED');
  if p_action = 'COMPLETE' then
    update public.player_profiles set matches_played = coalesce(matches_played, 0) + 1
      where user_id in (select player_id from public.match_participants where match_id = m.id);
  end if;
  insert into public.notifications(user_id, type, title, message, match_id)
    select u, 'MATCH_' || ended, 'MATCH ' || ended, p_message, m.id from unnest(affected) u;
  return affected;
end $$;

-- Cancels a booking and, once the captain agrees, the match that is played in that slot.
create or replace function public.cancel_booking(p_actor uuid, p_booking uuid, p_reason text, p_cancel_match boolean default false) returns json
language plpgsql security definer set search_path=public,pg_temp as $$
declare b public.venue_bookings; m public.matches; affected uuid[] := '{}'; reason text := nullif(trim(coalesce(p_reason, '')), ''); by_owner boolean; who text; venue uuid;
begin
  select * into m from public.matches where booking_id = p_booking and status in ('OPEN','UPCOMING','FULL') for update;
  -- Same lock order as checkout: the slot first, then the booking.
  perform 1 from public.hub_slots where id = (select slot_id from public.venue_bookings where id = p_booking) for update;
  select * into b from public.venue_bookings where id = p_booking for update;
  if not found or p_actor not in (b.customer_id, b.owner_id) then return public.match_failure('NOT_FOUND', 'Booking not found.'); end if;
  select name into who from public.profiles where id = p_actor and account_status = 'ACTIVE';
  if who is null then return public.match_failure('FORBIDDEN', 'Your account cannot do this right now.'); end if;
  if b.status not in ('PAYMENT_PENDING','CONFIRMED') then return public.match_failure('BOOKING_CLOSED', 'This booking is no longer active.'); end if;
  if b.starts_at <= clock_timestamp() then return public.match_failure('SLOT_PASSED', 'This slot has already started.'); end if;
  if reason is not null and length(reason) not between 5 and 300 then return public.match_failure('INVALID_REASON', 'Write a reason of 5 to 300 characters, or leave it empty.'); end if;
  by_owner := p_actor = b.owner_id;
  if by_owner and reason is null then return public.match_failure('INVALID_REASON', 'Tell the customer why, in 5 to 300 characters.'); end if;
  if m.id is not null and not coalesce(p_cancel_match, false) then
    return public.match_failure('MATCH_LINKED', 'This slot has a match: ' || m.title || '. Cancelling the booking also cancels the match.');
  end if;
  perform public.cancel_venue_booking(p_actor, p_booking, coalesce(reason, 'Cancelled by the customer.'));
  if m.id is not null then affected := public.finish_match(m, 'CANCEL', m.title || ' was cancelled because its court is no longer booked.'); end if;
  select c.hub_owner_id into venue from public.hub_slots s join public.hub_courts c on c.id = s.court_id where s.id = b.slot_id;
  insert into public.notifications(user_id, type, title, message, booking_id, venue_id)
    select b.customer_id, 'BOOKING_CANCELLED', 'BOOKING CANCELLED', left(case when by_owner then 'The venue cancelled ' || public.slot_label(b) || '. Reason: ' || reason
      else 'You cancelled ' || public.slot_label(b) || '.' end, 500), b.id, venue
    union all select b.owner_id, 'BOOKING_CANCELLED', 'BOOKING CANCELLED', who || ' cancelled ' || public.slot_label(b) || '. The slot is open again.', b.id, venue where not by_owner;
  return json_build_object('success', true, 'matchId', m.id, 'affected', to_json(affected), 'venueId', venue, 'customerId', b.customer_id, 'ownerId', b.owner_id);
end $$;

-- The booking behind a match, while it is still active.
create or replace function public.get_match_booking(p_match_id uuid, p_user uuid) returns uuid
language sql stable security definer set search_path=public,pg_temp as $$
  select b.id from public.matches m join public.venue_bookings b on b.id = m.booking_id
  where m.id = p_match_id and b.customer_id = p_user and public.booking_is_active(b) and b.starts_at > clock_timestamp()
$$;

drop function if exists public.close_match(uuid, uuid, text);
create or replace function public.close_match(p_match_id uuid, p_captain_id uuid, p_action text, p_release_slot boolean default false) returns json
language plpgsql security definer set search_path=public,pg_temp as $$
declare m public.matches; affected uuid[]; started boolean; released json; booking uuid;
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
  affected := public.finish_match(m, p_action, case p_action when 'CANCEL' then 'The captain cancelled ' || m.title || '.' else m.title || ' is complete. Thanks for playing!' end);
  if p_action = 'CANCEL' and coalesce(p_release_slot, false) then
    booking := public.get_match_booking(m.id, p_captain_id);
    if booking is not null then released := public.cancel_booking(p_captain_id, booking, null); end if;
  end if;
  return json_build_object('success', true, 'matchStatus', case p_action when 'CANCEL' then 'CANCELLED' else 'COMPLETED' end, 'affected', to_json(affected),
    'slotReleased', coalesce((released->>'success')::boolean, false), 'venueOwnerId', released->>'ownerId');
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('release_generated_slot','slot_label','add_booking_match','reserve_slot','create_booking_match',
      'finish_match','cancel_booking','get_match_booking','close_match')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
