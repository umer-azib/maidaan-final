# Optional Google Maps configuration

Leave the Google fields empty to use OpenStreetMap only. Google requires a project with billing enabled; check current pricing first.

## Web

1. In Google Cloud Console, enable **Maps JavaScript API** and create an API key.
2. Restrict the key to that API and to your websites, such as `http://localhost:8081/*` and your deployed address.
3. Set `EXPO_PUBLIC_GOOGLE_MAPS_WEB_KEY` in `mobile/.env`. Browsers can see this key, so the restrictions are what protect it.
4. `EXPO_PUBLIC_GOOGLE_MAPS_MAP_ID=DEMO_MAP_ID` works for development. Create your own map ID before deploying.

## Android and iOS builds

Enable the matching Maps SDK. Create a separate key restricted to the package name in `mobile/app.json` and your signing certificate, then set `GOOGLE_MAPS_ANDROID_KEY` or `GOOGLE_MAPS_IOS_KEY` before building.
