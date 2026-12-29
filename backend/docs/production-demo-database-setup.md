# Production demo database connection setup

This document describes the isolated PostgreSQL connection reserved for future, manually invoked demo-data tools. The normal application server does not import this module, and this connection must never be started automatically.

## Required environment variables

- `DEMO_SEED_DATABASE_URL`: PostgreSQL connection URI including the database username and password.
- `DEMO_SEED_ALLOWED_PROJECT_REF`: the expected 20-character lowercase Supabase project reference.
- `DEMO_SEED_ALLOWED_DATABASE_HOST`: the exact permitted database hostname. Phase 1 accepts the direct Supabase host `db.<project-ref>.supabase.co` only.

Supply these values through a protected local environment or secret manager. Keep the connection string out of source control, logs, command history, frontend and mobile configuration. Do not use `SUPABASE_SERVICE_ROLE_KEY` as a database password. These variables are intentionally absent from `.env.example`.

## Obtain and validate the connection details

In the Supabase dashboard for the intended project, open the database connection settings and select the direct connection URI. Confirm that its database host is the project's direct host, `db.<project-ref>.supabase.co`, and copy the project reference from that same project. Set the exact same hostname in `DEMO_SEED_ALLOWED_DATABASE_HOST` and the matching ref in `DEMO_SEED_ALLOWED_PROJECT_REF`.

The module validates the URI hostname against both the explicit host allowlist and the host derived from the expected project reference. It rejects any URI query parameters or fragment so connection-string options cannot override the module's TLS policy. Credentials stay in the protected environment and are never included in diagnostic messages.

## Direct connection, pooler, and TLS

Phase 1 permits the project-specific direct database host only. A Supabase session pooler can use a shared hostname; it must not be enabled by relaxing the host check. If a pooler is needed later, add a separately configured exact hostname and a documented binding that proves the pooler username/project identity belongs to the expected project.

TLS is always enabled with certificate verification (`rejectUnauthorized: true`). The pool is deliberately small and has connection and idle timeouts. No retry is performed for writes.

## Safe local use

Keep the environment values in a protected local environment file excluded by `backend/.gitignore`, or inject them from a secret manager. Do not put them in app or deployment configuration for ordinary server startup. The module creates a pool only when `createDemoSeedPool()` is explicitly called by a future administrative script.

`withDemoSeedTransaction(callback)` rolls back by default. A caller must explicitly pass `{ apply: true }` to commit. The caller must pass every query through the supplied client so it remains inside the same transaction. The helper always releases the client and attempts rollback after an error.

## Tests

Run the isolated connection-module tests with:

```sh
npm --prefix backend run test:demo-postgres
```

The tests use mocked pool clients and do not connect to PostgreSQL. `npm --prefix backend run build` checks the production TypeScript source.

## Separation from Supabase API credentials

`SUPABASE_SERVICE_ROLE_KEY` authenticates the backend to Supabase APIs. It is not a PostgreSQL password and must never be substituted for one. The dedicated database URI grants the seeder a direct SQL connection, so provide a database role with the narrow privileges that the future operation requires. Phase 1 creates no role and grants no permissions.

The seeder must remain a manually invoked administrative tool. Importing it from application startup could turn a deployment or restart into an unintended database write.
