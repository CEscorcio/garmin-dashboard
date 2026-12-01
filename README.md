# Garmin performance & recovery

A static dashboard of my Garmin Connect data (runs, rides, training load, sleep and recovery), Oct 2025 – Nov 2026.

**Live site:** https://cescorcio.github.io/garmin-dashboard/

## How it works

Plain HTML, CSS and JavaScript — no build step. `index.html` loads the CSV files in `data/`, works out every figure in the browser (`dashboard.js`), and draws the charts with [d3](https://d3js.org) (bundled in `vendor/`). `runtime.js` handles loading the data, the calculations and redrawing when you change a time range or tab.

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

## Updating the data

Replace the CSV files in `data/` with a fresh export (same columns) and push. GitHub Pages republishes in a minute or two.

## Run locally

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

## Install on your phone

The site is a PWA (installable web app). It works offline with the last data it loaded.

- **iPhone (Safari):** open the site, tap Share → **Add to Home Screen**.
- **Android (Chrome):** open the site, tap ⋮ → **Install app** (or **Add to Home screen**).

New data appears the next time you open it online. After a layout change, close and reopen the app once to pick it up.
