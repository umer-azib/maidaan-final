# Production Database Reconciliation Plan

Status: prepared for manual controlled review. No production Supabase connection or remote SQL was used. Do not infer deployment state from repository filenames. The Phase 4 audit files are read-only.

## Migration files in this checkout

The following files are present in `supabase/migrations/`. The 20261021, 20261022, and 20261023 files currently appear untracked in the local Git working tree; inspect their provenance and compare exact definitions with the migration ledger before any deployment.

| Version | Exact filename | Principal dependencies and effects |
| --- | --- | --- |
| 20261009000001 | `20261009000001_create_maidaan_tables.sql` | Creates profiles, player_profiles, captain_profiles, hub_owner_profiles; own-row RLS policies. |
| 20261011000001 | `20261011000001_create_matches_table.sql` | Requires profiles; creates matches, checks, indexes, RLS and authenticated read policy. |
| 20261013000001 | `20261013000001_create_join_requests_and_participants.sql` | Requires matches/profiles; creates join_requests and match_participants, FK/unique constraints/indexes, RLS and initially broad authenticated SELECT policies. |
| 20261013000002 | `20261013000002_accept_join_request_function.sql` | Requires join_requests, matches, participants, notifications and their columns; defines acceptance RPC. |
| 20261013000003 | `20261013000003_create_notifications_table.sql` | Requires profiles and match/request tables for FKs; creates notifications, indexes and own-user RLS. |
| 20261013000004 | `20261013000004_create_chat_schema.sql` | Requires profiles and matches; creates chat_rooms, chat_room_members, chat_messages, indexes and membership policies. |
| 20261013000005 | `20261013000005_find_or_create_direct_chat_function.sql` | Requires chat tables and uniqueness semantics; creates direct-chat RPC. |
| 20261013000006 | `20261013000006_create_hub_courts_table.sql` | Requires profiles/hub_owner_profiles; creates hub_courts, FKs/indexes, RLS and broad authenticated court SELECT policy. |
| 20261013000007 | `20261013000007_create_admin_hub_verification_and_reports_schema.sql` | Requires profiles and owner data; creates hub_verification_requests and reports, constraints/indexes and owner/reporter SELECT policies. |
| 20261013000008 | `20261013000008_review_hub_verification_function.sql` | Requires verification tables, profiles, owner profiles and roles; creates verification review RPC. |
| 20261016000001 | `20261016000001_create_user_roles_table.sql` | Requires profiles; creates user_roles, constraints/indexes/RLS and role-management routines. |
| 20261016000002 | `20261016000002_create_teams_and_team_members_tables.sql` | Requires profiles, roles, matches; creates teams/team_members, adds matches.team_id FK/index, trigger, RLS and captain mutation policies. |
| 20261017000001 | `20261017000001_hub_availability_and_account_moderation.sql` | Requires profiles/hub owners; adds account status and venue coordinates/details, creates hub_slots and account_moderation_log, triggers and moderation routines/ACLs. |
| 20261017000002 | `20261017000002_venue_bookings.sql` | Requires hub_slots, profiles, roles, notifications; creates venue_bookings, constraints/indexes, booking guard triggers/RPCs and service-role-only execution. |
| 20261017000003 | `20261017000003_location_profiles.sql` | Requires hub/profile tables and Storage; adds location/catalog fields and public photo buckets with conflict-do-nothing configuration. |
| 20261018000001 | `20261018000001_f0_stabilization.sql` | Requires 20261016–17 schema; adds one-team-per-captain unique index, changes legacy team member `INACTIVE` values to `LEFT`, adds roster/message constraints and retry index, replaces match/chat functions and policies, removes team mutation policies, and reconciles definer ACLs. **It changes data.** |
| 20261020000001 | `20261020000001_assistant_history.sql` | Requires profiles; creates assistant_conversations/messages, index, RLS, table/sequence grants and service-role write access. |
| 20261021000001 | `20261021000001_database_security_reconciliation.sql` | Requires 20261013–20 objects, including membership helper functions and booking/moderation functions. Re-pins/restricts listed definer functions, scopes chat/participant/join-request reads, drops team/roster mutation policies. |
| 20261022000001 | `20261022000001_atomic_match_capacity.sql` | Requires matches, match_participants, join_requests, user_roles and exact current signatures of two RPCs. Adds two capacity guard functions/triggers and replaces recruitment/acceptance RPCs and their ACLs. |
| 20261023000001 | `20261023000001_restrict_public_roster_and_courts.sql` | Requires profiles.account_status, verified hub owner profiles, courts, teams, team_members and user_roles. Replaces court/roster SELECT policies; adds two authenticated-only boolean definer helpers. |

