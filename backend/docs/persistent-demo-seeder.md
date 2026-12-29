# Persistent Maidaan demo seeder

This is a manually invoked administrative tool. It is not imported by application startup. The earlier `scripts/seedDemo.ts` is disabled and must not be run.

## Safety model

- No argument means dry-run. Only `--apply` enables writes.
- Both modes validate the PostgreSQL URL, exact project reference and hostname, database name/port, Supabase HTTPS project URL, all six distinct demo email addresses, a future `DEMO_SEED_ANCHOR_DATE`, service-role Auth Admin configuration, and an explicitly configured database CA certificate path before connecting.
- Dry-run first calls only the Supabase Auth Admin `listUsers` endpoint, paginates through the Auth directory, and checks all six proposed email addresses. Its report includes aliases and dispositions only; it omits matched emails and Auth UUIDs. An inspection error or identity collision stops the run before PostgreSQL inspection. It never calls Auth create/update/confirm/delete operations.
- Dry-run then uses the dedicated `withDemoSeedReadOnlyTransaction()` helper. It verifies required columns, constraints, foreign keys, privileges, and both RPC signatures/execution permissions, then compares every planned application record by its seed-owned fields. Each is reported as `missing`, `exact-match`, or `conflicting-data`. Existing IDs alone are never treated as safe to skip. Natural-key duplicates and unexpected chat members are conflicts.
- Apply checks all six Auth email identities before creating any. A matching account is reusable only when its service-managed `app_metadata.maidaan_demo_seed` marker matches the exact demo alias and the manifest ID agrees. Any other existing identity is a collision and is never changed.
- Newly created Auth accounts use the six supplied passwords, are email-confirmed at creation, and are marked in `app_metadata`. The seeder never resets or changes an existing account. Passwords are not written to the manifest or logs.
- Auth identity creation is external to PostgreSQL and cannot be rolled back. The manifest is atomically written after each identity so a partial Auth stage can resume. All application data then runs in one PostgreSQL transaction; collision or RPC failure rolls back that application transaction.
- Application records use deterministic UUIDs when the schema permits. Existing rows are skipped only when their seed-owned fields match. A mismatched row stops the transaction. Accepted requests and participants are created through `public.accept_join_request`; direct chat uses `public.find_or_create_direct_chat`.
- Four courts are owned by two unverified demo hubs. No admin account is used, no verification is granted, and public Discover must keep these courts hidden until normal admin review.

## Environment

Set these values only in a protected local environment or secret manager. The script reads ignored `backend/.env` by default, or the file named by `DEMO_SEED_ENV_FILE`; process environment values take precedence. Never put the database URL, service-role key, or account passwords in source control, frontend/mobile variables, command arguments, or logs.

Required database/TLS values:

- `DEMO_SEED_DATABASE_URL`
- `DEMO_SEED_ALLOWED_PROJECT_REF`
- `DEMO_SEED_ALLOWED_DATABASE_HOST`
- `DEMO_SEED_DATABASE_CA_CERT_PATH`, pointing to the database CA certificate downloaded from this project's authenticated Supabase Dashboard (Database Settings / SSL Configuration).

Do not select a certificate by filename. The repository's `backend/prod-ca-2021.crt` has no recorded provenance here and must not be used unless its bytes are independently confirmed against a certificate downloaded from the authenticated project dashboard. The PostgreSQL helper keeps `rejectUnauthorized: true` and hostname verification enabled; no insecure fallback is supported. [Supabase documents the dashboard certificate download](https://supabase.com/docs/guides/database/psql) and `verify-full` certificate/hostname validation in its [SSL enforcement guide](https://supabase.com/docs/guides/platform/ssl-enforcement).

Required project values (email addresses and Auth identity collisions are checked in dry-run; credentials are used only with `--apply`):

