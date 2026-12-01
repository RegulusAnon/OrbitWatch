# 🛰️ OrbitWatch — Open-source satellite tracking

[Português](../README.md) · [English](README.en.md) · [Español](README.es.md) · [Français](README.fr.md) · [Русский](README.ru.md)

**OrbitWatch** is a self-hosted web application for exploring Earth-orbiting satellites on an interactive 3D globe. It predicts positions, displays satellite orbits and Earth ground tracks, and estimates passes over a chosen observer location. Original application code is licensed under **MIT**.

> **Accuracy note:** These are SGP4/SDP4 predictions from public orbital element sets, **not live ranging or radar telemetry**. Older elements are less reliable. Orbital altitude is compressed visually on the 3D globe; numerical results use real kilometers.

## Features

- Interactive Earth 3D visualization powered by Three.js, with clickable satellites, zoom, orbit trails and ground tracks.
- Client-side `satellite.js` propagation and Python `Skyfield` calculations on the API server.
- Search by satellite name or NORAD catalog number; filter by group and inferred operator.
- Real-time clock, UTC display, time travel from −24 to +24 hours.
- Observer coordinates or browser geolocation, local azimuth/elevation/range and next passes over 48 hours.
- CelesTrak GP/OMM JSON source (including catalog IDs beyond the classic 5-digit TLE limit), plus upload of traditional 2LE/3LE sets including Alpha-5.
- Persistent local JSON cache, periodic refresh, light/dark UI, responsive layout and documented REST API.
- Admin bearer-token option for write endpoints and Docker-based one-command deployment.

## Installation — Docker (recommended)

Install Docker Engine and Docker Compose v2. In the project directory run:

```bash
docker compose up --build -d
```

Open **http://localhost:8000** to see the interface or **http://localhost:8000/docs** for interactive API documentation. `docker compose logs -f orbitwatch` displays logs; `docker compose down` stops the service. Docker stores the catalog in the persistent `orbitwatch_data` volume. The first load requires an internet connection and may initially show an empty catalog while the CelesTrak requests complete; the UI polls automatically.

### Included demonstration catalog

On boot, the server downloads the `stations`, `visual`, `gps-ops` and `weather` groups. These commonly include the **ISS (NORAD 25544)**, **Hubble (20580)**, **NOAA-19 (33591)** and operational GPS satellites, subject to current upstream availability. See [example watchlist](../examples/watchlist.json). Select **Starlink** in the group-import dropdown to request that larger group on demand. No supposedly current TLEs are hardcoded. The included [2019 ISS TLE sample](../examples/sample-historical-iss.tle) is for parser testing only and must not be used for present-day tracking.

## Configuration

Copy `.env.example` to `.env` before deploying if you need custom settings:

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8000` | HTTP port |
| `BIND_ADDRESS` | `127.0.0.1` | Local-only binding by default |
| `DEFAULT_GROUPS` | `stations,visual,gps-ops,weather` | Automatically loaded groups |
| `TLE_REFRESH_HOURS` | `6` | Minimum 2 hours; default polling interval |
| `MAX_OBJECTS_PER_GROUP` | `15000` | Maximum records cached per group |
| `ADMIN_TOKEN` | empty | Protects import and refresh operations; **set for public deployments** |
| `DATA_DIR` | `/data` in Docker | Writable persistence location |

The server keeps the last valid cache if the upstream source fails. Manual refresh also obeys the configured minimum interval. CelesTrak data/service terms are independent from the MIT source-code license: see [CelesTrak usage policy](https://celestrak.org/usage-policy.php).

## Usage guide

1. Wait for groups to load and search for a satellite name or NORAD number, or select a group.
2. Click a satellite on the globe or catalog to see altitude, inertial speed, inclination, orbital period, coordinates and element-set epoch.
3. Enter latitude/longitude or grant browser geolocation permission on `localhost` or HTTPS.
4. View azimuth, elevation, range and predicted passes above 10° over the next 48 hours.
5. Use the time slider and **Now** to switch between predicted future/past times and the current moment.
6. Upload standard two- or three-line TLE sets by pasting them or choosing a `.tle`/`.txt` file. Imports remain in local persistent storage.

Operator names are **inferred heuristically from object names**, not a verified ownership registry. The browser renders up to 1,200 satellites for performance; the full catalog is still searchable.

## REST API

| Method | Endpoint | Result |
|---|---|---|
| `GET` | `/api/health` | Service health |
| `GET` | `/api/groups` | Catalog groups/cache status |
| `GET` | `/api/satellites?q=ISS&limit=50` | Search, group/operator filtering, pagination |
| `GET` | `/api/satellites/25544` | Full orbital record |
| `GET` | `/api/position/25544?lat=40&lon=-74` | Current or requested position and observer angles |
| `GET` | `/api/positions?ids=25544,20580` | Batched positions (maximum 50 IDs) |
| `GET` | `/api/passes/25544?lat=40&lon=-74&hours=48` | Next passes |
| `POST` | `/api/groups/starlink/refresh` | Fetch/check an allowed group |
| `POST` | `/api/import/tle` | JSON body `{"text":"<TLE text>"}` |

```bash
curl 'http://localhost:8000/api/position/25544?lat=40.7&lon=-74.0'
curl 'http://localhost:8000/api/passes/25544?lat=40.7&lon=-74.0&hours=48'
```

If an `ADMIN_TOKEN` is configured, include `Authorization: Bearer YOUR_TOKEN` on POST requests.

## Local development without Docker

Requirements: Python 3.12+, Node.js 22+.

```bash
python -m venv .venv
source .venv/bin/activate           # Windows: .venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
export DATA_DIR=./data              # PowerShell: $env:DATA_DIR='./data'
cd backend && uvicorn app.main:app --reload --port 8000
```

In another terminal:

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173**; Vite proxies `/api` requests to the Python backend. Test with `PYTHONPATH=backend pytest -q tests` (install pytest first) and, in the frontend directory, `npm run check && npm run build`. GitHub Actions runs backend tests and frontend checks automatically.

## Architecture, security, contributing, licensing

`FastAPI` handles a size-limited CelesTrak fetch with a fixed group allowlist, persists normalized elements atomically and calculates position/pass API responses using `Skyfield`. `Three.js` draws the bundled NASA Earth texture, points, current orbit and ground track; `satellite.js` propagates positions between server requests. See [ARCHITECTURE.md](ARCHITECTURE.md). Built frontend assets are **self-hosted without a runtime CDN**. Existing cached elements can be used without an upstream connection, but they grow stale.

By default the service is only accessible at `127.0.0.1`. To publish it on the internet, configure a strong `ADMIN_TOKEN`, HTTPS, upstream authentication/rate limits and a reverse proxy; see [SECURITY.md](../SECURITY.md). Observer coordinates are stored in this browser's localStorage and sent only to your own backend to predict passes, not to CelesTrak.

To contribute, open an issue, fork, create a feature branch, include relevant tests and submit a pull request; follow [CONTRIBUTING.md](../CONTRIBUTING.md). Original code: [MIT LICENSE](../LICENSE). Data/image/dependency credits: [ATTRIBUTION.md](../ATTRIBUTION.md).

### Publish to GitHub

Create an empty public GitHub repository and run from the extracted project directory:

```bash
git init && git add . && git commit -m "Initial OrbitWatch release"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/orbitwatch.git
git push -u origin main
```

GitHub Pages alone cannot host the Python API; use Docker/another Python host for the backend.

**Powered by Pantheon Team © 2026** · OrbitWatch 1.0.0 · MIT
