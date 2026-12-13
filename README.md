# Vaha

A small, private body-measurement tracker. Log your **weight**, **body fat %** and **waist circumference**, watch the trends on a chart, and keep the data in **your own Google Drive**. No server, no account with us, no tracking.

*Vaha* is Slovak for "scale".

- Installable web app (PWA) that works **offline** on a phone or desktop
- Plain HTML, CSS and JavaScript (ES modules): **no build step, no framework, no backend**
- Hosted as static files, for example on GitHub Pages
- Single user: one person, their own Google account

## Features

### Logging
- One reading per date: **date**, **weight** (kg), **body fat** (%, optional) and **waist** (cm, optional). Only date and weight are required.
- Add, edit and delete readings. Deleting offers an **Undo** for a few seconds.
- The form pre-fills the latest values, has **−/+ steppers** (0.1 steps, hold to repeat) and a **live preview** of fat mass and the change against the previous reading.
- Adding a reading for a date that already exists loads it for editing instead of overwriting it blindly.
- Back-dated readings are placed in the right spot and all changes are recalculated.

### Calculated values
Only date, weight, body fat and waist are stored. Everything else is calculated on the fly:

| Value | How |
| --- | --- |
| Fat mass (kg) | weight × body fat / 100 |
| Changes | each value compared with the closest earlier reading that has that value |
| BMI | weight / height², shown when you enter your height in Settings, with a category |

Changes are shown with an arrow and the signed amount: a **green down arrow** when a value fell, a **red up arrow** when it rose, nothing when it is unchanged. The arrows differ in shape as well as colour, so they work for colour-blind users.

### Screens
- **Home**: latest values as tiles with their change, the five most recent readings, and a quick *Add reading* button.
- **History**: every reading, newest first, filterable by year, sortable by date. Tap a row to edit it. Stays smooth with thousands of rows.
- **Charts**: one combined chart.
  - Toggle each line: weight, body fat, fat mass, waist, BMI.
  - Time windows **3M, 6M, 1Y, 3Y, All**. The chart holds all your data; drag or swipe sideways to move through time.
  - **Trend lines**: the average of the last four readings, drawn over the raw points.
  - **Scale**: *Compare shapes* (each line uses its own range, so different units are comparable) or *Actual values* (one shared axis).
  - Tooltip with the value and change for every visible line, plus a summary table (first, last, change, min, max) for the part of the timeline currently in view.
- **Settings**: height, date format, theme, Google account, sync, import/export, backup/restore.

### Data in and out
- **Import CSV**: preview first (new, changed, unchanged and skipped rows), then choose *add new dates only* or *add new and overwrite existing*. Import never deletes anything.
- **Export CSV**: all readings or a date range, optionally with calculated columns (fat mass, changes, BMI). Works offline.
- **Back up to Drive**: saves a visible CSV copy in the top level of My Drive, either as one file that is overwritten each time (Drive keeps earlier versions) or as a new dated file. **Restore from backup** reads one back through the normal import preview.

### Look and feel
Light, dark or system theme. Date format is configurable (`DD-MM-YYYY`, `DD/MM/YYYY`, `DD.MM.YYYY`, `YYYY-MM-DD`, `MM/DD/YYYY`); it only changes how dates are shown and typed. Keyboard friendly, WCAG AA contrast, respects reduced motion.

## How your data is stored and synced

- **Local first.** The app always reads and writes a copy on your device (IndexedDB), so it opens instantly and works with no connection.
- **Drive as the replica.** When you are signed in, the app keeps a working file, `Vaha.csv`, in the **hidden app data folder** of your Google Drive. It does not show up in My Drive (you can see it under Drive → Settings → Manage apps).
- **Changes made offline are queued** and uploaded the next time the app is open with a connection. Sync also runs on start, when the connection returns, when the app comes back to the foreground, and shortly after each change.
- **Merging.** If the file was changed elsewhere (for example on another device), remote and local changes are merged by date. If the same date was edited on two devices, the device that syncs second keeps its value and a note is logged in Settings.
- **Safety nets.** The app refuses to overwrite a Drive file it cannot read, and refuses an upload that would lose rows. Google Drive also keeps earlier versions of `Vaha.csv` (*Manage versions*).
- **Height** is stored as a property of the Drive file, so it follows you to a new device. The theme, date format and chart choices stay on the device.

### Permissions and privacy
The app asks for two Google scopes only, both non-sensitive:

- `drive.appdata`: its own hidden folder (the working file)
- `drive.file`: only files the app itself created (the visible backups)

It cannot see the rest of your Drive. The access token is held in memory only. There are no analytics, no third-party scripts and no cookies; the only network calls go to Google. Because there is no backend, the repository can be public: it contains no personal data and the OAuth client ID is public by design.

