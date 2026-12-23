# Endurain — Native Self-Hosted Fitness Companion

Connect directly to your own self-hosted **Endurain** FastAPI server (`/api/v1/*`) to browse real endurance activities, heart-rate and elevation metrics, gear wear, and daily health metrics, upload real `.fit` / `.gpx` / `.tcx` workout files, export original or GPX/TCX recordings, and consult the strictly **on-device (`local_only`) AI Training Coach**.

## What you can do today

- **Authenticated Self-Hosted Endurain Connection**: Connect via your Endurain **API Key (`X-API-Key`)** or sign in via `/api/v1/auth/login` to obtain a **Bearer JWT** held solely in Electron `safeStorage` (your raw password is never saved). Connectivity is verified against `GET /api/v1/profile`.
- **Browse Real Activities, Gear & Health Metrics**: Fetch live workouts (`/api/v1/activities`), equipment mileage (`/api/v1/gears`), and daily health indicators (`/api/v1/health/stats/daily`, weight, sleep, steps) directly from your Endurain server.
- **Upload & Export `.fit`, `.gpx`, and `.tcx` Workouts**: Upload real workout files directly to `/api/v1/activities/upload` (`multipart/form-data`) and export GPX/TCX (`/api/v1/activities/:id/export`) or original recordings (`/api/v1/activities/:id/file`).
- **Strictly On-Device (`local_only`) AI Training Coach**: Invoke Nimi's `coach` text slot (`allowed_routes: [local]`) on demand to analyze weekly mileage trends, heart-rate load, gear rotation, and recovery without ever uploading sensitive health data to cloud AI models.

## Companion scope vs. full upstream server

- This app is a **lightweight native API companion**, not a bundled PostgreSQL/FastAPI Endurain server. Automated Strava/Garmin background sync jobs, user administration, social feeds, and server settings remain hosted on your Endurain server.
- Zero synthetic starter workouts or mock gear items are generated on startup.

## Sensitive health data, credentials, and privacy

- **Health Data Isolation**: Activities, heart rate, weight, sleep, and step metrics are **never** written to unencrypted browser `localStorage`. All loaded health data resides in volatile memory and is cleared immediately on disconnect, Nimi sign-out, access revocation (`snapshot.revoked`), or account switch (`view.viewKey` change).
- **Local-Only AI Guarantee**: The `coach` AI slot enforces `local_only: true` and `allowed_routes: [local]` so sensitive health records stay strictly on your local Nimi device. AI training insights are informational only and are not medical advice.
- **Credential Custody**: Your Endurain API key or Bearer JWT is encrypted via Electron `safeStorage` (`endurain-companion/connection.json`, atomic `0600` writes) and injected solely by the origin-allowlisted main-process proxy.

## Limits and help

- Administrative routes (`/api/v1/server-settings/*`, `/api/v1/users/*`, `/api/v1/profile/api-keys*`) are blocked by the companion proxy.
- Adapted under the GNU Affero General Public License v3.0 (AGPL-3.0-only) from [Endurain](https://github.com/joaovitoriasilva/endurain). Report Nimi companion issues at [nimiplatform/endurain](https://github.com/nimiplatform/endurain/issues).
