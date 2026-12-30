-- Main areas with sub-areas, and approval of a venue and of each of its courts.
begin;

-- 1. The main area and the sub-area are saved separately. The names live in backend/src/config/lahoreAreas.ts.
alter table public.player_profiles add column if not exists sub_area_id text;
alter table public.hub_owner_profiles add column if not exists sub_area_id text;
alter table public.matches
  add column if not exists area_id text,
  add column if not exists sub_area_id text,
  add column if not exists duration_minutes integer check (duration_minutes between 30 and 1440);

-- Earlier versions saved a phase as the area itself.
create or replace function pg_temp.main_area(p_id text) returns text language sql immutable as $$
  select case when p_id ~ '^dha-phase-' then 'dha' when p_id ~ '^gulberg-[iv]+$' then 'gulberg' when p_id ~ '^johar-town-phase-' then 'johar-town'
    when p_id ~ '^(askari-[0-9]+|cavalry-ground)$' then 'lahore-cantt' end $$;
update public.player_profiles set sub_area_id = area_id, area_id = pg_temp.main_area(area_id) where pg_temp.main_area(area_id) is not null;
update public.hub_owner_profiles set sub_area_id = area_id, area_id = pg_temp.main_area(area_id) where pg_temp.main_area(area_id) is not null;
-- Model Town addresses name their block. Where the sub-area is not certain, only the main area is kept.
update public.hub_owner_profiles set sub_area_id = 'model-town-block-' || lower((regexp_match(location, 'Block ([A-HJ-NP-S]),? Model Town'))[1])
  where area_id = 'model-town' and sub_area_id is null and location ~ 'Block [A-HJ-NP-S],? Model Town';
-- Matches take the area of their venue, or the area written on the match.
update public.matches m set area_id = h.area_id, sub_area_id = h.sub_area_id
  from public.venue_bookings b join public.hub_slots s on s.id = b.slot_id join public.hub_courts c on c.id = s.court_id
  join public.hub_owner_profiles h on h.user_id = c.hub_owner_id
  where b.id = m.booking_id and m.area_id is null;
update public.matches m set area_id = h.area_id, sub_area_id = h.sub_area_id from public.hub_owner_profiles h
  where m.area_id is null and lower(trim(h.hub_name)) = lower(trim(m.venue_name));
update public.matches m set area_id = coalesce(pg_temp.main_area(x.id), x.id), sub_area_id = case when pg_temp.main_area(x.id) is not null then x.id end
  from (select id match_id, trim(both '-' from regexp_replace(lower(regexp_replace(area, ',?\s*lahore\s*$', '', 'i')), '[^a-z0-9]+', '-', 'g')) id from public.matches) x
  where x.match_id = m.id and m.area_id is null and (pg_temp.main_area(x.id) is not null
    or x.id in ('dha','gulberg','lahore-cantt','johar-town','model-town','bahria-town','wapda-town','allama-iqbal-town','faisal-town','garden-town','shadman','samanabad','sabzazar','township'));

-- 2. Approval. is_verified stays the one flag that makes a venue public, and follows approval_status.
alter table public.hub_owner_profiles
  add column if not exists approval_status text not null default 'DRAFT' check (approval_status in ('DRAFT','PENDING','CHANGES_NEEDED','APPROVED','REJECTED')),
  add column if not exists approval_note text check (length(approval_note) <= 300),
  add column if not exists hours_saved_at timestamptz;
alter table public.hub_courts
  add column if not exists approval_status text not null default 'DRAFT' check (approval_status in ('DRAFT','PENDING','CHANGES_NEEDED','APPROVED','REJECTED')),
  add column if not exists approval_note text check (length(approval_note) <= 300);
alter table public.hub_verification_requests drop constraint if exists hub_verification_requests_status_check;
alter table public.hub_verification_requests add constraint hub_verification_requests_status_check check (status in ('PENDING','APPROVED','CHANGES_NEEDED','REJECTED'));

