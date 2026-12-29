# Database Security Migration Plan

No database migration was executed during this audit. Do not apply this plan through a production connection without reviewing the live catalog and migration history first.

## Current review items

### `20261023000001_restrict_public_roster_and_courts.sql`

- **Exact changes:** drops the known broad SELECT policies on `hub_courts` and `team_members`; creates a court SELECT policy for active users viewing active verified hubs or their own courts; creates a team-member SELECT policy for active users viewing ACTIVE rows or an active captain viewing their own team’s rows. Adds `maidaan_can_view_hub_court(uuid)` and `maidaan_is_active_team_captain(uuid)`, boolean-only `SECURITY DEFINER` helpers with `search_path=public, pg_temp`; revokes execution from PUBLIC/anon/authenticated then grants authenticated. No table grants or rows are changed.
- **Compatibility:** current team and hub-owner app pages use authenticated API routes and service_role repositories, not direct table SELECTs. Those routes remain subject to their own authorization checks. Direct PostgREST queries are narrowed. Phase 3 also changed the public `/api/hubs` list/detail, booking details, and agent hub search to enforce verified + ACTIVE server-side.
- **Dependency/conflict:** migration 20261013000006 and 20261016000002 create the broad policies being replaced. Migration 20261021000001 removes team-member mutation policy but does not replace these SELECT policies. PostgreSQL permissive SELECT policies OR together; inspect all live policies for additional broad access. Helpers must be absent or reviewed before `CREATE OR REPLACE`; check owner bypass/ownership and ACL after application.
- **Verification:** `backend/tests/publicDiscoveryPolicySql.test.ts` passed five checks in isolated PGlite, including verified-court discovery, owner draft access, captain roster status access, suspended user denial, and helper ACL/search-path. This is local verification only. Run `supabase/security/pre_migration_checks.sql` then this migration only in a reviewed staging workflow; run `post_migration_checks.sql` against staging before production review.
- **Rollback:** `supabase/security/rollback_plan.sql` contains commented, scoped owner/captain-only fallback. It intentionally does not restore broad `USING (true)` policies.

### Phase 3 API follow-up

The earlier Phase 2 note that `/api/hubs` can expose unverified hubs is superseded by the Phase 3 change. `VenueRepo.publicHubs()` forces `verifiedOnly: true`; `publicDetails()` requires a verified hub and an ACTIVE owner, covering list, detail and booking detail callers; agent hub search forces verified-only. Owner management stays behind HUB_OWNER authorization and uses the authenticated owner ID; admin moderation remains behind ADMIN authorization. Local HTTP and related booking/venue tests verify these paths. No database migration was executed.

### `20261021000001_database_security_reconciliation.sql`

- **Purpose/fix:** Tightens chat room/member/message reads, match participant and join-request reads, removes client team mutation policies, pins selected `SECURITY DEFINER` functions to `public, pg_temp`, and limits function execution.
- **Affected objects:** Chat tables, match participants, join requests, teams/team members policies, and the named app-owned definer functions.
- **Impact:** Direct client queries to private chat, join requests, participants, and team mutation may be denied. App operations go through the authenticated backend and should continue. The `is_chat_member`/`is_match_member` helpers remain executable by authenticated users and must remain strictly bound to `auth.uid()`.
- **Rollback:** Do not restore broad `USING (true)` policies. If a feature fails, use a scoped policy for the resource owner/member and the minimum operation needed. Restore grants only after reviewing the full effective RLS policy set.
- **Verification:** Use the catalog queries below; test chat membership, join-request owner/captain visibility, and unauthorized direct queries in a non-production Supabase project.
- **Manual setup:** Compare the production migration ledger first. This file was untracked in the initial working tree, so its deployment status is unknown.

### `20261022000001_atomic_match_capacity.sql`

- **Purpose/fix:** Adds database-side capacity guards and atomic join acceptance/recruitment operations.
- **Affected objects:** Match capacity triggers and `update_match_recruitment` / `accept_join_request` routines.
- **Impact:** Concurrent requests that exceed capacity should fail atomically; callers may receive a conflict where earlier logic raced.
- **Rollback:** Restore the prior functions/triggers only if the existing API still enforces capacity; never remove the last server-side capacity check. No row deletion is needed.
- **Verification:** Run the isolated F0 SQL tests and concurrent join/capacity API tests in staging.
- **Manual setup:** Review execute grants and current function definitions before applying.

## Read-only catalog checks

Run these in the Supabase SQL editor as an operator. They inspect metadata only; they do not reveal table contents or change the database.

```sql
-- RLS enablement and forced-RLS state for public tables
select c.relname as table_name, c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
order by c.relname;

-- Effective policy definitions
select tablename, policyname, roles, cmd, qual, with_check
from pg_policies where schemaname = 'public'
order by tablename, policyname;

-- Explicit table privileges for API roles
select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public' and grantee in ('anon','authenticated','service_role')
order by table_name, grantee, privilege_type;

-- Public functions, definer status, pinned search path, and execute ACL
select p.oid::regprocedure as function_signature, p.prosecdef as security_definer,
       p.proconfig as function_settings,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
       has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_execute
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
order by 1;

-- Storage bucket visibility and policies (metadata only)
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets order by id;
select policyname, roles, cmd, qual, with_check
from pg_policies where schemaname = 'storage' and tablename = 'objects'
order by policyname;
```

## Apply order and safeguards

1. Export the current policy/grant/function metadata and confirm production migration history.
2. Confirm the earlier base migrations and required tables/functions exist, including profiles/account_status, teams/team_members, hub_owner_profiles, matches/participants/join_requests, and chat tables.
3. Review deployed definitions and reconcile any already-applied migration differences without replaying conflicting DDL.
4. In an isolated staging project, apply in timestamp/dependency order: `20261021000001_database_security_reconciliation.sql`, then `20261022000001_atomic_match_capacity.sql`, then `20261023000001_restrict_public_roster_and_courts.sql`. The first depends on base chat/match/team/role tables and their definer functions; the second depends on match/join-request schema and capacity fields/triggers; the third depends on profile account status, hub owner verification, teams, and active team roles. Do not apply if ledger order or object definitions differ from the expected chain.
5. Run negative RLS/API tests for unauthenticated, PLAYER, TEAM_CAPTAIN, HUB_OWNER, ADMIN, cross-user, non-member, pending-hub, and suspended-account cases. Include `discoverSecurity.test.ts` against the staging API.
6. Apply to production only through the normal approved migration workflow after staging passes. This audit did not connect to production or execute any migration.
7. Deploy backend/web changes and monitor authorization failures. Keep the scoped rollback ready; do not roll back to broad policies.
