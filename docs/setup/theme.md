# Shared theme

The app uses a charcoal canvas (`#0C0D0E`, `#141518`, `#1B1D22`) with orange actions (`#E85D26`).

| Artwork in `mobile/assets/artwork` | Main use |
| --- | --- |
| `form-atmosphere.png` | Sign-in, setup forms, venue management, bookings and administration |
| `venue-court.png` | Venue browsing, captain tools and match details |
| `discover-football.png` | Discover |
| `profile-equipment.png` | Profiles, coaching and concierge |
| `welcome-sports-cutout.png` | Welcome |

## Shared code in `mobile/`

- `constants/artwork.ts`: image registry and card values.
- `components/ui/ThemedScreen.tsx`: screen background.
- `components/ui/Artwork.tsx`: scrolling background and hero.
- `components/ui/WelcomeScene.tsx`: Welcome, including reduced-motion support.
- `components/venues/VenueUI.tsx`: venue, booking and admin pages and cards.
