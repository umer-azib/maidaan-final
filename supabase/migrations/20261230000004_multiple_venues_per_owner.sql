-- An owner can run several venues. hub_owner_profiles.user_id stays the venue id,
-- so courts, slots, requests and links keep working. An owner's first venue still
-- uses the owner's own id; later venues get a new id. owner_id says who runs it.
begin;

alter table public.hub_owner_profiles
  add column if not exists owner_id uuid references public.profiles(id) on delete cascade;
update public.hub_owner_profiles set owner_id = user_id where owner_id is null;
alter table public.hub_owner_profiles alter column owner_id set not null;
create index if not exists idx_hub_owner_profiles_owner_id on public.hub_owner_profiles(owner_id);
-- Ownership and account deletion now go through owner_id.
alter table public.hub_owner_profiles drop constraint if exists hub_owner_profiles_user_id_fkey;

-- First-venue setup does not send owner_id. The owner of a venue never changes.
create or replace function public.set_venue_owner()
returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
  if tg_op = 'UPDATE' then new.owner_id := old.owner_id;
  else new.owner_id := coalesce(new.owner_id, new.user_id); end if;
  return new;
end $$;
revoke all on function public.set_venue_owner() from public, anon, authenticated;
drop trigger if exists set_venue_owner on public.hub_owner_profiles;
create trigger set_venue_owner before insert or update on public.hub_owner_profiles
for each row execute function public.set_venue_owner();

drop policy if exists "Users can view own hub profile" on public.hub_owner_profiles;
create policy "Users can view own hub profile" on public.hub_owner_profiles
  for select to authenticated using (auth.uid() = owner_id);

create or replace function public.maidaan_can_view_hub_court(p_hub_owner_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1
    from public.profiles viewer
    join public.hub_owner_profiles h on h.user_id = p_hub_owner_id
    join public.profiles owner_profile on owner_profile.id = h.owner_id
    where viewer.id = auth.uid()
      and viewer.account_status = 'ACTIVE'
      and owner_profile.account_status = 'ACTIVE'
      and (h.is_verified or h.owner_id = auth.uid())
  );
$$;

-- Same booking rules as before; only the owner lookup changed.
create or replace function public.start_venue_booking(p_customer uuid,p_slot uuid,p_provider text,p_choice text,p_version timestamptz default null)
returns jsonb language plpgsql set search_path=public as $$
declare s public.hub_slots; c public.hub_courts; h public.hub_owner_profiles; b public.venue_bookings; total bigint; advance bigint;
begin
  if p_provider is null or p_provider not in ('safepay','jazzcash') or p_choice is null or p_choice not in ('FULL','ADVANCE') then raise exception 'Invalid checkout option' using errcode='22023'; end if;
  if not exists(select 1 from public.profiles p join public.user_roles r on r.user_id=p.id where p.id=p_customer and p.account_status='ACTIVE' and r.status='ACTIVE' and r.role in ('PLAYER','TEAM_CAPTAIN')) then raise exception 'Player or captain access required' using errcode='42501'; end if;
  select * into s from public.hub_slots where id=p_slot for update;
  if not found then raise exception 'Slot not found' using errcode='P0002'; end if;
  if p_version is not null and s.updated_at is distinct from p_version then raise exception 'Slot terms changed. Review the latest price and cancellation terms' using errcode='23505'; end if;
  select * into c from public.hub_courts where id=s.court_id;
  select * into h from public.hub_owner_profiles where user_id=c.hub_owner_id;
  if h.owner_id=p_customer then raise exception 'You cannot book your own venue' using errcode='22023'; end if;
  if not s.booking_enabled or s.status<>'AVAILABLE' or c.status='UNAVAILABLE' or s.starts_at<=now() or s.price<=0 then raise exception 'This slot is not open for booking' using errcode='23505'; end if;
  if not exists(select 1 from public.profiles p join public.user_roles r on r.user_id=p.id where p.id=h.owner_id and p.account_status='ACTIVE' and r.role='HUB_OWNER' and r.status='ACTIVE') then raise exception 'Venue is unavailable' using errcode='23505'; end if;
  update public.venue_bookings set status='EXPIRED',updated_at=now() where slot_id=p_slot and status='PAYMENT_PENDING' and hold_expires_at<=now();
  select * into b from public.venue_bookings where slot_id=p_slot and status in ('PAYMENT_PENDING','CONFIRMED');
  if found then
    if b.customer_id=p_customer and b.status='PAYMENT_PENDING' and b.provider=p_provider and b.payment_choice=p_choice then return to_jsonb(b); end if;
    raise exception 'This slot is already booked or temporarily held' using errcode='23505';
  end if;
  if p_choice='ADVANCE' and s.payment_policy<>'FULL_OR_ADVANCE' then raise exception 'Full upfront payment is required' using errcode='22023'; end if;
  total=(s.price*100)::bigint; advance=ceil(total*s.advance_percent/100.0)::bigint;
  insert into public.venue_bookings(slot_id,customer_id,owner_id,venue_name,space_name,location,starts_at,ends_at,provider,payment_choice,total_minor,advance_minor,upfront_minor,cancel_before_hours,cancellation_refund,cancel_deadline,hold_expires_at)
    values(s.id,p_customer,h.owner_id,h.hub_name,concat_ws(' / ',nullif(c.area_name,''),c.name),h.location,s.starts_at,s.ends_at,p_provider,p_choice,total,advance,case when p_choice='FULL' then total else advance end,s.cancel_before_hours,s.cancellation_refund,s.starts_at-make_interval(hours=>s.cancel_before_hours),least(now()+interval '15 minutes',s.starts_at)) returning * into b;
  insert into public.booking_audit_log(booking_id,actor_id,action) values(b.id,p_customer,'CHECKOUT_STARTED');
  return to_jsonb(b);
end; $$;
revoke all on function public.start_venue_booking(uuid,uuid,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.start_venue_booking(uuid,uuid,text,text,timestamptz) to service_role;

notify pgrst, 'reload schema';
commit;