-- What is live stays live. What was waiting still waits. Anything never sent is a draft.
update public.hub_owner_profiles h set approval_status = case
    when h.is_verified then 'APPROVED'
    when r.status = 'PENDING' then 'PENDING'
    when r.status = 'REJECTED' then 'CHANGES_NEEDED' else 'DRAFT' end,
    approval_note = case when h.is_verified then null else r.admin_note end,
    hours_saved_at = case when h.is_verified or r.status is not null then now() end
  from public.hub_owner_profiles o left join lateral (select status, admin_note from public.hub_verification_requests where hub_owner_id = o.user_id order by submitted_at desc limit 1) r on true
  where o.user_id = h.user_id and h.approval_status = 'DRAFT';
update public.hub_courts c set approval_status = h.approval_status from public.hub_owner_profiles h
  where h.user_id = c.hub_owner_id and c.approval_status = 'DRAFT' and h.approval_status in ('APPROVED','PENDING');

-- A changed name, address or pin, or a changed sport, needs approval again.
create or replace function public.guard_venue_approval() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
  if tg_op = 'INSERT' then
    if new.is_verified then new.approval_status := 'APPROVED'; end if;
  elsif new.is_verified is distinct from old.is_verified and new.approval_status = old.approval_status then
    new.approval_status := case when new.is_verified then 'APPROVED' else 'DRAFT' end;
  elsif new.approval_status = 'APPROVED' and old.approval_status = 'APPROVED'
    and (new.hub_name, new.location, new.area_id, new.sub_area_id, new.latitude, new.longitude)
      is distinct from (old.hub_name, old.location, old.area_id, old.sub_area_id, old.latitude, old.longitude) then
    new.approval_status := 'DRAFT';
  end if;
  new.is_verified := new.approval_status = 'APPROVED';
  return new;
end $$;
drop trigger if exists guard_venue_approval on public.hub_owner_profiles;
create trigger guard_venue_approval before insert or update on public.hub_owner_profiles
for each row execute function public.guard_venue_approval();

create or replace function public.guard_court_approval() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
  if new.sport is distinct from old.sport and new.approval_status = 'APPROVED' and old.approval_status = 'APPROVED' then new.approval_status := 'DRAFT'; end if;
  return new;
end $$;
drop trigger if exists guard_court_approval on public.hub_courts;
create trigger guard_court_approval before update on public.hub_courts
for each row execute function public.guard_court_approval();

-- A venue lists the sports and number of its approved courts, or of all its courts before any is approved.
create or replace function public.sync_venue_sports() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare venue uuid := case when tg_op = 'DELETE' then old.hub_owner_id else new.hub_owner_id end; found_sports text[]; total int;
begin
  select array_agg(distinct sport order by sport), count(*) into found_sports, total from public.hub_courts where hub_owner_id = venue and approval_status = 'APPROVED';
  if total = 0 then select array_agg(distinct sport order by sport), count(*) into found_sports, total from public.hub_courts where hub_owner_id = venue; end if;
  update public.hub_owner_profiles set sports = coalesce(found_sports, sports), court_count = total
    where user_id = venue and (court_count is distinct from total or (found_sports is not null and sports is distinct from found_sports));
  return null;
end $$;
drop trigger if exists sync_venue_sports on public.hub_courts;
create trigger sync_venue_sports after insert or delete or update of sport, approval_status on public.hub_courts
for each row execute function public.sync_venue_sports();

drop policy if exists "Active accounts can view public courts and own courts" on public.hub_courts;
create policy "Active accounts can view public courts and own courts" on public.hub_courts for select to authenticated
  using (public.maidaan_can_view_hub_court(hub_owner_id) and (approval_status = 'APPROVED' or hub_owner_id = auth.uid()));