### Known limits of the no-backend design
- Google's browser sign-in returns a token that lasts about an hour and cannot be renewed in the background. The app therefore syncs **while it is open**. If silent re-authorisation fails, a **Reconnect** button appears and nothing is lost.
- Drive's own "Available offline" feature cannot be used by a web app, which is why the app keeps its own local copy.
- A CSV you drop into Drive by hand is invisible to the app (it only sees files it created). Bring such a file in through **Import CSV**.

## CSV format

UTF-8, comma separated, `.` as decimal separator, one row per date, sorted ascending. Body fat and waist may be empty.

```csv
date,weight_kg,bodyfat_pct,waist_cm
2026-01-05,82.4,21.3,92
2026-01-12,82.0,21.1,
```

The importer is tolerant: it accepts a BOM, `\r\n`, quoted fields, extra columns (ignored), semicolon-separated files with decimal commas, and dates as `YYYY-MM-DD`, `DD/MM/YYYY` or `DD.MM.YYYY` (always day first). Invalid rows are skipped and listed with their line numbers.

Valid ranges: weight 20–400 kg, body fat 1–70 %, waist 30–250 cm, height 50–250 cm; dates not in the future and not before 1900.

## Getting started

### Use it without Google (try it out)
```bash
python3 -m http.server 8080      # then open http://localhost:8080
```
With an empty `CLIENT_ID` the app works fully on the device but does not sync. Handy for trying it out.

### Set up Google sync (once)
1. In the [Google Cloud console](https://console.cloud.google.com/) create a project (for example "Vaha") and enable the **Google Drive API**.
2. **OAuth consent screen**: user type *External*, app name "Vaha", your support email. Add the scopes `https://www.googleapis.com/auth/drive.file` and `https://www.googleapis.com/auth/drive.appdata`, then **publish the app to Production**. Both scopes are non-sensitive, so no verification review is expected. (If you leave it in *Testing*, Google may expire your consent after a few days.)
3. **Credentials**: create an OAuth client ID of type **Web application**. Under *Authorised JavaScript origins* add `https://<github-user>.github.io` (origin only: no path, no trailing slash) and, for local development, `http://localhost:8080`. No redirect URI is needed.
4. Paste the client ID into `js/config.js` (`CLIENT_ID`).

### Deploy to GitHub Pages
1. Push this folder to a GitHub repository.
2. *Settings → Pages → Deploy from a branch → `main`, folder `/ (root)`*.
3. Open `https://<github-user>.github.io/<repo>/`. On Android, choose **Install app** in Chrome (or use *Settings → About → Install app* inside Vaha).

All paths are relative, so the app works under the repository sub-path.

### First use
1. Open **Settings → Google Drive → Sign in with Google** and allow access.
2. Optionally enter your **height** in Settings to get BMI.
3. Add your first reading with the **+** button.

Already have measurements in a spreadsheet? Export them as a CSV with the columns shown above and use **Settings → Import CSV**. After the first sync, `Vaha.csv` is created in the app's hidden Drive folder. Signing in on another device downloads everything.

## Development

```bash
npm test                  # unit tests: calculations, CSV, dates (Node 18+)
node tests/e2e.cjs        # browser test of the sync engine against a fake Google/Drive
```

The end-to-end test needs [Playwright](https://playwright.dev/) installed and a static server running from the repository root: `python3 -m http.server 8099 &`.

### Releasing a change
Installed copies update through the service worker. When you change any file, bump the version in **both** places:

- `VERSION` in `sw.js` (as `vaha-v<version>`)
- `VERSION` in `js/config.js`

Users then see an *Update available* toast with a **Reload** button.

### Project layout
```
index.html             page shell; all screens are rendered into it
manifest.webmanifest   PWA manifest
sw.js                  service worker (app shell cache, offline start)
css/app.css            styles; light/dark via CSS variables
js/main.js             bootstrap, service worker registration, sync triggers
js/ui.js               screens, dialogs, import/export, backup
js/store.js            local store (IndexedDB): readings, outbox of unsent changes, settings
js/sync.js             sync engine: merge local and Drive data, conflicts, status
js/drive.js            Google Drive REST calls
js/auth.js             Google Identity Services token handling (memory only)
js/calc.js             fat mass, changes, BMI, trend (pure functions)
js/csv.js              CSV parse and serialise
js/format.js           date and number formatting and parsing
js/chart.js            dependency-free SVG chart
js/config.js           client ID and constants
icons/                 app icons
tests/                 unit and end-to-end tests
```

Dates are plain `YYYY-MM-DD` strings and never pass through time-zone conversion.