- `DEMO_SEED_SUPABASE_URL`, exactly `https://<project-ref>.supabase.co` for the same allowlisted project.
- `DEMO_SEED_SUPABASE_SERVICE_ROLE_KEY`, used only for read-only Auth Admin inspection in dry-run and for the separately approved Auth creation stage during apply.
- `DEMO_SEED_ANCHOR_DATE`, a future `YYYY-MM-DD` used as a stable schedule anchor.
- `DEMO_SEED_PLAYER_1_EMAIL`, `DEMO_SEED_PLAYER_2_EMAIL`, `DEMO_SEED_CAPTAIN_1_EMAIL`, `DEMO_SEED_CAPTAIN_2_EMAIL`, `DEMO_SEED_HUB_OWNER_1_EMAIL`, `DEMO_SEED_HUB_OWNER_2_EMAIL`.

Apply-only Auth Admin values:

- Matching `DEMO_SEED_PLAYER_1_PASSWORD`, `DEMO_SEED_PLAYER_2_PASSWORD`, `DEMO_SEED_CAPTAIN_1_PASSWORD`, `DEMO_SEED_CAPTAIN_2_PASSWORD`, `DEMO_SEED_HUB_OWNER_1_PASSWORD`, `DEMO_SEED_HUB_OWNER_2_PASSWORD`. Each password must be at least 16 characters, unique, and stored securely.
- Optional `DEMO_SEED_IDENTITY_MANIFEST_PATH`; default is the ignored local file `backend/demo/identity-manifest.local.json`.

The manifest template is `backend/demo/identity-manifest.template.json`. The runtime manifest stores only version/marker, alias, Auth UUID, and email. It is ignored by Git and contains no passwords.

## Execution

From the repository root, run the default dry-run first:

```powershell
npm --prefix backend run seed:persistent-demo
```

This Windows development environment has previously hit `tsx`'s `uv_os_get_passwd returned ENOMEM` launcher failure. If that occurs, use the same temporary, process-scoped `os.userInfo()` fallback used by the local test run, then remove it and restore `NODE_OPTIONS`; do not keep a global TLS or Node setting. The seeder itself does not alter Node globals.

Review the project reference and report. The dry-run does not validate Auth email collisions. When the project, database schema, RPC privileges, identities, backup and demo account details have been separately reviewed, apply manually:

```powershell
npm --prefix backend run seed:persistent-demo -- --apply
```

No production run was performed during implementation. Apply is deliberately a separate manual action.

## Expected content

- Six dedicated Auth users: two players, two team captains, two hub owners.
- Six future matches across Cricket, Badminton, Padel, and Football.
- Two captain teams and captain memberships.
- Seven requests: five accepted via the application RPC and two pending.
- Five participants created by that RPC, plus its five acceptance notifications and seven request-received notifications.
- Three group rooms for demo matches and one direct room for the two demo players.
- Four courts and one future available slot per court.

The dry-run report includes exact record comparison counts and Auth identity dispositions. It does not contain credentials or matched account personal data.

## Database prerequisites

The read-only preflight stops unless the expected columns, foreign-key relationships, team/request/chat/court/slot uniqueness constraints, the partial unique group-room index, both RPC signatures, RPC restricted search paths, database identity, and exact required table/function privileges are present. The connection role must bypass RLS because direct PostgreSQL writes do not carry each demo user's `auth.uid()` claim. No role or grant is created or changed by this tool.

The local migration history that establishes these dependencies includes `20261009000001_create_maidaan_tables.sql`, `20261011000001_create_matches_table.sql`, migrations `20261013000001` through `20261013000006`, `20261016000001_create_user_roles_table.sql`, `20261016000002_create_teams_and_team_members_tables.sql`, `20261017000001_hub_availability_and_account_moderation.sql`, `20261021000001_database_security_reconciliation.sql`, and `20261022000001_atomic_match_capacity.sql`. Production deployment history must be independently confirmed before apply; matching source files do not prove they were applied.

## Local verification

```powershell
npm --prefix backend run test:persistent-demo-seeder
npm --prefix backend run build
git diff --check
```

The seeder tests use PGlite and local fakes only. They do not connect to Supabase or invoke Auth Admin.

The database connection role must have the exact required `SELECT`/`INSERT` privileges checked by preflight and must bypass RLS for this manually operated trusted tool. The script changes no grants or RLS policies. If preflight reports a missing privilege or unsafe RPC search path, stop and resolve it through the separately approved database process before any apply run.
