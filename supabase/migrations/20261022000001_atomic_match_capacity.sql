-- Additive capacity invariants. Existing API/RPC response formats are preserved.
begin;

create or replace function public.guard_match_capacity()
returns trigger language plpgsql set search_path=public,pg_temp as $$
declare confirmed integer;
begin
  if new.total_capacity is null or new.total_capacity < 0 then
    raise exception 'Invalid match capacity' using errcode='22023';
  end if;
  if new.open_slots is null or new.open_slots < 0 or new.open_slots > new.total_capacity then
    raise exception 'Invalid open slots' using errcode='22023';
  end if;
  select count(*) into confirmed
    from public.match_participants where match_id=new.id;
  if confirmed + new.open_slots > new.total_capacity then
    raise exception 'confirmedParticipants plus openSlots exceeds totalCapacity' using errcode='23514';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_match_capacity on public.matches;
create trigger protect_match_capacity
before insert or update of total_capacity,open_slots on public.matches
for each row execute function public.guard_match_capacity();

create or replace function public.guard_match_participant_capacity()
returns trigger language plpgsql set search_path=public,pg_temp as $$
declare m public.matches; confirmed integer;
begin
  select * into m from public.matches where id=new.match_id for update;
  if not found then
    raise exception 'Match not found' using errcode='P0002';
  end if;
  select count(*) into confirmed
    from public.match_participants where match_id=new.match_id;
  if confirmed >= m.total_capacity then
    raise exception 'Match is full' using errcode='23514';
  end if;
  if confirmed + 1 + m.open_slots > m.total_capacity then
    raise exception 'confirmedParticipants plus openSlots exceeds totalCapacity' using errcode='23514';
  end if;
  if exists (
    select 1 from public.match_participants
    where match_id=new.match_id and player_id=new.player_id
  ) then
    raise exception 'Player is already confirmed' using errcode='23505';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_match_participant_capacity on public.match_participants;
create trigger protect_match_participant_capacity
before insert on public.match_participants
for each row execute function public.guard_match_participant_capacity();

-- Strengthen existing RPC definitions while preserving names and return shapes.
create or replace function public.update_match_recruitment(p_match_id uuid,p_captain_id uuid,p_open_slots integer)
returns public.matches language plpgsql security definer set search_path=public,pg_temp as $$
declare m public.matches; n integer;
begin
  if p_open_slots is null or p_open_slots < 0 then
    raise exception 'openSlots must be a non-negative integer.' using errcode='22023';
  end if;
  if not exists(select 1 from public.user_roles where user_id=p_captain_id and role='TEAM_CAPTAIN' and status='ACTIVE') then
    raise exception 'Captain capability required.';
  end if;
  select * into m from public.matches where id=p_match_id for update;
  if not found then raise exception 'Match not found.'; end if;
  if m.captain_id<>p_captain_id then raise exception 'Only the match captain can update recruitment.'; end if;
  select count(*) into n from public.match_participants where match_id=p_match_id;
  if p_open_slots > m.total_capacity-n then
    raise exception 'openSlots exceeds remaining capacity.';
  end if;
  update public.matches
    set open_slots=p_open_slots,
        status=case when p_open_slots=0 then 'FULL' else 'OPEN' end,
        updated_at=now()
    where id=p_match_id
    returning * into m;
  return m;
end $$;

create or replace function public.accept_join_request(p_request_id uuid,p_captain_id uuid)
returns json language plpgsql security definer set search_path=public,pg_temp as $$
declare r public.join_requests; m public.matches; n integer; slots integer; state text; stamp timestamptz:=now();
begin
  if not exists(select 1 from public.user_roles where user_id=p_captain_id and role='TEAM_CAPTAIN' and status='ACTIVE') then
    return json_build_object('success',false,'code','FORBIDDEN','error','Captain capability required.');
  end if;
  select * into r from public.join_requests where id=p_request_id for update;
  if not found then return json_build_object('success',false,'code','NOT_FOUND','error','Join request not found.'); end if;
  select * into m from public.matches where id=r.match_id for update;
  if not found then return json_build_object('success',false,'code','NOT_FOUND','error','Match not found.'); end if;
  if m.captain_id<>p_captain_id then return json_build_object('success',false,'code','FORBIDDEN','error','Only the match captain can accept requests.'); end if;
  if r.status<>'PENDING' then return json_build_object('success',false,'code','INVALID_STATUS','error','Only pending requests can be accepted.'); end if;
  select count(*) into n from public.match_participants where match_id=m.id;
  if m.open_slots<=0 or n>=m.total_capacity then
    return json_build_object('success',false,'code','MATCH_FULL','error','Match is full.');
  end if;
  if exists(select 1 from public.match_participants where match_id=m.id and player_id=r.player_id) then
    return json_build_object('success',false,'code','ALREADY_PARTICIPANT','error','Already participating.');
  end if;

  slots:=least(m.open_slots-1,m.total_capacity-n-1);
  state:=case when slots=0 then 'FULL' else 'OPEN' end;

  -- Update the match first, while the match row is locked, then add the participant.
  update public.matches set open_slots=slots,status=state,updated_at=stamp where id=m.id;
  insert into public.match_participants(match_id,player_id,joined_at) values(m.id,r.player_id,stamp);
  update public.join_requests set status='ACCEPTED',updated_at=stamp where id=r.id;
  insert into public.notifications(user_id,type,title,message,match_id,join_request_id)
    values(r.player_id,'JOIN_REQUEST_ACCEPTED','SPOT CONFIRMED','Your slot for '||m.title||' has been confirmed. You are in the lineup!',m.id,r.id);
  return json_build_object('success',true,'requestId',r.id,'matchId',m.id,'playerId',r.player_id,'openSlots',slots,'matchStatus',state,'updatedAt',stamp);
end $$;

-- Reapply the documented service-only execution boundary.
do $$ declare f record; begin
  for f in
    select p.oid::regprocedure as signature, p.proname
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.prosecdef and p.proname in
      ('update_match_recruitment','accept_join_request','reject_join_request')
  loop
    execute format('alter function %s set search_path=public,pg_temp',f.signature);
    execute format('revoke all on function %s from public,anon,authenticated',f.signature);
    execute format('grant execute on function %s to service_role',f.signature);
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
