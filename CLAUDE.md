@AGENTS.md

## Test data is permanent

- Never delete, reset or overwrite the seeded data: the 9 test accounts and their profiles, teams, venues, courts, slots and matches. This includes edits the owner makes in the app.
- `npm run testdata:cleanup` is switched off on purpose. Do not restore it or write another script that removes this data.
- `npm run testdata:seed` only tops up: a match again after its date has passed. Slots come from each venue's weekly opening hours. Keep it that way (`backend/tests/testDataTopUp.test.ts`).
- When a live check needs its own data, create throwaway items and remove only those.

## Project rules

- Use only the Supabase project `lkcypknhjsjswsctvlpn`. Never reset the database.
- Never commit `.env` files or `TEST-LOGINS.local.txt`, and never print or copy their contents.
- Do not edit `backend/.env`. Do not test checkout or call Safepay.
- Do not push, deploy or install anything without asking.
- Progress and next steps: `docs/setup/PROGRESS.md`.