-- What still has to be filled in before a venue can be sent for approval. Approved parts are not checked again.
create or replace function public.venue_missing(p_venue uuid) returns jsonb
language sql stable set search_path=public,pg_temp as $$
  with v as (select * from public.hub_owner_profiles where user_id = p_venue),
  c as (select * from public.hub_courts where hub_owner_id = p_venue),
  todo as (
    select 1 + x.place n, 'DETAILS' step, x.message from v cross join lateral (values
        (0.1, trim(v.hub_name) = '', 'Add the venue name.'), (0.2, coalesce(v.area_id, '') = '', 'Choose the area.'), (0.3, trim(v.location) = '', 'Add the street address.'),
        (0.4, v.latitude is null or v.longitude is null, 'Place the map pin.'), (0.5, coalesce(trim(v.contact_number), '') = '', 'Add a contact number.'),
        (0.6, trim(v.description) = '', 'Write a short description.')) x(place, is_missing, message)
      where x.is_missing and v.approval_status <> 'APPROVED'
    union all select 2, 'COURTS', 'Add at least one court.' where not exists (select 1 from c)
    union all select 3, 'COURTS', 'Set an hourly price for ' || c.name || '.' from c where c.slot_price is null and c.approval_status <> 'APPROVED'
    union all select 4, 'COURTS', 'Add a photo for ' || s.sport || '.' from (select distinct sport from c where approval_status <> 'APPROVED') s
      where not exists (select 1 from c where c.sport = s.sport and cardinality(c.photo_urls) > 0)
    union all select 5, 'HOURS', 'Save the opening hours.' from v where v.hours_saved_at is null
    union all select 6, 'HOURS', 'Open the venue on at least one day.' from v where v.hours_saved_at is not null
      and not exists (select 1 from public.venue_opening_hours where venue_id = p_venue and is_open))
  select coalesce(jsonb_agg(jsonb_build_object('step', step, 'message', message) order by n, message), '[]') from todo
$$;

create or replace function public.get_venue_setup(p_venue uuid) returns json
language sql stable security definer set search_path=public,pg_temp as $$
  select json_build_object('status', h.approval_status, 'note', h.approval_note, 'missing', public.venue_missing(p_venue),
    'needsApproval', h.approval_status not in ('PENDING','APPROVED') or exists (select 1 from public.hub_courts where hub_owner_id = p_venue and approval_status not in ('PENDING','APPROVED')),
    'hoursSaved', h.hours_saved_at is not null,
    'submittedAt', (select max(submitted_at) from public.hub_verification_requests where hub_owner_id = p_venue),
    'courts', (select coalesce(json_agg(json_build_object('id', c.id, 'name', c.name, 'sport', c.sport, 'status', c.approval_status, 'note', c.approval_note) order by c.name), '[]'::json)
      from public.hub_courts c where c.hub_owner_id = p_venue))
  from public.hub_owner_profiles h where h.user_id = p_venue
$$;

-- Sends everything that is not approved yet to the admin.
create or replace function public.submit_venue(p_owner uuid, p_venue uuid) returns json
language plpgsql security definer set search_path=public,pg_temp as $$
declare v public.hub_owner_profiles; missing jsonb; request uuid;
begin
  select * into v from public.hub_owner_profiles where user_id = p_venue for update;
  if not found or v.owner_id <> p_owner then return public.match_failure('NOT_FOUND', 'Venue not found.'); end if;
  if not public.is_active_account(p_owner, 'HUB_OWNER') then return public.match_failure('FORBIDDEN', 'Your account cannot do this right now.'); end if;
  perform 1 from public.hub_courts where hub_owner_id = p_venue order by id for update;
  if v.approval_status in ('PENDING','APPROVED') and not exists (select 1 from public.hub_courts where hub_owner_id = p_venue and approval_status not in ('PENDING','APPROVED')) then
    return public.match_failure('NOTHING_TO_SUBMIT', case v.approval_status when 'PENDING' then 'This venue is already waiting for approval.' else 'This venue is already approved.' end);
  end if;
  missing := public.venue_missing(p_venue);
  if jsonb_array_length(missing) > 0 then
    return json_build_object('success', false, 'code', 'INCOMPLETE', 'error', 'Complete the missing items first.', 'missing', missing);
  end if;
  select id into request from public.hub_verification_requests where hub_owner_id = p_venue and status = 'PENDING';
  if request is null then insert into public.hub_verification_requests(hub_owner_id) values (p_venue) returning id into request; end if;
  if v.approval_status <> 'APPROVED' then update public.hub_owner_profiles set approval_status = 'PENDING', approval_note = null, updated_at = now() where user_id = p_venue; end if;
  update public.hub_courts set approval_status = 'PENDING', approval_note = null, updated_at = now() where hub_owner_id = p_venue and approval_status <> 'APPROVED';
  return json_build_object('success', true, 'requestId', request);
