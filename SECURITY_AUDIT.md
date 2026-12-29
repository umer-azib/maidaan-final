# Maidaan Security Audit

Audit date: 2026-12-21. Scope: the checked-out repository only. No production database, hosting account, storage configuration, or live API was accessed. The working tree already contained uncommitted changes when this audit began; those were preserved.

## Architecture observed

The active application is an Expo SDK 57 React Native/web client (`mobile/`), an Express/Socket.IO API (`backend/`), and a Supabase Auth/PostgreSQL/Storage data layer (`supabase/`). Vercel serves the web export; Render runs the API. The repository has older root-level web artifacts and an unrelated starter project outside this repository, but the workspace scripts and README identify this Expo/API project as Maidaan.

The API verifies Supabase access tokens with `auth.getUser`, loads active capabilities from `user_roles`, and rejects suspended accounts. Admin routes require the database-backed `ADMIN` role. Business writes use the server-only service client and most controllers derive user IDs from `req.auth`. Match/team ownership checks and chat membership checks are present. App-owned `SECURITY DEFINER` routines are generally pinned to a search path; the reconciliation migration revokes public execution and grants service-role execution, except for `auth.uid()`-bound membership helpers.

## Findings

### Critical

No critical issue was confirmed from repository inspection alone.

### High

**H1 — Direct Supabase SELECT exposes unverified court records and inactive roster entries.** `supabase/migrations/20261013000006_create_hub_courts_table.sql` gives every authenticated user `USING (true)` on `hub_courts`. `supabase/migrations/20261016000002_create_teams_and_team_members_tables.sql` similarly allows every authenticated user to select every `team_members` row, including `INVITED`, `LEFT`, and `REMOVED` states. Because the API uses a service role, controller authorization does not protect direct PostgREST access. The review migration `20261023000001_restrict_public_roster_and_courts.sql` now limits courts to active verified hubs or the active owner, and roster rows to active members or the owning captain. Confirm the migration is applied before treating this as closed.

**H2 — Production database policy state cannot be verified from this checkout.** The local reconciliation migration `20261021000001_database_security_reconciliation.sql` tightens join-request, participant, and chat reads and restricts definer functions, but it was untracked at audit start and no production migration ledger or policy catalog was queried. Earlier migrations contain broad SELECT policies for join requests, participants, and chat. Production exposure depends on which migrations were applied. Do not assume local SQL matches production; review the Supabase migration ledger and policy catalog using the read-only queries in `DATABASE_SECURITY_MIGRATION_PLAN.md` before deployment.

### Medium

**M1 — Public signup has no application-level abuse limit and distinguishes existing accounts.** `backend/src/routes/authRoutes.ts` exposes `/register` without a rate-limit middleware. `backend/src/controllers/authController.ts` returns `409` for `user_already_exists` and passes other Supabase signup messages through. This enables request flooding and account enumeration. Supabase-side Auth limits may reduce impact, but no deployed settings were available to verify. Configure Auth abuse controls and a shared edge/API rate limit; normalize account-existence responses if product requirements allow.

**M2 — Authenticated API abuse limits are incomplete and process-local.** The AI coach has a 20/minute in-memory user limit in `backend/src/controllers/coachController.ts`; chat sends have a 40/minute in-memory limit in `backend/src/socket/socketServer.ts`. There is no shared HTTP limiter for registration and other expensive operations. Process-local maps can be bypassed across instances and retain per-user keys without a general cleanup strategy. Add a shared limiter at the hosting/API edge and per-user budgets for costly endpoints. Do not treat current in-memory limits as production-wide enforcement.

**M3 — Mobile refresh/session data is persisted through AsyncStorage.** `mobile/lib/supabase.ts` configures Supabase with `@react-native-async-storage/async-storage`. This is persistent app storage and is weaker than platform Keychain/Keystore storage if an attacker obtains filesystem access to a device backup or compromised app sandbox. Web storage has a different threat model. Evaluate a native secure storage adapter and migration/restore behavior before production mobile release; the compatible SDK 57 package/configuration and current development-build behavior need verification.

