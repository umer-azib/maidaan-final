# Security Fixes and Remaining Risks

## Implemented in this working tree

- Added baseline API response headers in `backend/src/app.ts`: MIME sniffing protection, frame denial, a strict referrer policy, and disabled camera/microphone/geolocation response features.
- Added the same baseline headers to the Vercel web export in `vercel.json`.
- Fixed an authorization gap in `backend/src/socket/socketServer.ts`: `chat:typing:stop` now checks chat membership before broadcasting, matching `chat:typing:start`.
- Added a negative Socket.IO test proving a non-member cannot broadcast typing-stop events.
- Added review migration `supabase/migrations/20261023000001_restrict_public_roster_and_courts.sql` to limit direct authenticated reads of unverified hub courts and inactive team roster rows. It also adds two boolean-only, authenticated-only `SECURITY DEFINER` helpers with pinned search paths. It changes no rows and adds no table grants; it has not been run remotely.
- Disabled persistent demo seeding: removed the `seed:demo` package command and replaced the script with a fail-closed message. Local typed demo fixtures remain available without database writes or fake Auth/Admin accounts.

No production data was touched and no migration was run remotely. The database migration only changes SELECT policies and makes no row changes or grants.

## Existing protections confirmed

- Supabase tokens are checked server-side; active roles are read from `user_roles`, not request-supplied role fields.
- Suspended accounts are rejected by API token verification.
- Admin API routes require an active database-backed ADMIN capability.
- Chat message send and room join enforce membership; user IDs for messages are server-derived.
- Match and team operations generally derive the actor from the verified auth context and validate ownership.
- Registration rejects ADMIN; public TEAM_CAPTAIN/HUB_OWNER capability selection is an existing self-service product flow and is not equivalent to ADMIN. Sensitive administrative operations remain ADMIN-only.
- Service-role credentials are referenced only by backend code and deployment secret declarations. Mobile uses a publishable/anon key.
- Payment adapters are constrained to sandbox endpoints and signature-checked callback handling in the inspected code.

## Remaining work and limits

- Production migration state and effective grants/policies remain unverified. Review the deployed catalog and apply reviewed migrations through the normal controlled process.
- Add shared edge/API rate limits for signup and other costly routes; current in-process user limits do not coordinate across Render instances.
- Normalize signup responses to reduce account enumeration, coordinated with the intended signup UX and Supabase email-confirmation behavior.
- Evaluate secure native session persistence for mobile. The current Supabase adapter uses AsyncStorage; migrate only after SDK 57 compatibility and session migration behavior are tested.
- Confirm the two public image buckets contain only intentionally public photos. Create a separate private bucket and narrowly scoped policies before any verification document feature.
- Run an online dependency audit and production builds in CI; local offline dependency audit is time-limited.
- Test the Vercel headers and API headers in deployed previews, including payment callback behavior. No CSP was added.

The changes reduce specific risks but do not establish that Maidaan is fully secure.

## Verification performed

- `npm run lint`: passed (mobile and backend TypeScript checks).
- The earlier full backend chain stopped on test 12 because a network-dependent `getProfile()` request failed with `fetch failed`. This was a test setup/environment dependency, not evidence of an application defect. `backend/tests/dataIsolation.test.ts` now stubs a Supabase database error and asserts fail-loud behavior; all 13 tests pass. The security expectation was preserved.
- `backend/tests/chatRealtime.test.ts`: all 22 tests pass, including the typing-stop membership regression test.
- `npm run test:f0 --workspace backend`: 23 passed.
- `npm run test:history --workspace backend`: 9 passed.
- `backend/tests/publicDiscoveryPolicySql.test.ts`: 5 isolated PGlite policy/helper checks passed, covering verified court discovery, owner access to own unverified courts, captain access to own inactive roster rows, suspended-user denial, and helper ACL/search paths.
- Node.js 24.14.1 initially failed in tsx's `os.userInfo()` with `uv_os_get_passwd returned ENOMEM`; a temporary local-only shim under `tools/` was used to run tests and must be removed before handoff.
- The full `npm test --workspace backend` chain was not rerun end-to-end after the data-isolation correction. The named suite results above are the accurate results.
- `npm run build:web`: blocked by `scripts/check-cloud-env.mjs` because this shell lacks `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SUPABASE_URL`, and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. No values were invented or written to environment files.
- `npm audit --omit=dev --offline`: reported zero production dependency vulnerabilities. Offline registry data is limited.

## Phase 3 — service-role API and Discover

- `GET /api/hubs` now requests verified hubs server-side; `GET /api/hubs/:id` and public booking detail require both `is_verified=true` and an ACTIVE owner. This prevents direct API callers from using query filters or guessed owner IDs to reveal pending hubs.
- Agent `searchHubsTool` forces `verifiedOnly: true`, even if its caller supplies `false`.
- Match detail now applies the same public upcoming status/date and suspended-captain filtering as match listings; guessed IDs cannot retrieve expired/closed fixtures through the service-role detail query.
- Owner management endpoints remain separate under `/api/hub/*`, authenticate HUB_OWNER, and derive the owner identity from `req.auth.userId`. Admin moderation/list endpoints remain under the ADMIN router.
- Added `backend/tests/discoverSecurity.test.ts`; it covers verified listing, unverified/suspended exclusion, direct unauthenticated calls, filter override, agent search, owner self-scope/other-owner denial, and ordinary-user admin denial. Added it to the backend test chain.
- Updated booking and venue test fixtures to complete verification through the test admin workflow. This reflects the enforced product rule.

### Phase 3 tests

- `discoverSecurity.test.ts`: **6 checks passed** (plus parent suite).
- `locationProfiles.test.ts`: **9 passed**.
- `venueAdmin.test.ts`: **14 passed**.
- `bookingApi.test.ts`: **6 passed**.
- `hubOwner.test.ts`: **20 passed**.
- `adminControl.test.ts`: **23 passed**.
- `captainTeam.test.ts`: **20 passed**.
- `chatRealtime.test.ts`: **22 passed**.
- Assistant history store tests: **8 passed** (the earlier Phase 2 SQL+store run passed 9 total).
- A first adjacent test run failed because fixtures were unverified or had no explicit ACTIVE test account status; fixtures were updated to match verified production setup, then the affected suites passed. No security rule was loosened.
- Production verification is still outstanding. Service-role access remains in trusted repositories, moderation, booking/payment operations, and scripts; this phase does not replace those clients wholesale.
