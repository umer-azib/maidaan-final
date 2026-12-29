-- New Supabase projects no longer grant table access automatically, even to the
-- backend's service_role. Grant it explicitly so an empty project works.
-- anon and authenticated receive nothing: clients must go through the Express API.
-- A missing table makes this fail, so an incomplete migration chain is noticed.
begin;

grant usage on schema public to service_role;

grant select, insert, update, delete on table
  public.profiles,
  public.player_profiles,
  public.captain_profiles,
  public.hub_owner_profiles,
  public.user_roles,
  public.matches,
  public.join_requests,
  public.match_participants,
  public.teams,
  public.team_members,
  public.hub_courts,
  public.hub_slots,
  public.hub_verification_requests,
  public.venue_bookings,
  public.booking_payment_events,
  public.booking_audit_log,
  public.chat_rooms,
  public.chat_room_members,
  public.chat_messages,
  public.notifications,
  public.reports,
  public.account_moderation_log,
  public.assistant_conversations,
  public.assistant_messages
to service_role;

notify pgrst, 'reload schema';
commit;
