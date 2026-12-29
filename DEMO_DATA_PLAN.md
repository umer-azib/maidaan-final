# Demo Data Plan

## Safe current approach

Use the local typed fixtures under `mobile/demo/` for demonstrations. They contain cricket, badminton, padel, and football content and are selected only by the mobile demo-mode runtime. They do not insert database rows, create Auth users, grant roles, or touch real account data, so they do not depend on production RLS and can be removed by removing the fixtures or leaving demo mode.

Keep demo mode disabled in production builds. Add a visible “Demo data” label to screens that render these fixtures before using them in external demonstrations, and do not represent fixture players as real people. Fixture names and venues are illustrative, not verified listings.

## Existing backend seed script: do not use

`backend/scripts/seedDemo.ts` is now fail-closed and the `seed:demo` package command is removed. The earlier version relied on URL substring checks, attempted fabricated profile IDs, and granted a synthetic ADMIN role. It was not run in this audit. Do not restore persistent seeding without the isolated staging design below.

## Legacy persistent demo guidance (superseded by the explicit controlled seeder request)

Do not seed shared `profiles`, `user_roles`, chats, payments, or moderation tables with fake identities. First create an isolated Supabase project dedicated to demo/staging and a positively configured project-ref allowlist. Store demo fixtures in separate, clearly prefixed tables or a private demo schema with an explicit `is_demo`/namespace marker, strict staging-only credentials, and RLS for the staging roles. Do not create Auth users or ADMIN grants. Provide a deterministic seed and cleanup script that only selects/deletes rows carrying the demo marker and refuses unknown project refs. Include all four sports.

Any persistent seed design requires a separate reviewed migration and negative RLS tests before use. Do not insert demo rows into production automatically.

## Current controlled persistent demo workflow

The current explicitly requested workflow is a manually run, create-only persistent seed using six dedicated demo Auth identities. It lives in `backend/scripts/seedPersistentDemo.ts`, is never imported at application startup, defaults to a read-only dry-run, and requires `--apply` for writes.

It refuses existing Auth identities unless the service-managed demo marker and manifest ID prove that this seeder created them. It does not change existing account credentials, confirmation, roles, profiles, or records. PostgreSQL application rows are created in one transaction, deterministic IDs are compared before reuse, five requests are accepted through `accept_join_request`, and direct chat uses `find_or_create_direct_chat`. The runtime identity manifest is local and ignored by Git.

This implementation has not been run against Supabase. Before first production apply, review the read-only dry-run, confirm applied migrations and the configured direct database role, take the approved backup, and keep the four demo hubs unverified until an administrator separately approves them. See `backend/docs/persistent-demo-seeder.md` for setup and commands. The unsafe legacy `backend/scripts/seedDemo.ts` remains disabled.
