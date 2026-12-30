# Android: Expo Go and the APK

## Expo Go (testing on the same Wi-Fi)

Use two PowerShell windows in the repository folder. The phone and PC must be on the same Wi-Fi, set to Private in Windows.

```powershell
cd backend
npm.cmd run dev
```

```powershell
cd mobile
npx.cmd expo start --go --lan
```

Scan the QR code from inside Expo Go. `--go` matters: `expo-dev-client` is installed, so the QR code would otherwise open a
development app. Leave `EXPO_PUBLIC_API_URL` empty in `mobile/.env`; the phone then uses the PC's current address on port 5000.

SDK 57 needs Expo Go 57:
https://github.com/expo/expo-go-releases/releases/download/Expo-Go-57.0.9/Expo-Go-57.0.9.apk

Does not work in Expo Go: Google sign-in, speaking to the coach (typing and spoken answers work), push for a closed app, the
Maidaan icon and splash, and `maidaan://` links such as email confirmation.

## APK

1. Put the backend on Render first (see below) and note its `https://` address.
2. From `mobile`, link the app to your own Expo account. This writes a new project id into `app.json`; commit it.

   ```powershell
   npx.cmd eas-cli@latest login
   npx.cmd eas-cli@latest init
   ```

3. Save three values for the `preview` environment. All three are public values that end up in the app. Never add a service key.

   ```powershell
   npx.cmd eas-cli@latest env:set --environment preview --visibility plaintext --name EXPO_PUBLIC_API_URL --value https://YOUR-SERVICE.onrender.com
   npx.cmd eas-cli@latest env:set --environment preview --visibility plaintext --name EXPO_PUBLIC_SUPABASE_URL --value https://YOUR-PROJECT.supabase.co
   npx.cmd eas-cli@latest env:set --environment preview --visibility plaintext --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --value YOUR-PUBLISHABLE-KEY
   ```

4. Build: `npx.cmd eas-cli@latest build --platform android --profile preview`

The build stops if the backend address is missing, local or not HTTPS (`scripts/check-cloud-env.mjs`).
Raise `versionCode` in `app.json` for each new APK. Add `maidaan://auth/callback` and `maidaan://reset-password` to the redirect
URLs in Supabase.

## Render

`render.yaml` deploys the `main` branch of the repository you connect. Enter these in Render:
`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_PUBLISHABLE_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY` and `ALLOWED_ORIGINS`
(website addresses only; the Android app does not need it). `render.yaml` sets the rest. Do not add payment variables.
The free plan sleeps when idle, so the first request can take about a minute.
