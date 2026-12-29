/**
 * Switched off on purpose. The test accounts, venues and matches are permanent.
 * This file has no database access, so no option (including --yes) can remove anything.
 */
console.error("Cleanup is switched off. The test data is permanent, so nothing was removed.");
process.exitCode = 1;
