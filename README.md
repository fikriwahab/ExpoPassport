# Expo Passport

Expo Passport is a digital stamp rally for events. Visitors open a passport on their phone, scan QR codes at booths, and collect stamps. A stamp from each of the three zones unlocks a reward code that an organizer can redeem once.

Organizers manage events in separate workspaces, share booth QR codes, and track check-ins on a floor plan. The dashboard includes activity heatmaps and a CSV export of unique visitors per booth.

## Run locally

Use Node.js 22.13 or later.

```sh
npm ci
npm run dev
```

Open `http://127.0.0.1:4387` to explore a demo workspace. The app uses React, Express, and SQLite.

## Database and demo data

SQLite stores all data in the file named by `EXPO_DB` when it is set. Without it, the server uses `data/expo.sqlite`, or `data/demo-en.sqlite` in demo mode. The parent directory is created automatically and WAL mode is enabled.

`npm run seed` creates the two demo workspaces (Campus Festival Studio and Campus Open House) in `EXPO_DB`, or in `data/demo-en.sqlite` when `EXPO_DB` is not set. The seed is idempotent and preserves the profile keys used by the demo workspace switch.

For a seeded demo, start with `npm run dev` or with `EXPO_DEMO=1 npm start`, then choose a demo workspace. Set `EXPO_DB` to a persistent volume path when running on a cloud host.

`npm test` runs the backend rules suite, including tenant isolation, booth and check-in validation, reward redemption, WIB analytics, and seed persistence.
