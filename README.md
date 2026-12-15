# Garmin Recovery

A dashboard of my Garmin Connect data (runs, rides, training load, sleep and recovery), as an installable web app.

**Live site:** https://cescorcio.github.io/garmin-dashboard/

## How it works

A React + TypeScript app (Vite), with charts drawn by [Recharts](https://recharts.org). The source is in `app/`; the app loads the CSV files in `data/` at runtime and works out every figure in the browser.

| Path | What it holds |
|---|---|
| `app/src/data/csv.ts` | Loads and parses the CSV files |
| `app/src/data/calcs.ts` | Every calculation: training load, readiness, sleep, HRV, records… |
| `app/src/charts/` | The Recharts charts |
| `app/src/components/` | Cards, range buttons, rings, heatmap, body clock |
| `app/src/pages/` | One file per tab: Today, Load, Run/Bike, Calendar, Sleep, Health |
| `index.html`, `assets/`, `sw.js` | The built site, which GitHub Pages serves (do not edit by hand) |

GitHub Pages serves the repository root, so the build is copied there. After a push that changes `app/`, the **Build the app** workflow rebuilds it and commits the result.

| File | What it holds |
|---|---|
| `data/activities.csv` | Every run and ride: distance, pace/speed, power, HR, zones, best splits and power |
| `data/all_sessions.csv` | Every session incl. swims, with sport, minutes and load |
| `data/daily_load.csv` | Training load per day |
| `data/body_battery.csv` | Daily Body Battery, stress, steps |
| `data/health.csv` | Weigh-ins, resting HR, breathing rate |
| `data/health_long.csv` | Daily Body Battery, resting HR, sleep score and hours |
| `data/sleep.csv` | Nightly sleep stages, score, bed and wake times |
| `data/run_history.csv` | Daily running distance and HR-zone minutes |
| `data/profile.csv` | Thresholds, max HR, fitness age, export time |
| `data/zones.csv` | HR and power zones |

## One app, everyone's own data

On first opening the app asks for a **name** and an **intervals.icu API key** (Settings → Developer Settings on intervals.icu; the Garmin account must be connected to intervals.icu). Everything typed there stays on that device.

- **Friends** see only their own data: the app builds the dashboard from the last 12 months of their intervals.icu data and never loads the files in this repository.
- **The owner** also ticks "This is my own dashboard" and types the data password. The owner's Garmin data is kept encrypted in `data/vault.json` (AES-256-GCM, key from the password through PBKDF2-SHA256), so it is unreadable to anyone else even though the repository is public. The device keeps only the derived key, never the password.
- **Switch person** in the update panel forgets everything the device kept.

The daily workflow opens the vault with the `DATA_PASSWORD` secret, adds the new days and encrypts it again. Garmin rows added by hand are sealed with `data/inbox.pub` (`python scripts/vault.py seal hrv.csv=rows.csv`) into `data/inbox/`, which only the workflow can open.

## Updating the data

**When the app opens** it syncs with intervals.icu: tap the refresh button, paste your intervals.icu API key once (it stays only on that device, never in this repository), and from then on every opening shows a loading screen while it fetches the latest days. If intervals.icu cannot be reached, the app uses the last data it synced on that device.

The **Update data from intervals.icu** workflow refreshes the CSV files every morning (and on demand from the Actions tab). A full Garmin export can also replace the files in `data/` (same columns). Data changes need no rebuild.

## Run locally

```sh
cd app
npm install
npm run dev        # http://localhost:5173, with the data served from ../data
npm run build      # type-check, build, and copy the site to the repository root
```

## Install on your phone

The site is a PWA (installable web app). It works offline with the last data it loaded.

- **iPhone (Safari):** open the site, tap Share → **Add to Home Screen**.
- **Android (Chrome):** open the site, tap ⋮ → **Install app** (or **Add to Home screen**).

New data appears the next time you open it online. After a layout change, close and reopen the app once to pick it up.
