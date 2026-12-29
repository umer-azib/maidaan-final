-- The captain plays too, so one place in every match is always theirs.
begin;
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
  if p_open_slots > m.total_capacity - n - 1 then raise exception 'openSlots exceeds remaining capacity.'; end if;
  update public.matches set open_slots = p_open_slots, status = case when p_open_slots = 0 then 'FULL' else 'OPEN' end, updated_at = now()
    where id = p_match_id returning * into m;
  return m;
end $$;
revoke all on function public.update_match_recruitment(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.update_match_recruitment(uuid, uuid, integer) to service_role;
notify pgrst, 'reload schema';
commit;
