# Move to own accounts: progress

No secrets in this file. Update it after each step.

## Rules
- Never push: `origin` belongs to a friend and its push URL is disabled.
- Supabase project: `lkcypknhjsjswsctvlpn` only (fresh project). CLI: `supabase@3.8.0`.
- Never run `backend/seed-demo-accounts.mjs`, `backend/live-smoke-audit.mjs` or `backend/verify-demo-secondary-flow.mjs`.
- Do not edit `backend/.env`. Gemini and Groq keys: light testing only.
- Keep Supabase Auth (no Firebase). Do not test checkout or call Safepay.
- Do not delete `.git`; a private repo with fresh history comes later.
- **The seeded data is permanent.** Never delete, reset or overwrite the 9 accounts, their profiles, teams, venues, courts, slots and matches, or edits made in the app. `testdata:cleanup` is switched off, even with `--yes`. `testdata:seed` only adds matches whose date has passed. Slots come from the weekly opening hours.
- No deployment or touch-ups yet. If a database push fails: stop, no reset or repair.

## Checklist
- [x] Type checks and all 36 test files pass (2026-12-30)
- [x] Push to origin disabled; unsafe and local files untracked; work committed to `migration/own-accounts`
- [x] Linked project and both `.env` files confirmed
- [x] Remote migration state checked: all 23 applied, dry run says up to date
- [x] 23 migrations applied (already pushed earlier; push skipped)
- [x] Database verified: 24 tables, RLS on all, backend access works, no client table grants, 2 storage buckets; 0 users
- [x] Backend (5000) and app (8081) run from current source; Visual C++ runtime installed
- [x] Supabase Auth URLs set (confirmed by owner)
- [x] Sign-up (owner has two accounts)
- [x] Login (owner)
- [x] Profile
- [x] Create match
- [x] Second user joins
- [x] Captain accepts
- [x] Chat
- [x] AI coach

- [ ] Phone testing prepared: Expo Go, same Wi-Fi (only after all PC tests pass)

## Next step
Owner checks the app by hand, then prepare phone testing with Expo Go (same Wi-Fi). Ask before any firewall change.
Migrations 20261230000001 to 20261230000004 are applied. Migration 4 was pushed while one unrelated app test failed; it was fixed right after and the full suite has passed since.

## How to start (two terminals, not `npm run dev`: it can run old `backend/dist`)
From the project root:
- Backend: `cd backend`, then `npm run dev` (port 5000)
- App: `cd mobile`, then `npm run web`
- Open http://localhost:8081

## Notes
- Leave `EXPO_PUBLIC_API_URL` empty for local work. The browser then uses `localhost:5000`, and a phone uses
  the PC's Wi-Fi address on port 5000.
- Ask before any firewall change; allow private networks only.
- Notifications for a closed app are not set up. The APK will need: a Firebase project with its `google-services.json` (used only to deliver Android
  push), the `expo-notifications` package and an EAS project id, a table of device tokens with row-level security, a server step that
  sends through Expo's push service when `notifications` gains a row, and a permission question asked only after the user taps Enable.
- Email confirmation is on and must stay on. Google sign-in is off in Supabase, so its button will not work yet.
- Supabase's built-in email sender is limited and may refuse addresses outside the project team. For the second
  test user, create it in Authentication > Users with auto-confirm, or set up SMTP.

## Second build (approved by owner, 2026-12-30)
- [x] 1. Notifications and unread counts (migration 20261230000005 applied). Cause: messages went only to people with that chat open, and nothing showed unread numbers
- [x] 2. Venue calendar and slots (migrations 20261230000006 and 20261230000007 applied). Slots come from weekly opening hours, 60 days ahead, without running the seed
- [x] 3. Booking without online payment: "Pay at venue", "Just book" or "Create a match for this slot", cancel with or without releasing the slot
- [x] 4. Becoming a captain from the match form (pop-up, both roles kept, notification). A captain role removed by an admin stays removed
- [x] 5. Search: one search bar on Discover plus filters for day, level, area and open spots; name, area and sport search on Venues. All filtering is on the server
- [x] 6. Natural court names and one small demo line (migration 20261230000008 applied; 14 seeded courts renamed, edited names are never touched)
- [x] 7. Full test (2026-12-30): 51 of 51 test files pass. Live checks at phone and desktop size cover unread counts, all 17 notification types, calendar, owner changes, five people booking one slot together, linked matches, captain pop-up, search, privacy and all 9 logins. Copied to maidaan-private as a new commit, not pushed. Not tested: online payments, real phones, push for a closed app

## Mobile app (2026-12-30)
- [x] Expo Go for SDK 57 checked; Android bundle and backend answer on the PC Wi-Fi address. Steps: `docs/setup/ANDROID.md`
- [x] APK settings: package `com.umerazib.maidaan`, own icon, unused permissions removed, previous Expo project id removed
- [x] Live chat works from an installed app in production mode; the backup map no longer opens without a Google key
- [ ] Owner tests on a real phone in Expo Go
- [x] Phone-test fixes (2026-12-30, no migration needed): venue and slot picker in Create match, keyboard handling on Android, area filter on
  Discover, layout at 320, 360 and 412 px and with larger text, Pakistan time everywhere, demo venues never called verified, time limits on startup.
  54 of 54 test files pass; two people choosing one slot checked live. The keyboard still needs a check on the phone