end $$;

-- Everything the admin needs to see. "version" changes whenever any of it changes.
create or replace function public.get_venue_review(p_venue uuid) returns jsonb
language sql stable security definer set search_path=public,pg_temp as $$
  select d.data || jsonb_build_object('version', md5(d.data::text), 'missing', public.venue_missing(p_venue)) from (
    select jsonb_build_object(
      'venue', jsonb_build_object('id', h.user_id, 'name', h.hub_name, 'location', h.location, 'cityId', h.city_id, 'areaId', h.area_id, 'subAreaId', h.sub_area_id,
        'latitude', h.latitude, 'longitude', h.longitude, 'contactNumber', h.contact_number, 'description', h.description, 'photoUrls', h.photo_urls,
        'sports', h.sports, 'status', h.approval_status, 'note', h.approval_note, 'demoListing', h.is_demo),
      'owner', (select jsonb_build_object('id', p.id, 'name', p.name, 'email', p.email, 'accountStatus', p.account_status, 'joinedAt', p.created_at,
          'venues', (select count(*) from public.hub_owner_profiles where owner_id = p.id)) from public.profiles p where p.id = h.owner_id),
      'courts', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'sport', c.sport, 'price', c.slot_price, 'photoUrls', c.photo_urls, 'areaName', c.area_name,
          'playFormat', c.play_format, 'surface', c.surface, 'isIndoor', c.is_indoor, 'playerCapacity', c.player_capacity, 'availability', c.status,
          'status', c.approval_status, 'note', c.approval_note) order by c.name), '[]') from public.hub_courts c where c.hub_owner_id = h.user_id)) data
    from public.hub_owner_profiles h where h.user_id = p_venue) d
$$;

