# Google sign-in setup

Replace `YOUR-PROJECT-REF` with your own Supabase project reference.

1. In Google Cloud Console, configure the OAuth consent screen and create an OAuth client of type **Web application**. While the app is in Testing, add each tester's Google account as a test user.
2. Add this authorized redirect URI to the Google client:

   `https://YOUR-PROJECT-REF.supabase.co/auth/v1/callback`

3. In Supabase, open **Authentication > Providers > Google**. Enable it and enter the Google client ID and secret. Keep the secret in Supabase; never put it in `mobile/.env`.
4. In **Authentication > URL Configuration**, set the Site URL to `http://localhost:8081` for local work and add these redirect URLs:

   - `http://localhost:8081/auth/callback`
   - `http://localhost:8081/reset-password`
   - `maidaan://auth/callback`
   - `maidaan://reset-password`

   After deployment, change the Site URL to your website and add its `/auth/callback` and `/reset-password` addresses.
5. Leave email confirmation enabled. Configure your own SMTP provider before inviting other users.

Google sign-in on a phone needs a Maidaan development or release build. Expo Go supports email/password only.
