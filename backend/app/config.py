"""Environment configuration. All filesystem paths are container-friendly."""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Settings:
    data_dir: Path = Path(os.getenv("DATA_DIR", "/data"))
    celestrak_base: str = "https://celestrak.org/NORAD/elements/gp.php"
    refresh_hours: int = max(2, int(os.getenv("TLE_REFRESH_HOURS", "6")))
    default_groups: tuple[str, ...] = tuple(
        item.strip().lower() for item in os.getenv(
            "DEFAULT_GROUPS", "stations,visual,gps-ops,weather"
        ).split(",") if item.strip()
    )
    admin_token: str = os.getenv("ADMIN_TOKEN", "")
    max_objects_per_group: int = max(50, int(os.getenv("MAX_OBJECTS_PER_GROUP", "15000")))
    max_response_bytes: int = 20_000_000


# Fixed allowlist avoids arbitrary outbound URLs / SSRF through refresh endpoints.
ALLOWED_GROUPS = {
    "stations": "Space stations",
    "visual": "Bright objects",
    "gps-ops": "GPS (operational)",
    "glonass-ops": "GLONASS (operational)",
    "galileo": "Galileo",
    "beidou": "BeiDou",
    "weather": "Weather",
    "science": "Science",
    "resource": "Earth resources",
    "starlink": "Starlink",
    "oneweb": "OneWeb",
    "iridium": "Iridium",
    "geo": "Geosynchronous",
    "amateur": "Amateur radio",
}