-- The admin decides on the venue and on every court that is waiting, all in one step.
create or replace function public.review_venue(p_request uuid, p_admin uuid, p_version text, p_venue jsonb, p_courts jsonb) returns json
language plpgsql security definer set search_path=public,pg_temp as $$
declare r public.hub_verification_requests; v public.hub_owner_profiles; item jsonb; result text; live boolean;
begin
  if not public.is_active_account(p_admin, 'ADMIN') then return public.match_failure('FORBIDDEN', 'Admin access required.'); end if;
  select * into r from public.hub_verification_requests where id = p_request;
  if not found then return public.match_failure('NOT_FOUND', 'Request not found.'); end if;
  -- Same lock order as submitting: the venue first.
  select * into v from public.hub_owner_profiles where user_id = r.hub_owner_id for update;
  perform 1 from public.hub_courts where hub_owner_id = v.user_id order by id for update;
  select * into r from public.hub_verification_requests where id = p_request for update;
  if r.status <> 'PENDING' then return public.match_failure('ALREADY_REVIEWED', 'This request has already been reviewed.'); end if;
  if p_version is distinct from public.get_venue_review(v.user_id)->>'version' then
    return public.match_failure('VENUE_CHANGED', 'The owner changed this venue while you were reading it. Check it again.');
  end if;
  if (v.approval_status = 'PENDING') <> (p_venue is not null) or exists (
      select 1 from (select id::text from public.hub_courts where hub_owner_id = v.user_id and approval_status = 'PENDING') c
      full join (select x->>'id' id from jsonb_array_elements(coalesce(p_courts, '[]')) x) d on d.id = c.id where c.id is null or d.id is null) then
    return public.match_failure('DECISION_MISSING', 'Decide on the venue and on every court that is waiting.');
  end if;
  for item in select x from jsonb_array_elements(coalesce(p_courts, '[]') || case when p_venue is null then '[]' else jsonb_build_array(p_venue) end) x loop
    if item->>'decision' is null or item->>'decision' not in ('APPROVED','CHANGES_NEEDED','REJECTED') then return public.match_failure('DECISION_MISSING', 'Choose a decision for each item.'); end if;
    if item->>'decision' <> 'APPROVED' and length(trim(coalesce(item->>'note', ''))) not between 5 and 300 then
      return public.match_failure('REASON_MISSING', 'Give the owner a reason of 5 to 300 characters.');
    end if;
  end loop;
  if p_venue->>'decision' = 'APPROVED' and jsonb_array_length(public.venue_missing(v.user_id)) > 0 then
    return public.match_failure('INCOMPLETE', 'This venue is missing required information. Ask for changes instead.');
  end if;

  for item in select x from jsonb_array_elements(coalesce(p_courts, '[]')) x loop
    update public.hub_courts set approval_status = item->>'decision', approval_note = case when item->>'decision' <> 'APPROVED' then trim(item->>'note') end, updated_at = now()
      where id = (item->>'id')::uuid;
  end loop;
  if p_venue->>'decision' = 'APPROVED' and not exists (select 1 from public.hub_courts where hub_owner_id = v.user_id and approval_status = 'APPROVED') then
    raise exception using errcode = 'MD002';
  end if;
  if p_venue is not null then
    update public.hub_owner_profiles set approval_status = p_venue->>'decision', approval_note = case when p_venue->>'decision' <> 'APPROVED' then trim(p_venue->>'note') end, updated_at = now()
      where user_id = v.user_id returning is_verified into live;
  end if;
  -- One result for the list: the venue's own decision, or the strictest decision on its courts.
  result := coalesce(p_venue->>'decision', (select case when bool_or(x->>'decision' = 'REJECTED') then 'REJECTED' when bool_or(x->>'decision' = 'CHANGES_NEEDED') then 'CHANGES_NEEDED' else 'APPROVED' end
    from jsonb_array_elements(p_courts) x));
  update public.hub_verification_requests set status = result, admin_note = nullif(trim(coalesce(p_venue->>'note', '')), ''), reviewed_by = p_admin, reviewed_at = now(), updated_at = now() where id = r.id;

  insert into public.notifications(user_id, type, title, message, venue_id)
    select v.owner_id, 'VENUE_' || d.decision, case d.decision when 'APPROVED' then 'APPROVED' when 'REJECTED' then 'NOT APPROVED' else 'CHANGES NEEDED' end || ': ' || upper(d.what),
      d.label || case d.decision when 'APPROVED' then ' is approved.' when 'REJECTED' then ' was not approved.' else ' needs changes.' end || coalesce(' Reason: ' || d.note, ''), v.user_id
    from (select p_venue->>'decision' decision, 'venue' what, v.hub_name label, case when p_venue->>'decision' <> 'APPROVED' then trim(p_venue->>'note') end note where p_venue is not null
      union all select c.approval_status, 'court', c.name || ' at ' || v.hub_name, c.approval_note from jsonb_array_elements(coalesce(p_courts, '[]')) x join public.hub_courts c on c.id = (x->>'id')::uuid) d;
  return json_build_object('success', true, 'status', result, 'venueId', v.user_id, 'ownerId', v.owner_id);
exception when sqlstate 'MD002' then
  return public.match_failure('NO_APPROVED_COURT', 'Approve at least one court to approve the venue.');
end $$;

-- review_venue replaces the old venue-only review and writes the notifications.
drop function if exists public.review_hub_verification(uuid, uuid, text, text);
drop trigger if exists notify_venue_review on public.hub_verification_requests;
drop function if exists public.notify_venue_review();
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'JOIN_REQUEST_RECEIVED','JOIN_REQUEST_ACCEPTED','JOIN_REQUEST_REJECTED',
  'MATCH_INVITE','MATCH_INVITE_JOINED','MATCH_INVITE_DECLINED','MATCH_INVITE_EXPIRED',
  'MATCH_PLAYER_LEFT','MATCH_CANCELLED','MATCH_COMPLETED',
  'CHAT_MESSAGE','BOOKING_CREATED','BOOKING_CONFIRMED','BOOKING_CANCELLED',
  'VENUE_APPROVED','VENUE_REJECTED','VENUE_CHANGES_NEEDED','CAPTAIN_ACCESS'));

do $$ declare f record; begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('guard_venue_approval','guard_court_approval','sync_venue_sports','venue_missing','get_venue_setup',
      'submit_venue','get_venue_review','review_venue')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