- [x] The footer stays on every signed-in page, and one tap closes the open pages. The assistant finds venues by saved area as well as
  written address (Shadman finds Lawrence Cricket Ground). 55 of 55 test files pass (2026-12-30)
- [x] Lahore main areas with sub-areas, 25 seeded venues and 16 seeded matches, grouped map pins and the "Discard changes?" question
- [ ] Render, `eas init`, then the first APK. The splash image needs `expo-splash-screen` (not installed)

## Venue approval and hourly booking (2026-12-30)
Migrations 20261230000009 and 20261230000010 are applied. 57 of 57 test files pass.
- [x] Venue setup in four steps (Details, Courts, Opening hours, Review and submit). Every step saves a draft. "Submit for approval" stays
  off until nothing is missing, and the server checks the same list
- [x] The admin sees the owner, details, pin, courts, prices, photos and hours, and decides on the venue and on each court with a reason
- [x] A new court, or a changed sport, hides only that court until it is approved. A changed name, area, address or pin hides the whole venue
  until it is approved again. Hours, prices and closed dates need no approval. Bookings that exist stay valid
- [x] One-hour slots on the hour, one or more in a row on one court. The database refuses any overlap and works out the total. Old 90-minute
  bookings stay valid and still block the hours they touch. Old slot prices were changed to an hourly price, rounded to Rs. 50
- [x] Booking tabs (New, In progress, History) for players and owners, with venue, court and date filters for owners
- [x] Checked in real browsers with the nine test accounts at 320, 360, 412 px and desktop. Test venues were labelled "Flow Test" and removed
- Area names come from OpenStreetMap and Federal Board of Revenue area lists. Two real venues lie just outside the outline of their area:
  Lawrence Cricket Ground (Shadman) and Lahore Railway Cricket Grounds (Garhi Shahu). Ravi Road and Ferozepur Road have no outline to check

## Drawer and location (2026-12-30, no migration needed)
All test files pass.
- [x] Location button beside Create match. It shares one remembered choice with the Area filter and the Venues page
- [x] Menu on Discover with links per role, and My Matches (`/matches`), also used for Matches I Manage (`/matches?scope=captain`)
- [x] A player can cancel an unanswered request (`DELETE /api/join-requests/:id`). It ends as EXPIRED and still counts as an attempt
- [x] A signed-out or expired visit to a page inside the app opens the login page. Before, Discover showed failed requests
- [x] Checked in Chrome at 320, 360, 412 and 1280 px for each role, with a fake API
- [ ] The same check signed in as player1, captain1, owner1 and admin1, and the Android back button on a phone
- The website and the backend must be deployed together: the new Cancel request button needs the new backend

## Smarter AI Coach and support (2026-12-30, migration 20261230000011 applied)
346 backend and 71 app tests: all pass (45 files). The migration only adds; seeded counts were the same before and after.
- [x] AI Coach and Your Assistant use the same tools. New read-only ones: own bookings, own matches/requests/invites, free slots. A venue owner sees only bookings at their own venues
- [x] Who is asking comes only from the login. Booking, match and slot answers are written from the database without AI, so no private data or prices go through it
- [x] Pakistan dates, times, areas, hours and budgets are understood (`backend/src/agents/understand/slotRequest.ts`). One short question when the sport or day is missing. The nearest time, area, price or day when nothing fits
- [x] Book opens the venue's slot picker with the hours chosen. The AI never books or cancels
- [x] Tips: 2 or 3, for the player's saved level. Fixed: "improve" was read as "pro", so every such question counted as advanced
- [x] Help has Contact support and My queries (`/support`). Admin has a Support Inbox (`/admin/support`). Limits: 3 an hour, 10 a day, no repeats while a query is open
- [x] Screenshots are in the private bucket `support-screenshots`, opened with ten-minute links
- [x] Live check signed in as player1, captain1, owner1 and admin1: 33 of 33. Its query, chat turns and screenshot were removed
- [x] Browser check at 320, 360, 412 and 1280 px, with a fake API
- [ ] Choosing a screenshot on a real phone
- The website and the backend must be deployed together
- Models: `gemini-3.5-flash-lite` with `openai/gpt-oss-20b` on Groq as backup

