"""Canonical Tamil Nadu district metadata loader.

The project already maintains the 38-district master list (names, coordinates,
regions) in JavaScript for the backend. To avoid drift between the web app and
the data pipeline, this module parses that same file instead of duplicating the
coordinates in Python.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import TypedDict


class District(TypedDict):
    name: str
    lat: float
    lng: float
    region: str


PROJECT_ROOT = Path(__file__).resolve().parents[1]
DISTRICTS_JS = PROJECT_ROOT / "backend" / "data" / "districts.js"

_DISTRICT_PATTERN = re.compile(
    r"\{\s*name:\s*'(?P<name>[^']+)'\s*,\s*"
    r"lat:\s*(?P<lat>-?\d+(?:\.\d+)?)\s*,\s*"
    r"lng:\s*(?P<lng>-?\d+(?:\.\d+)?)\s*,\s*"
    r"region:\s*'(?P<region>[^']+)'\s*\}"
)


def load_districts(path: Path | None = None) -> list[District]:
    """Return the 38 districts from the backend master file."""

    source = Path(path) if path else DISTRICTS_JS
    if not source.exists():
        raise FileNotFoundError(f"District master file not found: {source}")

    text = source.read_text(encoding="utf-8")
    districts: list[District] = [
        {
            "name": match.group("name"),
            "lat": float(match.group("lat")),
            "lng": float(match.group("lng")),
            "region": match.group("region"),
        }
        for match in _DISTRICT_PATTERN.finditer(text)
    ]

    if len(districts) != 38:
        raise ValueError(
            f"Expected 38 districts in {source}, parsed {len(districts)}. "
            "The backend master format may have changed."
        )

    names = [district["name"] for district in districts]
    if len(set(names)) != len(names):
        raise ValueError("Duplicate district names found in the master file")

    return districts


if __name__ == "__main__":
    for item in load_districts():
        print(f"{item['name']:<18} {item['lat']:>8.4f} {item['lng']:>9.4f} {item['region']}")
