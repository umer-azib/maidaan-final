# Locations and maps

OpenStreetMap is the default map and needs no key. The backend serves the shared map page, so it must be running. Google Maps mounts only if OpenStreetMap cannot load.

- Lahore is the only enabled city. Cities and areas are defined in `backend/src/config/locations.ts` and served from `/api/locations`.
- To add a city, add its ID, name, center, coverage bounds and areas there, enable it, and deploy the backend. Do not rename IDs that existing records use.
- Venue owners set the exact entrance pin in **Hub Workspace > Venue details & photos**. Venues without coordinates still appear in the list.
- `OSM_TILE_URL` changes the map tile host without rebuilding the app. Use an HTTPS provider and follow its attribution and usage rules.
- Phone numbers and home addresses are returned only through the user's own profile, not public venue search.

See [optional Google Maps configuration](google-maps.md).
