# Render deployment

Visitors can read the dashboard at /. Use /login for administrator access. Only administrators can edit records, inspect collection logs, or start collection.
Use the render branch and render.yaml for a single Node service with a 1 GB persistent disk. Render generates ADMIN_PASSWORD. Reveal it only in the service Environment panel to sign in over HTTPS. Sessions expire after eight hours or on restart. Rotating the password requires a restart. The server accepts the assigned RENDER_EXTERNAL_HOSTNAME and uses Render's PORT. The public /healthz endpoint checks database connectivity.

The service initializes its own database at /var/data/monitor.sqlite with bundled records. It does not import any private local or Sites data. Scheduled polling runs while the server is up. To disable it remove --schedule from the start command. Deploy changes manually after review. Run npm run build followed by node local/render-smoke.mjs to test hosted sign-in locally.

# IAM & CIAM Signal Monitor — standalone edition

Run the dashboard on a single trusted computer with Node.js and SQLite. No ChatGPT login, Cloudflare account, separate database service or hosting subscription is needed. The hosted edition stays on [main](https://github.com/acser123/iam-ciam-signal-monitor/tree/main).

## First start

Install [Node.js 24 LTS](https://nodejs.org/) and [Git](https://git-scm.com/). In Terminal or PowerShell, run these commands one line at a time.

```sh
git clone --branch standalone-local --single-branch https://github.com/acser123/iam-ciam-signal-monitor.git
cd iam-ciam-signal-monitor
npm ci
npm start
```

Alternatively, [download the branch ZIP](https://github.com/acser123/iam-ciam-signal-monitor/archive/refs/heads/standalone-local.zip), extract it and open a terminal in the folder containing package.json. Run `npm ci` once, then `npm start`.

Open **http://127.0.0.1:4173** after the server prints the address. Use that exact host. Press Ctrl+C to stop the server. For future sessions, run `npm start` from the project directory. SQLite may print an experimental feature warning on some Node releases.

The first run applies migrations and imports the bundled research once. The baseline includes 18 vendors, 56 sources, 204 announcements and 33 trends. Later edits, collection history and signals stored in the hosted dashboard are separate. There is no automatic cloud sync. Internet access is needed for installation and live vendor retrieval.

## Collect signals

- **On demand** — use Collect all sources on Signals or Sources. This includes paused sources for one run. Choose Enabled only to respect pauses. Keep the tab open for a browser-initiated batch.
- **Background** — stop the normal server and run `npm run start:scheduled`. Keep that process running and the computer awake. The server checks immediately for due sources and repeats every 15 minutes, even with no browser open. Refresh the dashboard to see new signals.
- **Timing** — each source's polling setting determines when it becomes due at 9 AM Eastern. The default is weekly on Monday. Paused and manual-only sources are skipped. A check since the latest due time counts for that period. The saved lookback controls how far back to search. Set it long enough for the polling interval.
- **Review** — findings enter as unverified leads. A successful download does not establish complete coverage. Resume queued links in Sources. The local scheduler uses the same bounded collector as manual checks. It does not perform editorial review or reconstruct every missed calendar period.

## Storage and privacy

The default database is `data/monitor.sqlite`. To back up, **stop the server** and copy the whole data folder somewhere safe. To restore, stop the server, keep a copy of the current data folder and replace it with the backup. Git ignores local databases. Do not commit backups or share a working database across running servers.

The server listens only on 127.0.0.1. Anyone with access to the local service can act as owner. Use a trusted computer and do not expose this port through a proxy, tunnel or port forwarding. The server checks the request host and write origin. Vendor requests use public HTTPS addresses.

If the port is occupied, set `PORT` before starting. Use `$env:PORT="4174"` in PowerShell or `export PORT=4174` in a macOS/Linux shell. The optional `MONITOR_DATA_DIR` variable selects a different storage directory.

## Development

- `npm test` runs the automated test suite.
- `npm run test:local` builds the app and runs a temporary-database test with simulated vendor responses. It checks startup, writes, stale revisions, browser origin restrictions, restart and scheduled collection.
- `npm run build` bundles the React app and Node server. Run `node dist/server.cjs` from the repository root to use an existing build.

For Git-based updates, back up your data, then run `git pull --ff-only`, `npm ci` and `npm start`. See [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) for the architecture and history.

## Publisher redirects

The collector follows HTTPS redirects on the original host, its www equivalent and the known WSO2 moves to Choreo Labs. For another verified publisher move, open Sources, edit the source and enter the exact destination hostname under **Additional trusted redirect hostname**. For example, enter `news.vendor.com` without a scheme, port or path. The permission also covers discovered feeds and links there. Save and run a fresh check. Leave the field blank for unknown destinations. Private addresses, credentials, port changes and HTTP downgrades remain blocked.

### Recover from “database disk image is malformed”

Stop every monitor instance. Copy the entire data directory, including any
`-wal`, `-shm` and `-journal` files, to a safe location first. Keep
`MONITOR_DATA_DIR` pointed at the affected folder if you customized it.
From the project directory run `npm run db:repair`.

The command makes a private working copy and rebuilds tables without using
the original indexes. It writes under %LOCALAPPDATA%\IAM-Monitor on Windows
or ~/IAM-Monitor elsewhere. Choose another local destination with
`npm run db:repair -- "C:\Recovery"`. Keep SQLite on a local disk outside
shared drives and sync folders. Allow space for two copies.

After verification, review the printed table counts and run the two printed
PowerShell lines. The environment variable applies to that session only.
Check your records and settings, then reuse the same directory in your
startup script for future sessions. Avoid rerunning repair on the original
after you start making changes to the recovered database.

Integrity checks cannot prove every historical record survived. If a table
is unreadable or the counts look wrong, preserve the original and restore a
known good backup in a separate local folder. Set MONITOR_DATA_DIR to that
folder before starting. Never mix logs from different copies.

## Visitor traffic

On Render, sign in at /login and select Visitor traffic. Only a signed-in administrator can read /api/admin/traffic. The report counts public dashboard loads including refreshes, excluding API calls, administrators, prefetches, and DNT or GPC requests. It estimates browser sessions with a random secure first-party cookie renewed for 30 minutes per view. The database keeps a hash of the token, timestamp, device and browser categories, likely bot flag, referring hostname and proxy country code when available. It does not record IP addresses, full URLs or raw user agents. Headers may be missing or inaccurate. An hourly cleanup removes records older than 30 days. No historical traffic is imported.
