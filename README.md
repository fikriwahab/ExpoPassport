# Expo Passport

Expo Passport turns booth visits at an event into a small passport game. Visitors open a passport on their phone without creating an account, scan the QR code at each booth, and collect stamps. One stamp from each of the three zones unlocks a reward code that the organizer can redeem once.

Each organizer gets a separate workspace. Organizers create events, print booth QR codes, follow check-ins on a floor plan, and export a CSV of unique visitors per booth. Each organizer only sees its own events and visitors.

## Screenshots

![Live floor with booth activity](docs/screenshots/live-floor.png)

![Check-in heatmap, visitor funnel, and booth transitions](docs/screenshots/activity.png)

<p>
  <img src="docs/screenshots/passport-stamp.png" alt="Visitor collects a stamp" width="260">
  <img src="docs/screenshots/passport-reward.png" alt="Reward code after three zones" width="260">
</p>

## Run locally

You need Node.js 22.13 or later.

```sh
npm ci
npm run dev
```

Open `http://127.0.0.1:4387`. Dev mode includes two sample workspaces with simulated visitors, so you can try every page without signing up.

To run a production build:

```sh
npm run build
npm start
```

Set `EXPO_DB` to choose where the SQLite file is stored, and `EXPO_HTTPS=1` when the app runs behind HTTPS. `npm test` runs the backend tests.

## Built with

React, Vite, Express 5, and SQLite (`node:sqlite`).

## Contributors

Ariana Nurlayla Syabandini, Fazle Ilahi Bimo Aji, Fikri Massaid, and Humam Al Labib.
