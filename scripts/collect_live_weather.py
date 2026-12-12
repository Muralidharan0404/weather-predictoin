"""Collect live Open-Meteo current weather for all Tamil Nadu districts."""

from __future__ import annotations

import argparse
import json
import logging
import math
import sys
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from live_pipeline import (
    OPEN_METEO_ENDPOINT,
    TIMEZONE,
    LiveWeatherError,
    fetch_forecast,
)
from tn_districts import District, load_districts

PROJECT_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUTPUT_DIR = PROJECT_ROOT / "data" / "observations"
DEFAULT_LOG_FILE = PROJECT_ROOT / "logs" / "weather_collector.log"
SOURCE = "Open-Meteo Forecast API"
KOLKATA = ZoneInfo(TIMEZONE)

log = logging.getLogger("weather_collector")


def _parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Collect live Open-Meteo current weather for Tamil Nadu districts."
    )
    parser.add_argument(
        "--district",
        action="append",
        default=None,
        help="Collect only this district; repeat for multiple districts. Default: all 38.",
    )
    parser.add_argument("--endpoint", default=OPEN_METEO_ENDPOINT)
    parser.add_argument("--timeout", type=float, default=15.0)
    parser.add_argument("--retries", type=int, default=2)
    parser.add_argument("--workers", type=int, default=6)
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR)
    parser.add_argument("--log-file", type=Path, default=DEFAULT_LOG_FILE)
    return parser.parse_args()


def _setup_logging(log_file: Path) -> None:
    log_file.parent.mkdir(parents=True, exist_ok=True)
    formatter = logging.Formatter("%(asctime)s %(levelname)s %(message)s")
    file_handler = RotatingFileHandler(
        log_file,
        maxBytes=5_000_000,
        backupCount=5,
        encoding="utf-8",
    )
    file_handler.setFormatter(formatter)
    stream_handler = logging.StreamHandler()
    stream_handler.setFormatter(formatter)
    log.setLevel(logging.INFO)
    log.handlers.clear()
    log.addHandler(file_handler)
    log.addHandler(stream_handler)
    log.propagate = False


def _select_districts(
    all_districts: list[District], names: list[str] | None
) -> tuple[list[District], list[str]]:
    if not names:
        return all_districts, []
    by_name = {district["name"].lower(): district for district in all_districts}
    selected: list[District] = []
    invalid: list[str] = []
    for name in names:
        match = by_name.get(name.strip().lower())
        if match:
            selected.append(match)
        else:
            invalid.append(name)
    return selected, invalid


def _parse_observation_time(raw: str, district: str) -> datetime:
    if not isinstance(raw, str) or not raw.strip():
        raise LiveWeatherError(
            "Open-Meteo did not return a current observation timestamp",
            {"district": district},
        )
    try:
        parsed = datetime.fromisoformat(raw)
    except ValueError as exc:
        raise LiveWeatherError(
            "Open-Meteo returned an invalid current observation timestamp",
            {"district": district, "observation_time": raw},
        ) from exc
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=KOLKATA)
    return parsed.astimezone(KOLKATA)


def _collected_at(metadata: dict[str, Any]) -> str:
    fetched_at = metadata.get("fetched_at")
    if isinstance(fetched_at, str):
        try:
            return datetime.fromisoformat(fetched_at).astimezone(KOLKATA).isoformat(
                timespec="seconds"
            )
        except ValueError:
            pass
    return datetime.now(KOLKATA).isoformat(timespec="seconds")


def _required_number(
    current: dict[str, Any], key: str, label: str, district: str
) -> float:
    value = current.get(key)
    try:
        number = float(value)
    except (TypeError, ValueError) as exc:
        raise LiveWeatherError(
            f"Open-Meteo current data is missing {label}",
            {"district": district, "field": key},
        ) from exc
    if not math.isfinite(number):
        raise LiveWeatherError(
            f"Open-Meteo current data has a non-finite {label}",
            {"district": district, "field": key, "value": value},
        )
    return number


def _build_record(
    district: District, payload: dict[str, Any], metadata: dict[str, Any]
) -> dict[str, Any]:
    current = payload.get("current") or {}
    observed = _parse_observation_time(current.get("time"), district["name"])
    return {
        "district": district["name"],
        "latitude": float(district["lat"]),
        "longitude": float(district["lng"]),
        "observation_time": observed.isoformat(),
        "collected_at": _collected_at(metadata),
        "temperature": _required_number(
            current, "temperature_2m", "temperature", district["name"]
        ),
        "humidity": _required_number(
            current, "relative_humidity_2m", "relative humidity", district["name"]
        ),
        "precipitation": _required_number(
            current, "precipitation", "precipitation", district["name"]
        ),
        "wind_speed": _required_number(
            current, "wind_speed_10m", "wind speed", district["name"]
        ),
        "wind_direction": _required_number(
            current, "wind_direction_10m", "wind direction", district["name"]
        ),
        "pressure": _required_number(
            current, "surface_pressure", "surface pressure", district["name"]
        ),
        "cloud_cover": _required_number(
            current, "cloud_cover", "cloud cover", district["name"]
        ),
        "source": SOURCE,
    }


def _collect_district(
    district: District, args: argparse.Namespace
) -> dict[str, Any]:
    payload, metadata = fetch_forecast(
        district,
        endpoint=args.endpoint,
        timeout_seconds=args.timeout,
        retries=args.retries,
    )
    return _build_record(district, payload, metadata)


