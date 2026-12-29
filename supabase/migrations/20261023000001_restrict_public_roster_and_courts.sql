-- Purpose: keep direct authenticated PostgREST reads aligned with the backend's
-- public venue discovery rules and avoid exposing private team roster states.
-- Vulnerabilities fixed: authenticated users could select courts for unverified
-- hubs and all team_members rows, including INVITED/LEFT/REMOVED records.
-- Affected: public.hub_courts SELECT, public.team_members SELECT, and the
-- boolean-only maidaan_can_view_hub_court(uuid) helper/execute ACL.
-- No rows are changed and no table grant or write policy is added.
begin;

-- hub_owner_profiles has owner-only RLS. A normal policy subquery cannot read
-- another owner's is_verified flag, so this narrowly scoped definer helper
-- evaluates only a boolean while pinned to a trusted search_path.
create or replace function public.maidaan_can_view_hub_court(p_hub_owner_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles viewer
    join public.hub_owner_profiles h on h.user_id = p_hub_owner_id
    join public.profiles owner_profile on owner_profile.id = h.user_id
    where viewer.id = auth.uid()
      and viewer.account_status = 'ACTIVE'
      and owner_profile.account_status = 'ACTIVE'
      and (h.is_verified or h.user_id = auth.uid())
  );
$$;
revoke all on function public.maidaan_can_view_hub_court(uuid) from public, anon, authenticated;
grant execute on function public.maidaan_can_view_hub_court(uuid) to authenticated;

-- Resolve the captain exception through the owning function rather than relying
-- on chained RLS visibility of teams/user_roles from a team_members policy.
create or replace function public.maidaan_is_active_team_captain(p_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.teams t
    join public.profiles p on p.id = t.captain_id
    join public.user_roles r on r.user_id = t.captain_id
    where t.id = p_team_id
      and t.captain_id = auth.uid()
      and p.account_status = 'ACTIVE'
      and r.role = 'TEAM_CAPTAIN'
      and r.status = 'ACTIVE'
  );
$$;
revoke all on function public.maidaan_is_active_team_captain(uuid) from public, anon, authenticated;
grant execute on function public.maidaan_is_active_team_captain(uuid) to authenticated;

drop policy if exists "Authenticated users can view hub courts" on public.hub_courts;
drop policy if exists "Active accounts can view public courts and own courts" on public.hub_courts;
create policy "Active accounts can view public courts and own courts"
  on public.hub_courts
  for select to authenticated
  using (public.maidaan_can_view_hub_court(hub_owner_id));

drop policy if exists "Authenticated users can view team members" on public.team_members;
drop policy if exists "Captains and users can view active team members" on public.team_members;
create policy "Captains and users can view active team members"
  on public.team_members
  for select to authenticated
  using (
    exists (
      select 1 from public.profiles viewer
      where viewer.id = auth.uid() and viewer.account_status = 'ACTIVE'
    )
    and (
    status = 'ACTIVE'
    or public.maidaan_is_active_team_captain(team_id)
    )
  );

notify pgrst, 'reload schema';
commit;

-- Verification (run in SQL editor as an operator after applying):
-- select tablename, policyname, cmd, qual
-- from pg_policies
-- where schemaname = 'public' and tablename in ('hub_courts','team_members');
-- Confirm the helper is SECURITY DEFINER, pinned to public,pg_temp, owned by a
-- role that can read both profile tables, and executable by authenticated only.
-- Confirm team_members policy reveals ACTIVE rows except to that active captain.

-- Rollback: avoid restoring the prior broad SELECT policies. The companion
-- rollback_plan.sql contains a scoped owner/captain-only fallback.
