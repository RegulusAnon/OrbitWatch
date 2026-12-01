"""Skyfield SGP4/SDP4 propagation and observer-relative predictions.

Positions are computed at UTC instants. They are predictions from element sets,
not live telemetry; accuracy degrades as the element epoch gets older.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from math import pi, sqrt

from skyfield.api import EarthSatellite, load, wgs84

TS = load.timescale(builtin=True)


def parse_utc(value: str | None) -> datetime:
    if not value:
        return datetime.now(timezone.utc)
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            raise ValueError("UTC time must include an offset or Z")
        return dt.astimezone(timezone.utc)
    except (TypeError, ValueError) as exc:
        raise ValueError("Invalid time; use ISO 8601 with Z or a UTC offset") from exc


def build_satellite(item: dict) -> EarthSatellite:
    if item.get("format") == "omm":
        return EarthSatellite.from_omm(TS, item["elements"])
    return EarthSatellite(item["line1"], item["line2"], item["name"], TS)


def details(item: dict, at: datetime, lat: float | None = None,
            lon: float | None = None, altitude_m: float = 0) -> dict:
    sat = build_satellite(item)
    t = TS.from_datetime(at)
    state = sat.at(t)
    subpoint = wgs84.subpoint(state)
    v = state.velocity.km_per_s
    speed = sqrt(sum(float(x)**2 for x in v))
    epoch = sat.epoch.utc_datetime().astimezone(timezone.utc)
    age_days = (at - epoch).total_seconds() / 86400
    rate = float(sat.model.no_kozai)  # rad/min
    data = {
        "id": item["id"], "name": item["name"], "time": at.isoformat(),
        "latitude_deg": round(float(subpoint.latitude.degrees), 6),
        "longitude_deg": round(float(subpoint.longitude.degrees), 6),
        "altitude_km": round(float(subpoint.elevation.km), 3),
        "velocity_km_s": round(speed, 5),
        "period_minutes": round(2 * pi / rate, 3) if rate > 0 else None,
        "inclination_deg": round(float(sat.model.inclo) * 180 / pi, 3),
        "element_epoch": epoch.isoformat(),
        "element_age_days": round(age_days, 2),
        "stale_elements": abs(age_days) > 14,
        "observer": None,
    }
    if lat is not None and lon is not None:
        site = wgs84.latlon(lat, lon, elevation_m=altitude_m)
        topocentric = (sat - site).at(t)
        elevation, azimuth, range_distance = topocentric.altaz()
        data["observer"] = {
            "latitude_deg": lat, "longitude_deg": lon,
            "azimuth_deg": round(float(azimuth.degrees), 3),
            "elevation_deg": round(float(elevation.degrees), 3),
            "range_km": round(float(range_distance.km), 3),
            "above_horizon": elevation.degrees > 0,
        }
    return data


def next_passes(item: dict, lat: float, lon: float, start: datetime,
                hours: int = 48, min_elevation: float = 10) -> list[dict]:
    sat = build_satellite(item)
    site = wgs84.latlon(lat, lon)
    times, events = sat.find_events(
        site, TS.from_datetime(start), TS.from_datetime(start + timedelta(hours=hours)),
        altitude_degrees=min_elevation,
    )
    results: list[dict] = []
    current: dict | None = None
    for t, event in zip(times, events):
        moment = t.utc_datetime().astimezone(timezone.utc).isoformat()
        kind = int(event)
        if kind == 0:
            current = {"rise": moment, "peak": None, "set": None,
                       "max_elevation_deg": None}
        elif kind == 1 and current is not None:
            el, az, _ = (sat - site).at(t).altaz()
            if current["peak"] is None or float(el.degrees) > (current["max_elevation_deg"] or -90):
                current["peak"] = moment
                current["max_elevation_deg"] = round(float(el.degrees), 2)
                current["peak_azimuth_deg"] = round(float(az.degrees), 2)
        elif kind == 2 and current is not None:
            current["set"] = moment
            if current["peak"]:
                results.append(current)
            current = None
        if len(results) >= 12:
            break
    return results