def _load_seen_keys(path: Path) -> set[tuple[str, str]]:
    seen: set[tuple[str, str]] = set()
    if not path.exists():
        return seen
    with path.open("r", encoding="utf-8") as handle:
        for line_number, line in enumerate(handle, start=1):
            stripped = line.strip()
            if not stripped:
                continue
            try:
                item = json.loads(stripped)
            except json.JSONDecodeError as exc:
                log.warning(
                    "Ignoring malformed observation line %s:%s: %s",
                    path,
                    line_number,
                    exc,
                )
                continue
            district = item.get("district")
            observation_time = item.get("observation_time")
            if isinstance(district, str) and isinstance(observation_time, str):
                seen.add((district, observation_time))
    return seen


def _save_records(
    records: list[dict[str, Any]], output_dir: Path
) -> tuple[int, int, set[str]]:
    grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for record in records:
        grouped[str(record["observation_time"])[:10]].append(record)

    saved = 0
    duplicates = 0
    failed: set[str] = set()
    for day, items in sorted(grouped.items()):
        path = output_dir / f"live_weather_{day}.jsonl"
        try:
            seen = _load_seen_keys(path)
        except OSError as exc:
            for item in items:
                failed.add(item["district"])
            log.error(
                "Cannot read observation file %s: %s; marking %d district(s) failed",
                path,
                exc,
                len(items),
            )
            continue

        try:
            with path.open("a", encoding="utf-8", newline="\n") as handle:
                for record in sorted(items, key=lambda item: item["district"]):
                    key = (record["district"], record["observation_time"])
                    if key in seen:
                        duplicates += 1
                        log.info(
                            "Duplicate skipped district=%s observation_time=%s",
                            record["district"],
                            record["observation_time"],
                        )
                        continue
                    line = json.dumps(
                        record, ensure_ascii=False, separators=(",", ":")
                    )
                    try:
                        handle.write(f"{line}\n")
                        handle.flush()
                    except OSError as exc:
                        failed.add(record["district"])
                        log.error(
                            "Failed to save district=%s observation_time=%s: %s",
                            record["district"],
                            record["observation_time"],
                            exc,
                        )
                        continue
                    seen.add(key)
                    saved += 1
                    log.info(
                        "Saved district=%s observation_time=%s file=%s",
                        record["district"],
                        record["observation_time"],
                        path,
                    )
        except OSError as exc:
            for item in items:
                failed.add(item["district"])
            log.error(
                "Cannot write observation file %s: %s; marking %d district(s) failed",
                path,
                exc,
                len(items),
            )
    return saved, duplicates, failed


def main() -> int:
    args = _parse_args()
    try:
        _setup_logging(args.log_file)
    except OSError as exc:
        print(f"Cannot set up logging at {args.log_file}: {exc}", file=sys.stderr)
        return 1

    if args.workers < 1:
        log.error("--workers must be at least 1")
        return 1
    if args.timeout <= 0:
        log.error("--timeout must be greater than 0")
        return 1
    if args.retries < 0:
        log.error("--retries must be 0 or greater")
        return 1

    started = time.monotonic()
    try:
        all_districts = load_districts()
    except (OSError, ValueError) as exc:
        log.error("Cannot load district master list: %s", exc)
        return 1

    selected, invalid = _select_districts(all_districts, args.district)
    if invalid:
        log.error("Unknown district(s): %s", ", ".join(invalid))
        return 1
    if not selected:
        log.error("No districts selected")
        return 1

    try:
        args.output_dir.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        log.error("Cannot create observation directory %s: %s", args.output_dir, exc)
        return 1

    log.info(
        "Collector started districts=%d workers=%d timeout=%.1fs retries=%d output_dir=%s",
        len(selected),
        args.workers,
        args.timeout,
        args.retries,
        args.output_dir,
    )

    records: list[dict[str, Any]] = []
    failed: set[str] = set()
    workers = max(1, min(args.workers, len(selected)))
    with ThreadPoolExecutor(max_workers=workers) as executor:
        futures = {
            executor.submit(_collect_district, district, args): district
            for district in selected
        }
        for future in as_completed(futures):
            district = futures[future]
            try:
                record = future.result()
            except LiveWeatherError as exc:
                failed.add(district["name"])
                log.error(
                    "Collection failed district=%s error=%s details=%s",
                    district["name"],
                    exc,
                    json.dumps(exc.details, ensure_ascii=False, default=str),
                )
            except Exception as exc:
                failed.add(district["name"])
                log.exception(
                    "Collection failed district=%s error=%s",
                    district["name"],
                    exc,
                )
            else:
                records.append(record)
                log.info(
                    "Collected district=%s observation_time=%s",
                    district["name"],
                    record["observation_time"],
                )

    saved, duplicates, save_failed = _save_records(records, args.output_dir)
    failed.update(save_failed)
    duration = time.monotonic() - started
    summary = {
        "total_districts": len(selected),
        "successful_districts": len(selected) - len(failed),
        "failed_districts": len(failed),
        "failed_district_names": sorted(failed),
        "records_saved": saved,
        "duplicate_records": duplicates,
        "collection_duration_seconds": round(duration, 2),
        "output_dir": str(args.output_dir),
        "log_file": str(args.log_file),
    }
    log.info("Collection summary: %s", json.dumps(summary, ensure_ascii=False))
    return 0 if not failed else 1


if __name__ == "__main__":
    raise SystemExit(main())
