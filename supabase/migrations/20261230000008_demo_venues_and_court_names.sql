-- One-time rename of the seeded courts, and a flag for the demo line in the app.
-- Only text that is still exactly as the seed wrote it changes. Names and descriptions an owner edited stay.
begin;

alter table public.hub_owner_profiles add column if not exists is_demo boolean not null default false;

update public.hub_owner_profiles h set is_demo = true
  where h.description like 'Sample data for testing. The courts, slots, prices and opening hours shown here are made up%'
     or exists (select 1 from public.hub_courts c where c.hub_owner_id = h.user_id and c.area_name = 'Sample data for testing');

with numbered as (
  select c.id, c.hub_owner_id, c.sport, row_number() over (partition by c.hub_owner_id, c.sport order by c.name, c.id) as n
  from public.hub_courts c join public.hub_owner_profiles h on h.user_id = c.hub_owner_id
  where h.is_demo and c.name ~ '^Sample court [0-9]+$'
), renamed as (
  select id, hub_owner_id, case sport when 'cricket' then 'Cricket Net ' || n when 'football' then 'Football Turf ' || n
    when 'padel' then 'Padel Court ' || chr(64 + n::int) else 'Badminton Court ' || n end as name
  from numbered
)
update public.hub_courts c set name = r.name, updated_at = now() from renamed r
  where c.id = r.id and not exists (select 1 from public.hub_courts o where o.hub_owner_id = r.hub_owner_id and o.name = r.name);

update public.hub_courts c set area_name = '', updated_at = now() from public.hub_owner_profiles h
  where h.user_id = c.hub_owner_id and h.is_demo and c.area_name = 'Sample data for testing';

-- The app now shows the notice itself. The map credit has to stay.
update public.hub_owner_profiles
  set description = regexp_replace(description, '^.*(Name and map position: © OpenStreetMap contributors \([a-z]+/[0-9]+\)\.)$', '\1'), updated_at = now()
  where is_demo and description ~ '^Sample data for testing\. The courts, slots, prices and opening hours shown here are made up and do not come from this venue, which is not a Maidaan partner\. Sample opening hours: 7:00 AM to 11:00 PM, every day\. Name and map position: © OpenStreetMap contributors \([a-z]+/[0-9]+\)\.$';

notify pgrst, 'reload schema';
commit;
