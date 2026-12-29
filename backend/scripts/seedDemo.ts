/**
 * Persistent demo seeding is intentionally disabled.
 *
 * The previous script attempted to write synthetic profiles and an ADMIN role
 * into whichever non-production-looking Supabase URL was configured. URL text
 * checks cannot establish that a project is isolated, and profile rows require
 * Auth users that this script must not create. Use the local, read-only fixtures
 * under mobile/demo/ for demonstrations instead.
 */
console.error(
  'Persistent demo seeding is disabled. Use the isolated mobile/demo fixtures; no database changes were made.',
);
process.exitCode = 1;
