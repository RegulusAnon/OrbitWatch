"""OrbitWatch REST API, scheduled CelesTrak cache updates and static frontend."""
from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager, suppress
from datetime import datetime, timezone
from pathlib import Path

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .catalog import Catalog
from .config import ALLOWED_GROUPS, Settings
from .orbits import details, next_passes, parse_utc
from .tle import TLEError

logging.basicConfig(level=logging.INFO)
settings = Settings()
catalog = Catalog(settings)


async def refresh_worker() -> None:
    """Refresh only configured default groups; maintain last-known-good cache on failure."""
    while True:
        for group in settings.default_groups:
            if group in ALLOWED_GROUPS:
                await catalog.refresh(group)
                await asyncio.sleep(1)
        await asyncio.sleep(settings.refresh_hours * 3600)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await catalog.open()
    worker = asyncio.create_task(refresh_worker())
    try:
        yield
    finally:
        worker.cancel()
        with suppress(asyncio.CancelledError):
            await worker
        await catalog.close()


app = FastAPI(
    title="OrbitWatch API", version="1.0.0", lifespan=lifespan,
    description="Self-hosted SGP4 satellite tracker. Element sets are not live telemetry.",
)


def require_admin(authorization: str | None = Header(default=None)) -> None:
    """Empty token allowed for single-user local installs; set ADMIN_TOKEN on the internet."""
    if settings.admin_token:
        import hmac
        expected = "Bearer " + settings.admin_token
        if not authorization or not hmac.compare_digest(authorization, expected):
            raise HTTPException(status_code=401, detail="Admin token required")


class TLEInput(BaseModel):
    text: str = Field(min_length=10, max_length=1_000_000)


@app.get("/api/health")
async def health():
    return {"status": "ok", "utc": datetime.now(timezone.utc).isoformat(),
            "cached_groups": list(catalog.by_group)}


@app.get("/api/groups")
async def groups():
    return [{"slug": slug, "label": label, "loaded": slug in catalog.by_group,
             **catalog.meta.get(slug, {})} for slug, label in ALLOWED_GROUPS.items()] + [
            {"slug": "manual", "label": "Manual TLE", "loaded": bool(catalog.manual),
             "count": len(catalog.manual)}]


@app.post("/api/groups/{group}/refresh", dependencies=[Depends(require_admin)])
async def refresh(group: str):
    if group not in ALLOWED_GROUPS:
        raise HTTPException(status_code=404, detail="Unknown CelesTrak group")
    return await catalog.refresh(group)


@app.get("/api/satellites")
async def satellites(q: str = Query(default="", max_length=120),
                     group: str = Query(default="", max_length=32),
                     operator: str = Query(default="", max_length=100),
                     limit: int = Query(default=2000, ge=1, le=20000),
                     offset: int = Query(default=0, ge=0)):
    data = catalog.all()
    if group:
        data = [x for x in data if group.lower() in x["groups"]]
    if q:
        needle = q.casefold().strip()
        data = [x for x in data if needle in x["name"].casefold() or needle in str(x["id"])]
    if operator:
        data = [x for x in data if operator.casefold() in x["operator"].casefold()]
    return {"total": len(data), "items": data[offset:offset + limit],
            "offset": offset, "limit": limit}


@app.get("/api/satellites/{sat_id}")
async def satellite_detail(sat_id: int):
    item = catalog.get(sat_id)
    if item is None:
        raise HTTPException(404, "Satellite not found in cache")
    return item


@app.post("/api/import/tle", dependencies=[Depends(require_admin)])
async def upload_tle(body: TLEInput):
    try:
        number = await catalog.import_tle(body.text)
        return {"imported": number, "status": "ok"}
    except TLEError as exc:
        raise HTTPException(422, str(exc)) from exc


def validate_location(lat: float | None, lon: float | None) -> None:
    if (lat is None) != (lon is None):
        raise HTTPException(422, "Supply both lat and lon")
    if lat is not None and not (-90 <= lat <= 90 and -180 <= lon <= 180):
        raise HTTPException(422, "Latitude/longitude out of range")


def lookup(sat_id: int) -> dict:
    sat = catalog.get(sat_id)
    if sat is None:
        raise HTTPException(404, "Satellite not found")
    return sat


@app.get("/api/position/{sat_id}")
async def position(sat_id: int, at: str | None = None,
                   lat: float | None = None, lon: float | None = None):
    validate_location(lat, lon)
    try:
        return details(lookup(sat_id), parse_utc(at), lat, lon)
    except (ValueError, ArithmeticError) as exc:
        raise HTTPException(422, f"Propagation failed: {exc}") from exc


@app.get("/api/positions")
async def positions(ids: str = Query(max_length=400), at: str | None = None):
    """Multiple positions (up to 50) in one request."""
    try:
        split = [int(x) for x in ids.split(",") if x.strip()]
        if not 1 <= len(split) <= 50:
            raise ValueError("Use 1..50 satellite IDs")
        when = parse_utc(at)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    output = []
    for sat_id in split:
        try:
            output.append(details(lookup(sat_id), when))
        except (ValueError, ArithmeticError):
            continue
    return {"time": when.isoformat(), "items": output}


@app.get("/api/passes/{sat_id}")
async def passes(sat_id: int,
                 lat: float = Query(ge=-90, le=90), lon: float = Query(ge=-180, le=180),
                 at: str | None = None, hours: int = Query(default=48, ge=1, le=168),
                 min_elevation: float = Query(default=10, ge=0, le=89)):
    try:
        start = parse_utc(at)
        return {"id": sat_id, "start": start.isoformat(), "hours": hours,
                "min_elevation_deg": min_elevation,
                "passes": next_passes(lookup(sat_id), lat, lon, start, hours, min_elevation)}
    except (ValueError, ArithmeticError) as exc:
        raise HTTPException(422, f"Pass prediction failed: {exc}") from exc


STATIC = Path(__file__).resolve().parents[1] / "static"
if STATIC.exists():
    app.mount("/assets", StaticFiles(directory=STATIC / "assets"), name="assets")

    @app.get("/earth.jpg", include_in_schema=False)
    async def earth_texture():
        return FileResponse(STATIC / "earth.jpg", media_type="image/jpeg")

    @app.get("/", include_in_schema=False)
    async def index():
        return FileResponse(STATIC / "index.html")

    @app.get("/{path:path}", include_in_schema=False)
    async def spa(path: str):
        # Unknown /api/... must stay 404 instead of showing the SPA.
        if path.startswith("api/"):
            raise HTTPException(404)
        return FileResponse(STATIC / "index.html")