**M4 — Web and API security headers were absent.** `vercel.json` had no response security headers and `backend/src/app.ts` set none. Basic anti-sniffing, frame, referrer, and permissions headers are now set on both. A restrictive CSP was not added because the Expo web export’s runtime asset requirements were not validated; test CSP in a preview before enabling one.

**M5 — Demo seed script previously attempted unsafe synthetic database writes. Fixed locally.** The original `backend/scripts/seedDemo.ts` used weak URL substring checks and attempted synthetic profiles plus an ADMIN role. It was not run. The command has been removed from `backend/package.json`, and the script now exits before database initialization or writes. Use `mobile/demo/*` fixtures for local presentation.

**M6 — Supabase storage photo buckets are public.** `20261017000001_hub_availability_and_account_moderation.sql` and `20261017000003_location_profiles.sql` create public `hub-photos` and `profile-photos` buckets. The server upload endpoint validates size and JPEG/PNG/WebP signatures and uses owner-scoped random object names with `upsert: false`; no client upload policies are created. Public download is suitable only if these images are intentionally public. Do not put verification documents or private user media in these buckets. Current verification flow has no document upload in the inspected code.

### Low

**L1 — `backend/src/lib/supabase.ts` constructs a client with placeholder values when configuration is missing.** Production startup refuses missing Supabase configuration, and non-production routes fail or use test memory stores as intended. Placeholder construction is not itself a credential leak, but fail-fast initialization would reduce accidental misconfiguration. No service-role key was found in client source; environment files are ignored, and only the publishable key is referenced by mobile configuration.

**L2 — Signup error messages may disclose provider details.** Beyond account enumeration, raw Supabase error messages returned by registration can change and may reveal provider-specific state. Use stable public messages and server-side structured diagnostics that omit credentials and personal data.

## Areas checked

- Auth lifecycle and capability checks: registration, profile init, token verification, account status, admin routes, and role storage.
- API routers and controllers for match/team ownership, join requests, notifications, chat, hubs, bookings, moderation, reports, AI, and assistant history.
- Socket authentication, room membership, message persistence, typing events, and throttling.
- Migrations for RLS, grants/function execution, storage buckets, bookings, moderation, roles, and match capacity.
- Environment examples and deployment files. Real `.env.local`, `backend/.env`, and `mobile/.env` are ignored; their contents were not read. Tracked credential-pattern matches were placeholders or test strings.
- Vercel and Render configuration. No remote settings were inspected.

## Not verified

Actual production grants, RLS enablement/policies, storage policy state, migration history, Supabase Auth rate settings, Vercel/Render environment values, dependency advisories from the live npm registry, and release builds. These require review against the deployed projects. The offline npm audit available in the workspace reported zero production dependency vulnerabilities; offline results are not a substitute for a current registry audit.

## Phase 2 review and status

### Database migration assessment

`20261023000001_restrict_public_roster_and_courts.sql` removes the known broad authenticated SELECT policies on `hub_courts` and `team_members`. Active authenticated users can read verified courts and their own unverified courts. Active roster entries remain generally visible; an active TEAM_CAPTAIN can read all roster statuses for their own team. Suspended users cannot read either set through these policies. It adds two boolean-only `SECURITY DEFINER` helpers, both pinned to `public, pg_temp`, with execution revoked from PUBLIC/anon and granted to authenticated. The migration changes no records or table grants. A PGlite policy simulation passed. This does not prove current production migration order, ownership/ACLs, or absence of extra permissive policies; use the pre-check SQL and do not apply remotely until staging checks pass.

