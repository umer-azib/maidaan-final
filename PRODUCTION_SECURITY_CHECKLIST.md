# Production Security Checklist

## Supabase

- [ ] Review the production migration ledger and compare it with the local migration chain. Resolve pending/reordered migrations before any release.
- [ ] Apply reviewed local migrations through the team’s controlled Supabase workflow. Review `20261021000001_database_security_reconciliation.sql`, `20261022000001_atomic_match_capacity.sql`, and `20261023000001_restrict_public_roster_and_courts.sql` before applying any that are pending.
- [ ] Run the read-only catalog and policy verification queries in `DATABASE_SECURITY_MIGRATION_PLAN.md`.
- [ ] Confirm RLS is enabled on every exposed public table and inspect each effective policy and `anon`/`authenticated` grant. RLS and grants must be reviewed together.
- [ ] Confirm app RPC execution is revoked from `PUBLIC`/`anon`/`authenticated` unless deliberately required; inspect `SECURITY DEFINER` owner, `search_path`, and authorization checks.
- [ ] Confirm public storage buckets contain only deliberately public photos. Keep verification documents and private media in private buckets with owner-scoped policies and signed download URLs.
- [ ] Confirm every public Discover API result is verified and belongs to an ACTIVE owner. The backend now enforces this for hub lists, hub details, booking details, and agent hub search; verify the deployed API after release.
- [ ] Keep `SUPABASE_SERVICE_ROLE_KEY` server-only. Audit any new repository/controller call because service-role access bypasses RLS; require an explicit actor, ownership check, and minimal selected fields.
- [ ] Configure Supabase Auth email confirmation, password reset redirect allowlists, SMTP, abuse controls, and rate limits. Verify account enumeration behavior.
- [ ] Keep service-role and provider secrets only in server-side secret stores. Rotate any secret suspected of exposure.

## Render API

- [ ] Set `NODE_ENV=production`, `APP_DATA_MODE=production`, `PAYMENT_MODE=disabled` unless sandbox payment is intentionally enabled, and the exact comma-separated `ALLOWED_ORIGINS`.
- [ ] Set server-only `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, AI keys, and any sandbox credentials in Render secret environment variables. Never copy these to Vercel or Expo `EXPO_PUBLIC_*` variables.
- [ ] Add shared edge/API rate limits, especially for signup and expensive AI/booking routes. Confirm behavior across multiple instances.
- [ ] Verify health checks, error logging redaction, alerting, and absence of authorization headers or secrets in logs.
- [ ] Test payment callbacks with invalid signatures and ensure checkout remains sandbox-only.

## Vercel web and mobile builds

- [ ] Confirm Vercel builds only the Expo web output from `mobile/` and sets only publishable Supabase configuration in client variables.
- [ ] In a preview, verify security headers, deep links, OAuth callbacks, and API CORS behavior.
- [ ] Run web and Android/iOS production builds and Expo compatibility diagnostics. Review the native session-storage decision before release.
- [ ] Verify production bundles contain no service-role, AI provider, payment secret, or signing credentials.
- [ ] Keep signing keys and EAS credentials in protected build secrets; restrict release access and audit build artifacts.

## Deployment and rollback

- [ ] Back up schema metadata and confirm a tested rollback plan before applying a migration.
- [ ] Deploy API and database changes in the order recorded in `DATABASE_SECURITY_MIGRATION_PLAN.md`.
- [ ] Smoke-test player, captain, hub owner, and admin flows, including negative cross-user access attempts, chat membership, signup, bookings, and account suspension.
- [ ] Monitor authentication failures, rate-limit hits, database permission errors, and payment callback rejections after release.
- [ ] Keep demo seeding disabled for production. Use isolated local fixtures or a positively identified non-production project only.

Do not mark release security complete until the production Supabase catalog, hosting settings, and release builds have been reviewed.
