"""Persistent atomic JSON cache, safe CelesTrak group fetcher and catalog index."""
from __future__ import annotations

import asyncio
import json
import logging
import os
from datetime import datetime, timezone, timedelta
from pathlib import Path

import httpx

from .config import ALLOWED_GROUPS, Settings
from .tle import parse_tle

logger = logging.getLogger(__name__)


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def operator_for(name: str) -> str:
    """Inferred from names, *not* an authoritative CelesTrak operator field."""
    n = name.upper()
    for prefix, operator in (
        ("STARLINK", "SpaceX"), ("ONEWEB", "Eutelsat OneWeb"),
        ("GPS", "US Space Force"), ("GLONASS", "Roscosmos"),
        ("GALILEO", "EU / EUSPA"), ("BEIDOU", "China / BDS"),
        ("NOAA", "NOAA"), ("GOES", "NOAA"), ("SENTINEL", "ESA / Copernicus"),
        ("IRIDIUM", "Iridium"), ("ISS", "International partnership"),
        ("HST", "NASA / ESA"), ("HUBBLE", "NASA / ESA"),
        ("TIANGONG", "China Manned Space Agency"),
        ("CSS", "China Manned Space Agency"),
    ):
        if n.startswith(prefix):
            return operator
    return "Unknown / unspecified"


def normalize_omm(fields: dict, group: str) -> dict:
    sat_id = int(fields["NORAD_CAT_ID"])
    name = str(fields.get("OBJECT_NAME") or f"NORAD {sat_id}")
    return {
        "id": sat_id, "name": name, "source": "CelesTrak", "format": "omm",
        "groups": [group], "operator": operator_for(name),
        "operator_inferred": True, "epoch": str(fields.get("EPOCH", "")),
        "elements": fields,
    }


class Catalog:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.path: Path = settings.data_dir / "catalog.json"
        self.meta: dict[str, dict] = {}
        self.by_group: dict[str, list[dict]] = {}
        self.manual: list[dict] = []
        self.locks: dict[str, asyncio.Lock] = {}
        self._write_lock = asyncio.Lock()
        self.client: httpx.AsyncClient | None = None

    async def open(self) -> None:
        self.settings.data_dir.mkdir(parents=True, exist_ok=True)
        if self.path.exists():
            try:
                data = json.loads(self.path.read_text(encoding="utf-8"))
                self.meta = data.get("meta", {})
                self.by_group = data.get("by_group", {})
                self.manual = data.get("manual", [])
            except (ValueError, OSError, TypeError):
                logger.exception("Cache file cannot be loaded; retaining a backup")
                # Never overwrite a corrupt cache until a successful update.
                self.path.rename(self.path.with_suffix(".invalid.json"))
        self.client = httpx.AsyncClient(
            follow_redirects=False, timeout=httpx.Timeout(35.0, connect=8.0),
            headers={"User-Agent": "OrbitWatch/1.0 (+self-hosted community project)",
                     "Accept": "application/json"},
        )

    async def close(self) -> None:
        if self.client:
            await self.client.aclose()

    async def save(self) -> None:
        async with self._write_lock:
            tmp = self.path.with_suffix(".tmp")
            data = {"meta": self.meta, "by_group": self.by_group, "manual": self.manual}
            tmp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            os.replace(tmp, self.path)

    async def refresh(self, group: str, force: bool = False) -> dict:
        if group not in ALLOWED_GROUPS:
            raise ValueError(f"Unsupported group: {group}")
        lock = self.locks.setdefault(group, asyncio.Lock())
        async with lock:
            state = self.meta.get(group, {})
            previous = state.get("fetched_at")
            if previous:
                try:
                    age = utcnow() - datetime.fromisoformat(previous)
                    if age < timedelta(hours=self.settings.refresh_hours):
                        return {"group": group, "status": "cached", "count": len(self.by_group.get(group, []))}
                except ValueError:
                    pass
            if not self.client:
                raise RuntimeError("HTTP client not initialized")
            try:
                async with self.client.stream(
                    "GET", self.settings.celestrak_base,
                    params={"GROUP": group.upper(), "FORMAT": "JSON"},
                ) as res:
                    res.raise_for_status()
                    chunks = bytearray()
                    async for chunk in res.aiter_bytes():
                        chunks.extend(chunk)
                        if len(chunks) > self.settings.max_response_bytes:
                            raise ValueError("Upstream response exceeded configured size cap")
                payload = json.loads(chunks)
                if not isinstance(payload, list) or not payload:
                    raise ValueError("Empty or invalid CelesTrak response")
                parsed = []
                for row in payload[:self.settings.max_objects_per_group]:
                    try:
                        parsed.append(normalize_omm(row, group))
                    except (KeyError, TypeError, ValueError):
                        logger.debug("Skipping malformed catalog entry")
                if not parsed:
                    raise ValueError("No valid orbital elements in upstream response")
                self.by_group[group] = parsed
                self.meta[group] = {"fetched_at": utcnow().isoformat(),
                                    "count": len(parsed), "error": None}
                await self.save()
                logger.info("Loaded group %s (%s satellites)", group, len(parsed))
                return {"group": group, "status": "updated", "count": len(parsed)}
            except (httpx.HTTPError, ValueError, json.JSONDecodeError) as exc:
                logger.warning("Group %s fetch failed: %s", group, exc)
                self.meta.setdefault(group, {})["error"] = str(exc)[:150]
                await self.save()
                return {"group": group, "status": "error", "error": str(exc)[:150],
                        "count": len(self.by_group.get(group, []))}

    async def import_tle(self, content: str) -> int:
        entries = parse_tle(content)
        by_id = {int(s["id"]): s for s in self.manual}
        for sat in entries:
            by_id[sat.norad_id] = {
                "id": sat.norad_id, "name": sat.name, "source": "Manual TLE",
                "format": "tle", "groups": ["manual"],
                "operator": operator_for(sat.name), "operator_inferred": True,
                "epoch": "", "line1": sat.line1, "line2": sat.line2,
            }
        self.manual = list(by_id.values())
        await self.save()
        return len(entries)

    def all(self) -> list[dict]:
        records: dict[int, dict] = {}
        for group in self.by_group:
            for value in self.by_group[group]:
                ident = value["id"]
                if ident in records:
                    old = records[ident]
                    old["groups"] = sorted(set(old["groups"] + value["groups"]))
                    if value.get("epoch", "") > old.get("epoch", ""):
                        value = {**value, "groups": old["groups"]}
                        records[ident] = value
                else:
                    records[ident] = {**value, "groups": list(value["groups"])}
        for manual in self.manual:
            records[manual["id"]] = dict(manual)  # User's imported TLE takes priority.
        return sorted(records.values(), key=lambda x: x["name"].casefold())

    def get(self, sat_id: int) -> dict | None:
        return next((sat for sat in self.all() if sat["id"] == sat_id), None)
