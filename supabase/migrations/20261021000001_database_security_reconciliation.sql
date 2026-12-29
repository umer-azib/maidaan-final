-- Additive database security reconciliation.
-- Preserves existing application API contracts and data. Run only through the incremental migration path.
begin;

-- Re-pin and restrict app-owned SECURITY DEFINER functions.
do $$ declare f record; begin
  for f in
    select p.oid::regprocedure as signature, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef
      and p.proname in (
        'accept_join_request','reject_join_request','update_match_recruitment',
        'find_or_create_direct_chat','review_hub_verification','moderate_account',
        'manage_superuser','start_venue_booking','settle_venue_booking',
        'cancel_venue_booking','record_venue_refund','record_venue_balance',
        'is_chat_member','is_match_member'
      )
  loop
    execute format('alter function %s set search_path=public,pg_temp', f.signature);
    execute format('revoke all on function %s from public,anon,authenticated', f.signature);
    execute format('grant execute on function %s to service_role', f.signature);
    if f.proname in ('is_chat_member','is_match_member') then
      execute format('grant execute on function %s to authenticated', f.signature);
    end if;
  end loop;
end $$;

-- Membership policies use auth.uid-bound helpers; no caller-supplied actor is used.
drop policy if exists "Members can view room members" on public.chat_room_members;
create policy "Members can view room members" on public.chat_room_members
  for select to authenticated using (public.is_chat_member(room_id));

drop policy if exists "Members can view their chat rooms" on public.chat_rooms;
create policy "Members can view their chat rooms" on public.chat_rooms
  for select to authenticated using (public.is_chat_member(id));

drop policy if exists "Members can view room messages" on public.chat_messages;
create policy "Members can view room messages" on public.chat_messages
  for select to authenticated using (public.is_chat_member(room_id));

drop policy if exists "Authenticated users can view match participants" on public.match_participants;
drop policy if exists "Participants and captains can view match participants" on public.match_participants;
create policy "Participants and captains can view match participants" on public.match_participants
  for select to authenticated using (public.is_match_member(match_id));

drop policy if exists "Authenticated users can view join requests" on public.join_requests;
drop policy if exists "Players and captains can view join requests" on public.join_requests;
create policy "Players and captains can view join requests" on public.join_requests
  for select to authenticated using (
    player_id = auth.uid()
    or exists (
      select 1 from public.matches
      where id = match_id and captain_id = auth.uid()
    )
  );

-- Mutating team data remains routed through the authenticated backend.
drop policy if exists "Captains can insert own teams" on public.teams;
drop policy if exists "Captains can update own teams" on public.teams;
drop policy if exists "Captains can delete own teams" on public.teams;
drop policy if exists "Captains can manage team members" on public.team_members;

notify pgrst, 'reload schema';
commit;
