-- Each selected sport has its own skill level. skill_level stays as the level of
-- the player's first sport so existing readers keep working.
begin;

alter table public.player_profiles
  add column if not exists sport_skills jsonb not null default '{}'::jsonb;

-- Keeps one valid level per selected sport, whichever code path writes the row.
create or replace function public.sync_player_sport_skills()
returns trigger language plpgsql set search_path=public,pg_temp as $$
declare s text; lvl text; result jsonb := '{}'::jsonb;
begin
  foreach s in array new.preferred_sports loop
    lvl := coalesce(new.sport_skills->>s, new.skill_level);
    if lvl is null or lvl not in ('beginner','intermediate','advanced') then
      raise exception 'A valid skill level is required for %.', s using errcode='22023';
    end if;
    result := result || jsonb_build_object(s, lvl);
  end loop;
  new.sport_skills := result;
  if cardinality(new.preferred_sports) > 0 then
    new.skill_level := result->>(new.preferred_sports[1]);
  end if;
  return new;
end $$;
revoke all on function public.sync_player_sport_skills() from public, anon, authenticated;

drop trigger if exists sync_player_sport_skills on public.player_profiles;
create trigger sync_player_sport_skills
before insert or update of preferred_sports, skill_level, sport_skills on public.player_profiles
for each row execute function public.sync_player_sport_skills();

-- Existing players: copy their current level to each selected sport.
update public.player_profiles set sport_skills = sport_skills;

notify pgrst, 'reload schema';
commit;
