# OrbitWatch technical architecture

## Data flow

```
CelesTrak (GP/OMM JSON) ──HTTPS, every >= 6h──┐
                                              ├── FastAPI / Catalog ── atomic catalog.json (/data)
User-supplied 2LE/3LE ──POST /api/import/tle──┘             │
                                                            ├── Skyfield (SGP4/SDP4)
                                                            │    • /api/position/{id}
                                                            │    • /api/positions
                                                            │    • /api/passes/{id}
                                                            └── Vite-bundled static app
                                                                 • satellite.js SGP4 updates
                                                                 • Three.js Earth + orbit/track
                                                                 • observer / time filters
```

## Spatial coordinates and accuracy

- Skyfield computes geocentric state and WGS84 ground position from TLE/OMM SGP4/SDP4. Speeds are inertial magnitudes in kilometers per second.
- The web client uses `satellite.js` to propagate the same sets, converts ECI to ECEF/geodetic and plots them on a **static Earth-fixed texture**. The selected 3D orbit line is sampled as positions over time; it is **not** a fixed Keplerian ellipse.
- Angular coordinates are not distorted. **3D orbital altitude is deliberately log-compressed** to make low and high orbits visible simultaneously. Actual altitude is shown numerically and via API. The ground track is sampled on the WGS84-like rendering sphere, while textual altitudes are WGS84 ellipsoid heights.
- `next_passes` calls `EarthSatellite.find_events` over a 48-hour interval. The thresholds are geometric elevation, not terrain/horizon masking, refraction, cloud cover or apparent optical visibility. The default minimum elevation is 10°.
- No live ranging/GNSS tracking or orbital correction is performed. A TLE/OMM is a snapshot of mean orbital elements. Predictions degrade with age. A 14-day warning is heuristic, not a guarantee of acceptable precision.
- A geographic observer position is used only for local look angles and backend pass predictions.

## Data integrity and safety

- Upstream data is fetched only from `https://celestrak.org/NORAD/elements/gp.php`, using a fixed group allowlist, JSON/OMM, a response size limit and persistent cache.
- The background worker checks configured groups no more often than `TLE_REFRESH_HOURS` (minimum 2h). Failed refreshes preserve last-known-good orbital elements. A restart reuses persisted cache.
- Manual import requires valid TLE checksum; handles 2-line/3-line sets and Alpha-5 catalog IDs. Manual TLE takes precedence over a duplicate CelesTrak NORAD entry.
- Import and refresh writes are protected by `ADMIN_TOKEN` when configured. Exposing the backend on public networks without this is not recommended.
- OMM data supports catalog numbers beyond the 5-digit limit of classic TLE. More than a thousand simultaneous satellites may strain low-power GPUs; the frontend caps displayed objects at 1,200, while the REST API can return more.
- Source groups and operator labels are not a verified operator taxonomy. Operators are inferred from object names and labeled accordingly. Some satellite groups overlap; the catalog merges them by NORAD number.

## Development extension points

- Additional input types: `catalog.py` adapters with record shape `{id,name,format,groups,operator,...}`.
- Additional algorithms: `orbits.py`; ensure consistency with `propagation.js`.
- New layer overlays and interaction: `frontend/src/globe.js`.
- Responsive UI, filters and controls: `frontend/src/main.js`, `style.css`.
- Auth/multi-user deployment: protect GET routes at reverse proxy or extend FastAPI OAuth/JWT.

Powered by Pantheon Team.