The earlier broad policies are in migrations `20261013000006_create_hub_courts_table.sql` and `20261016000002_create_teams_and_team_members_tables.sql`. Permissive policies combine with OR, so any unaccounted SELECT policy can defeat the restrictions. Existing team and hub-owner app pages call authenticated Express API routes backed by service_role and explicit ownership checks. Direct PostgREST reads are therefore the principal target of this migration. Phase 3 also adds server-side filtering to public venue API paths.

### Authentication review

- Supabase Dashboard/project configuration required: Auth signup/email-confirmation mode; SMTP; password-reset redirect allowlist; Auth abuse/rate limits; CAPTCHA or other abuse controls if enabled; and the deployed enumeration behavior. None of these production settings were inspected.
- Code work outstanding: shared/distributed rate limits for signup, login and password reset; normalize signup errors (the backend registration route distinguishes `user_already_exists`); consider equivalent limits for other expensive endpoints. Current in-process limits do not coordinate across API instances. Mobile auth calls Supabase directly, so backend route limits alone would not cover those calls.
- Session persistence: mobile Supabase Auth persists via AsyncStorage for the platform adapter; `mobile/services/storage.ts` also stores an access token in AsyncStorage. Web uses browser storage. Native Keychain/Keystore backed storage is not implemented. Do not represent AsyncStorage as equivalent to OS credential storage.
- Role escalation: the API loads active capabilities from DB; ADMIN is not self-service assignable. TEAM_CAPTAIN/HUB_OWNER self-selection is current product behavior and must be confirmed separately from administrator privileges.
- Suspension: API token verification and sockets enforce active account state. Direct database protection varies by table; the reviewed migration adds active-account conditions only to its two affected reads.

### Storage review

Only `hub-photos` and `profile-photos` are referenced in application code and migrations. Both are configured as public with a 5 MiB limit and JPEG/PNG/WebP allowlist in local migration definitions. API uploads require Supabase-authenticated user plus relevant role/ownership, validate decoded size and image signature, use UUID object names, and set `upsert:false`. No delete route, verification-document upload, or client-side Storage object upload is present. Public bucket download means anyone with a URL can retrieve the image; no object policy is required for public reads. Deployed bucket settings and `storage.objects` policies are unknown because the local migrations use conflict-do-nothing semantics. The pre/post SQL inventories these. No extra storage policy is proposed for the present API-mediated flow; verification documents require a separate private bucket and reviewed owner-scoped policies before implementation.

### Classification

1. **Verified and fixed in code:** socket typing-stop membership; baseline headers; demo seeder fail-closed; data-isolation failure diagnosis/test isolation; local migration policy simulation.
2. **Implemented but not tested in production:** web/API headers and all local database changes. No deployment or remote database was accessed.
3. **Awaiting database migration:** reconciliation, atomic capacity and court/roster policy migrations. Confirm ledger and policy catalog first; stage before production.
4. **Requires Supabase Dashboard configuration/review:** Auth email confirmation, SMTP, redirects, abuse controls/rate limits and CAPTCHA; live bucket flags and deployed configuration inspection.
5. **Requires further investigation/code:** distributed auth limits and enumeration-safe responses; native secure session storage; intended unverified-hub visibility; production migration history and effective policies; live release builds and deployment headers.

## Phase 3 — service-role API and Discover review

### Service-role endpoint map

`backend/src/lib/supabase.ts` is the server-side service client. Mobile uses a separate publishable/anon client. Backend repository/controller calls using the service client bypass RLS, so Express authorization and ownership checks are authoritative.