## Website front page (2026-12-30, web only)
- [x] One-page website in `mobile/components/ui/WelcomeScene.web.tsx`, words in `mobile/components/landing/content.ts`. The Android app still uses `WelcomeScene.tsx`
- [x] Screenshots in `mobile/public/site` come from the real app with test accounts. No emails, phone numbers or private messages
- [x] Title, description and link preview in `mobile/public/index.html`. The web build adds the site's address to the preview picture, using Vercel's `VERCEL_PROJECT_PRODUCTION_URL`
- [x] A signed-in visitor goes to Discover from `/` and `/welcome`. Login, sign-up, email confirmation and password reset checked in Chrome with a fake sign-in service
- [x] Checked at 360, 412, 768, 1024 and 1440 px in dark and light mode, and by keyboard
- [ ] Set `EXPO_PUBLIC_ANDROID_APK_URL` in Vercel and redeploy when the APK link exists. Until then the Android section is hidden
- [ ] Change the website's words when real venues replace the demo listings, or when online payment starts

## Help texts (2026-12-30, text only)
- [x] In-app guide, AI help documents (`backend/src/rag/knowledge`) and the owner onboarding notes match the app: hourly slots, pay at the venue, venue and court approval, re-invites, AI Coach and support
- [x] `scripts/help-text.test.mjs` fails if a help text mentions online checkout, an advance or a refund policy again
- The old online payment page (`/bookings/new`) and the payment part of old bookings keep their words, because they describe that code. No button opens the page
- The backend must be redeployed for the AI to use the new help documents

## Build phases (approved by owner)
- [x] 1. Real data only: demo fixtures removed; Discover, profile and create-match use Supabase only. No `mobile/.env` change needed
- [x] 2. Skill level per sport (migration 20261230000001 applied; tests pass)
- [x] 3. Rejection, re-requests and re-invites (migration 20261230000002 applied; 20 API, SQL and socket tests pass; browser check comes in phase 7)
- [x] 4. Leave, cancel, complete, join guards (same migration, plus 20261230000003)
- [x] 5. Test accounts, venues and matches (migration 20261230000004: several venues per owner). Commands in `backend`: `npm run testdata:seed` (top-up only), `npm run testdata:add-account`. All 9 logins checked in a browser
- [x] 6. Screen fixes (checked at 360 and 390 px wide)
- [x] 7. Full test (2026-12-30): 44 of 44 test files pass; all roles checked in a real browser at phone size; privacy checks 23 of 23. Not tested: payments, a real sign-up email, completing a live match on screen, voice, phones

## Privacy Policy (2026-12-30)
- [x] Public page at `/privacy`, linked in the website footer and on the sign-up page. The Android app shows the same words. Words: `mobile/components/landing/policy.ts`
- [ ] Update the policy and its date whenever the app collects, sends or shows something new
- [ ] Deletion requests are done by hand: bookings first (they block deleting an account), then the pictures in storage, then the account in Supabase

## Google sign-in (2026-12-30)
- [x] Google is on in Supabase, and Supabase accepts the website's `/auth/callback` and `maidaan://auth/callback`
- [x] New Google accounts choose a role first. Captain-only and venue-only accounts open where they are set up. A cancelled or failed sign-in returns to login with a message
- [ ] By hand: a real Google login on the website and in a new APK, and one with the email of an existing account
- [ ] Add `http://localhost:8081/auth/callback` and `http://localhost:8081/reset-password` to Supabase's redirect URLs to use them locally

## Final round before the APK (2026-12-30)
- [x] A captain or venue owner role that was removed stays removed on every route (`addRole` in `supabaseRepo.ts` never turns it back on)
- An admin removes or restores these roles in Supabase: table `user_roles`, column `status`, `REVOKED` or `ACTIVE`. The app has no button for it
- [x] The server accepts an admin account only after an email and password login (`backend/src/middleware/auth.ts`)
- [x] Captains no longer receive member emails. Logging out deletes assistant chats from the device
- [x] Saving a new or empty profile photo deletes the old file. Files another profile shows, and all files of the test accounts, are kept (`backend/src/services/profilePhotos.ts`)
- [x] Public Terms page at `/terms`. Words: `mobile/components/landing/terms.ts`
- The website and the backend must be deployed together

## AI Coach as one chat, no voice (2026-12-30, app only)
- [x] New screen `mobile/app/(tabs)/coach.tsx`, its data in `mobile/store/useCoachChat.ts`, the merging in `mobile/utils/coachChat.ts` (tests: `scripts/coach-chat.test.mjs`)
- The server still keeps one history per sport. The app shows the four as one chat, and the chosen sport decides where the next question is saved. So the AI remembers earlier questions per sport
- New chat only hides earlier messages on this device. Show earlier chats brings them back, and Delete chat history removes them from the server
- [x] Voice screen, service, packages and permission removed. `RECORD_AUDIO` is blocked in `mobile/app.json`
- [ ] On a real phone: the keyboard must not cover the message box

## Final removals before the evaluation (2026-12-31, app only)
- [x] The team page, its member and edit forms and every link to them are gone. `mobile/app/captain/team.tsx` only sends old links to Captain Desk
- [x] Sign-in is email or Google only
- Teams and team names stay in the database, and the server is unchanged, so older APKs keep working
- The AI help documents changed, so the AI uses the new words after the next backend deploy