## Detailed review of the three reconciliation migrations

### 20261021 — `20261021000001_database_security_reconciliation.sql`

- **Relations touched:** `chat_room_members`, `chat_rooms`, `chat_messages`, `match_participants`, `join_requests`, `teams`, `team_members`.
- **Routines touched:** all existing public SECURITY DEFINER routines whose names are in its list: `accept_join_request`, `reject_join_request`, `update_match_recruitment`, `find_or_create_direct_chat`, `review_hub_verification`, `moderate_account`, `manage_superuser`, `start_venue_booking`, `settle_venue_booking`, `cancel_venue_booking`, `record_venue_refund`, `record_venue_balance`, `is_chat_member`, and `is_match_member` (only overloads that match the name and are already SECURITY DEFINER).
- **Schema/index/constraint changes:** none.
- **Policies:** creates/replaces authenticated SELECT policies for chat room members, rooms, messages, match participants, and join requests. Drops the named team/team-member INSERT/UPDATE/DELETE/ALL captain policies. It does not remove arbitrary differently named policies, so inspect all live policies.
- **Grants:** for listed definer functions, sets `search_path=public,pg_temp`, revokes PUBLIC/anon/authenticated execution, grants service_role; authenticated also gets execute on `is_chat_member` and `is_match_member`.
- **Conflict/impact:** substantially overlaps `20261018000001_f0_stabilization.sql`, which already makes similar policy and ACL changes. This is mostly a reassertion if F0 was applied, but production may have custom policies/function overloads. Team mutations via direct PostgREST are denied; current API uses service_role and is expected to continue. Inspect function definitions before replacing or re-granting.
- **Safety decision:** conditionally safe only when all prerequisite tables/helpers exist and the live catalog matches the expected signatures. Not certifiable for production until checked.

### 20261022 — `20261022000001_atomic_match_capacity.sql`

- **Relations touched:** `matches`, `match_participants`; supporting reads/writes include `join_requests`, `user_roles`, and `notifications`.
- **Routines/triggers:** creates/replaces `guard_match_capacity()` and `guard_match_participant_capacity()`; creates/replaces triggers `protect_match_capacity` (before insert/update of capacity columns on matches) and `protect_match_participant_capacity` (before participant insert); replaces `update_match_recruitment(uuid,uuid,integer)` and `accept_join_request(uuid,uuid)`.
- **Schema/index/constraint changes:** no columns, indexes, or constraints are added or removed.
- **Grants:** pins paths and revokes PUBLIC/anon/authenticated execute on matching SECURITY DEFINER recruitment/acceptance RPCs, then grants service_role.
- **Conflict/impact:** overlaps function bodies and execute ACL work from 20261018000001 and 20261021000001. `CREATE OR REPLACE` requires the live function identity/return type to match. New triggers do not repair existing inconsistent capacity rows; future writes may fail if `confirmed participants + open_slots > total_capacity`. The participant guard fires on INSERT, not UPDATE. Existing uniqueness on `(match_id, player_id)` should be verified. API callers use service_role RPCs, so function ACL changes must retain service_role access.
- **Safety decision:** conditionally safe only after schema/signature, duplicate-pair, and capacity-anomaly checks pass. If any anomalies exist, stop and plan a separately reviewed data remediation; do not silently alter production rows.

### 20261023 — `20261023000001_restrict_public_roster_and_courts.sql`