| API surface | Authentication and authorization | Service-role impact |
| --- | --- | --- |
| `POST /api/auth/register` | Public signup; server validates the requested role/capability. | Auth uses a publishable client; profile/role persistence can use server repository. Rate limiting and enumeration remain open. |
| `/api/profile/*`, `/api/auth/me` | Authenticated; profile writes are role-gated, reject privilege changes, and use token-derived identity. | Service-role profile access is scoped to the authenticated user. |
| `/api/matches/*`, `/api/join-requests/*`, `/api/captain/*` | Auth required; player/captain gates and ownership checks protect writes and requests. | Service-role match/team/join access. Match list is limited to upcoming OPEN/UPCOMING/FULL fixtures and excludes suspended captains. Match detail now applies the same public status/date/suspension rule; direct IDs cannot reveal expired/closed fixtures. |
| `/api/notifications/*`, `/api/chat/*`, Socket.IO | Auth required; notification user is token-derived; chat room/match membership is checked. | Service-role data operations are scoped by authenticated actor and membership. |
| `GET /api/hubs`, `GET /api/hubs/:id` | Authenticated role allowlist; query filters are validated/capped. | Service-role public venue reads. **Fixed:** both paths now require verified hub plus ACTIVE owner. |
| `/api/hub/*` | HUB_OWNER required; user identity comes from the token, and reads/writes use that owner ID. | Service-role venue/court/slot/photo operations with owner checks. |
| `/api/admin/*` | Router requires authentication and DB-backed ADMIN. | Service-role account moderation, reports, hub verification, dashboard and refund review. Tests deny ordinary roles. |
| `POST /api/reports` | Authenticated reporter ID is token-derived. | Service-role insert; private report reads/review are admin-only. |
| `/api/assistant-history/*`, `/api/coach/*`, `/api/agent/*` | Auth required; assistant history uses token user ID; agent actions are actor-bound. | Service-role persistence is user-scoped. Agent hub search is now always verified-only. |
| `/api/bookings/*`, payment callbacks/returns | Authenticated booking routes scope customer/owner; signed callbacks validate signatures and server totals; refund recording is admin-only. | Service-role transaction/RPC use supports trusted booking/payment writes. Booking detail now rejects unverified/inactive hubs. |
| `/api/locations`, `/api/weather/*`, map/health/payment return | Public or utility handlers. | No Supabase service-role data query was found in these handlers. |

Operational scripts and manual verification tools under `backend/scripts/*`, `backend/seed-demo-accounts.mjs`, and `backend/live-smoke-audit.mjs` also use service-role access, including Auth user create/delete and database writes. They are not HTTP endpoints and must be reviewed before use; do not run them against production without explicit safeguards.

### Discover fix

Before Phase 3, `VenueRepo.publicHubs()` called `SupabaseRepo.getHubs()` without `verifiedOnly`; `publicDetails()` rejected suspended owners but did not require `is_verified`. `/api/hubs/:id` shared this detail path. Agent `searchHubsTool` accepted optional `verifiedOnly`, so it could also return unverified records. Each route bypasses RLS through service_role.

Now `publicHubs()` always requests `verifiedOnly: true`; `publicDetails()` requires an ACTIVE owner and `hub.is_verified`; agent search forces verified-only regardless of input. Hub-owner management uses separate owner-authorized routes, and admins retain moderation visibility behind the ADMIN router. Public search filters cannot disable the server baseline.

`discoverSecurity.test.ts` exercises direct HTTP requests for unauthenticated access, verified and unverified results, suspended owners, search filter attempts, agent filter override, owner self-scope despite a supplied `userId`, cross-owner denial, ordinary-role denial of admin moderation, and guessed IDs for expired match details. Booking/venue fixtures now approve hubs through test admin flow before relying on public details.

### Remaining attention and blockers

- Production Supabase and deployed environment settings were not accessed. Review migration history, grants, policies, and secret handling before release.
- Service-role use remains extensive and intentional for moderation, trusted writes, booking/payment transactions, and repositories. Keep per-route authorization and cross-user tests in place.
- Review server scripts before each run; some create and delete Auth users.
- Shared auth rate limits, Dashboard Auth controls, native AsyncStorage persistence, and registration enumeration remain open.
- Public hub results still include venue contact number as an existing product field. Confirm that disclosure is intended; verification paperwork is not returned.