- **Relations/policies:** `hub_courts` and `team_members` SELECT policies. Known broad policy names are dropped and replaced; other permissive policies remain effective and may widen access.
- **Routines:** creates `maidaan_can_view_hub_court(uuid)` and `maidaan_is_active_team_captain(uuid)`, both SQL SECURITY DEFINER, stable, `search_path=public,pg_temp`, returning only booleans.
- **Grants:** each helper revokes PUBLIC/anon/authenticated then grants authenticated. No table grants, columns, indexes, constraints, or records change.
- **Conflict/impact:** requires `profiles.account_status`, `hub_owner_profiles.is_verified`, team/role columns and RLS. Function owner must safely read source tables (bypass RLS or own them); verify ACL/search path. Owner management API uses service_role and separate owner authorization. Public API Discover filtering is now enforced in application code, separately from this migration.
- **Safety decision:** conditionally safe after all required columns, helper absence/definition, owner, ACL, and complete policy inventory are verified. Unknown extra permissive SELECT policy is a stop condition.

## Preconditions and backup

1. Confirm the target project/ref in the Supabase Dashboard independently; this repository did not inspect production.
2. Record the migration ledger and compare every applied version and name to the local chain. Confirm whether the three target versions are already applied; do not replay an applied version or mark a migration applied based only on filename.
3. Export schema-only DDL/catalog state (tables, policies, ACLs, function definitions, triggers) and retain it with a timestamp. Ensure the project’s normal recoverable database backup/PITR coverage is current and that the responsible operator knows how to restore it. A schema dump is not a data backup.
4. Run `production_database_audit.sql`, then the relevant PRE sections in each migration check file. Save results privately and redact identifiers before sharing.
5. Stop on missing dependencies, unexpected function signature/owner/ACL, unvalidated constraints, extra permissive policies, failed trigger/function state, duplicate participant pairs, or nonzero match capacity anomalies.
6. Apply only to staging first, through the team’s controlled migration mechanism, with the same reviewed SQL. The SQL Editor checks themselves are read-only.

## Order and application test after each migration

1. `20261021000001_database_security_reconciliation.sql`: run `check_20261021.sql` PRE; apply in staging; run POST. Test direct PostgREST as participant/nonparticipant, requester/captain/outsider, chat member/nonmember; test captain team mutation through the API and verify unauthorized direct writes remain denied.
2. `20261022000001_atomic_match_capacity.sql`: run `check_20261022.sql` PRE, including both count-only data preflights; apply in staging; run POST. Test concurrent join acceptance, full capacity, duplicate participant protection, captain recruitment updates, and expected conflict responses through backend tests/API.
3. `20261023000001_restrict_public_roster_and_courts.sql`: run `check_20261023.sql` PRE; apply in staging; run POST. Test active player verified-court visibility, other-owner unverified denial, own-owner draft access, active roster visibility, captain own roster states, suspended denial, and the service-role HTTP Discover behavior separately.
4. After all three pass, rerun the consolidated audit and relevant application suites; compare final catalog output to the baseline and reviewed expected state.
5. Production execution is a separate approved operation. The user will run approved SQL manually; this audit does not request or perform that action.

## Rollback limitations

- Do not use rollback to recreate broad `USING (true)` policies or disable RLS.
- 20261021 policy/ACL rollback can restore prior broad exposure and should not be automatic. Prefer a narrowly scoped corrective policy/function after inspection.
- 20261022 function/trigger rollback can remove capacity protection or restore incompatible RPC behavior. Keep a reviewed forward-fix preferred; any rollback must retain a server-side capacity invariant and account for in-flight requests.
- 20261023 rollback plan is in `supabase/security/rollback_plan.sql`; it is commented and scoped. The helper functions must not be dropped until dependent policies are removed and a safe fallback is installed. Re-run policy simulations after rollback.
- Database backup restore can lose writes committed after the backup point. Confirm recovery-point consequences with the operator before any restore.

## Production readiness statement

These files prepare a review and deployment sequence only. Production safety, migration order, grants, RLS behavior, Auth settings, and deployed API behavior remain unverified until an operator runs the read-only checks against the correct project and reviews the results. No migration is certified safe for the unknown live schema solely from this checkout.
