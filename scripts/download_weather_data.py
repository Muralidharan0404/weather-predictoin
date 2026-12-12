#!/usr/bin/env python3
"""Download genuine historical weather data for all 38 Tamil Nadu districts.

Data source
-----------
Open-Meteo Historical Weather API (ERA5 reanalysis), timezone Asia/Kolkata:
https://open-meteo.com/en/docs/historical-weather-api

For each district the ERA5 hourly variables below are downloaded for the
configured period (default 2015-01-01 .. 2025-12-31) in yearly chunks:

    temperature_2m, relative_humidity_2m, precipitation, rain,
    pressure_msl, cloud_cover, wind_speed_10m, wind_direction_10m

Raw hourly files are stored per district under ``data/raw/``. The hourly rows
are then aggregated to one record per district per day and written to
``data/processed/tamil_nadu_weather_2015_2025.csv``.

No random values are generated and no observations are imputed. If the API
omits an hour, that hour stays missing; the daily aggregate is computed from
the observations that exist, and missing values are reported by the validator.
"""

from __future__ import annotations

import argparse
import json
import math
import random
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any, Iterable

import numpy as np
import pandas as pd
import requests

from tn_districts import District, load_districts
from validate_dataset import (
    DEFAULT_REPORT,
    DATASET_METADATA,
    REQUIRED_COLUMNS as PROCESSED_COLUMNS,
    build_quality_report,
    write_report,
)

PROJECT_ROOT = Path(__file__).resolve().parents[1]
RAW_DIR = PROJECT_ROOT / "data" / "raw"
PROCESSED_DIR = PROJECT_ROOT / "data" / "processed"
REPORTS_DIR = PROJECT_ROOT / "reports"
PROCESSED_CSV = PROCESSED_DIR / "tamil_nadu_weather_2015_2025.csv"
MANIFEST_PATH = RAW_DIR / "manifest.json"

API_URL = "https://archive-api.open-meteo.com/v1/archive"
API_MODEL = "era5"
TIMEZONE = "Asia/Kolkata"
DEFAULT_START = date(2015, 1, 1)
DEFAULT_END = date(2025, 12, 31)

HOURLY_VARS = [
    "temperature_2m",
    "relative_humidity_2m",
    "precipitation",
    "rain",
    "pressure_msl",
    "cloud_cover",
    "wind_speed_10m",
    "wind_direction_10m",
]

USER_AGENT = "tn-weather-ai-dataset/1.0 (historical data collection; Open-Meteo ERA5)"

_throttle_lock = threading.Lock()
_next_request_at = 0.0


def _slugify(name: str) -> str:
    return name.strip().replace(" ", "_")


def _parse_args(argv: Iterable[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Download ERA5 historical weather for the 38 Tamil Nadu districts."
    )
    parser.add_argument("--start", default=DEFAULT_START.isoformat(), help="Start date (YYYY-MM-DD)")
    parser.add_argument("--end", default=DEFAULT_END.isoformat(), help="End date (YYYY-MM-DD)")
    parser.add_argument("--workers", type=int, default=4, help="Concurrent district workers")
    parser.add_argument("--max-retries", type=int, default=5, help="Retries per yearly request")
    parser.add_argument(
        "--retry-base-delay", type=float, default=2.0, help="Base delay in seconds for backoff"
    )
    parser.add_argument(
        "--request-timeout", type=float, default=180.0, help="Read timeout in seconds"
    )
    parser.add_argument(
        "--request-delay",
        type=float,
        default=0.25,
        help="Minimum seconds between HTTP requests (global throttle)",
    )
    parser.add_argument(
        "--district",
        action="append",
        default=[],
        help="Only collect this district (repeat flag for several); default all 38",
    )
    parser.add_argument(
        "--force", action="store_true", help="Re-download even if a complete raw file exists"
    )
    parser.add_argument("--output", type=Path, default=PROCESSED_CSV, help="Processed CSV path")
    parser.add_argument(
        "--report", type=Path, default=DEFAULT_REPORT, help="Quality report JSON path"
    )
    parser.add_argument(
        "--no-report", action="store_true", help="Skip writing the quality report"
    )
    args = parser.parse_args(argv)

    args.start = date.fromisoformat(args.start)
    args.end = date.fromisoformat(args.end)
    if args.start > args.end:
        parser.error("--start must be on or before --end")
    if args.workers < 1:
        parser.error("--workers must be >= 1")
    if args.max_retries < 1:
        parser.error("--max-retries must be >= 1")
    return args


def _throttle(min_interval: float) -> None:
    """Global request throttle so concurrent workers respect a rate limit."""

    if min_interval <= 0:
        return
    global _next_request_at
    with _throttle_lock:
        now = time.monotonic()
        wait = max(0.0, _next_request_at - now)
        _next_request_at = max(now, _next_request_at) + min_interval
    if wait > 0:
        time.sleep(wait)


def _retry_delay(attempt: int, base: float) -> float:
    return min(60.0, base * (2 ** (attempt - 1))) + random.uniform(0.0, 1.0)


def _request_json(
    session: requests.Session,
    params: dict[str, Any],
    args: argparse.Namespace,
    label: str,
) -> dict[str, Any]:
    """GET the archive API with retries, backoff and rate-limit handling."""

    last_error: Exception | None = None
    for attempt in range(1, args.max_retries + 1):
        _throttle(args.request_delay)
        retry_after: float | None = None
        try:
            response = session.get(
                API_URL,
                params=params,
                timeout=(30.0, args.request_timeout),
                headers={"User-Agent": USER_AGENT},
            )
        except requests.RequestException as exc:
            last_error = exc
        else:
            if response.status_code == 429:
                last_error = RuntimeError("HTTP 429 rate limited")
                header = response.headers.get("Retry-After")
                if header:
                    try:
                        retry_after = float(header)
                    except ValueError:
                        retry_after = None
            elif response.status_code >= 500:
                last_error = RuntimeError(f"HTTP {response.status_code} server error")
            elif response.status_code >= 400:
                # Non-retryable client error (bad coordinates/parameters).
                raise RuntimeError(
                    f"{label}: HTTP {response.status_code}: {response.text[:300]}"
                )
            else:
                try:
                    payload = response.json()
                except ValueError as exc:
                    last_error = exc
                else:
                    hourly = payload.get("hourly") or {}
                    if not hourly.get("time"):
                        last_error = RuntimeError("empty hourly payload")
                    else:
                        missing = [name for name in HOURLY_VARS if name not in hourly]
                        if missing:
                            last_error = RuntimeError(
                                f"payload missing variables: {', '.join(missing)}"
                            )
                        else:
                            return payload

        if attempt == args.max_retries:
            break
        delay = retry_after if retry_after is not None else _retry_delay(attempt, args.retry_base_delay)
        time.sleep(delay)

    raise RuntimeError(f"{label}: failed after {args.max_retries} attempts: {last_error}")


def _year_ranges(start: date, end: date) -> Iterable[tuple[date, date]]:
    cursor = start
    while cursor <= end:
        chunk_end = min(end, date(cursor.year, 12, 31))
        yield cursor, chunk_end
        cursor = date(cursor.year + 1, 1, 1)


def _raw_is_complete(path: Path, expected_hours: int) -> bool:
    if not path.exists() or path.stat().st_size == 0:
        return False
    try:
        with path.open("r", encoding="utf-8") as handle:
            header = handle.readline().strip().split(",")
            if not {"time", *HOURLY_VARS}.issubset(set(header)):
                return False
            rows = sum(1 for _ in handle)
    except OSError:
        return False
    return rows == expected_hours


def _prepare_hourly(raw: pd.DataFrame) -> pd.DataFrame:
    frame = raw.copy()
    missing = [column for column in ["time", *HOURLY_VARS] if column not in frame.columns]
    if missing:
        raise ValueError(f"raw data missing columns: {', '.join(missing)}")

    frame["time"] = pd.to_datetime(frame["time"], errors="coerce")
    frame = frame.dropna(subset=["time"])
    for column in HOURLY_VARS:
        frame[column] = pd.to_numeric(frame[column], errors="coerce")
    frame["date"] = frame["time"].dt.strftime("%Y-%m-%d")
    return frame


def _aggregate_daily(hourly: pd.DataFrame, district: District) -> pd.DataFrame:
    """Collapse hourly observations to one genuine daily record per district."""

    frame = hourly.copy()
    wind_radians = np.deg2rad(frame["wind_direction_10m"])
    frame["_wd_sin"] = np.sin(wind_radians)
    frame["_wd_cos"] = np.cos(wind_radians)

    daily = (
        frame.groupby("date", sort=True)
        .agg(
            temperature_2m=("temperature_2m", "mean"),
            temperature_2m_min=("temperature_2m", "min"),
            temperature_2m_max=("temperature_2m", "max"),
            relative_humidity_2m=("relative_humidity_2m", "mean"),
            precipitation=("precipitation", lambda values: values.sum(min_count=1)),
            rain=("rain", lambda values: values.sum(min_count=1)),
            pressure_msl=("pressure_msl", "mean"),
            cloud_cover=("cloud_cover", "mean"),
            wind_speed_10m=("wind_speed_10m", "mean"),
            wind_speed_10m_max=("wind_speed_10m", "max"),
            _wd_sin=("_wd_sin", "mean"),
            _wd_cos=("_wd_cos", "mean"),
        )
        .reset_index()
    )

    daily["wind_direction_10m"] = (
        np.degrees(np.arctan2(daily["_wd_sin"], daily["_wd_cos"])) % 360
    )
    daily = daily.drop(columns=["_wd_sin", "_wd_cos"])

    numeric_columns = [column for column in PROCESSED_COLUMNS if column not in {
        "district",
        "region",
        "latitude",
        "longitude",
        "date",
    }]
    for column in numeric_columns:
        daily[column] = pd.to_numeric(daily[column], errors="coerce").round(2)

    daily.insert(0, "district", district["name"])
    daily.insert(1, "region", district["region"])
    daily.insert(2, "latitude", district["lat"])
    daily.insert(3, "longitude", district["lng"])
    return daily[PROCESSED_COLUMNS]


def _collect_district(
    district: District, args: argparse.Namespace, expected_hours: int
) -> tuple[pd.DataFrame, dict[str, Any]]:
    name = district["name"]
    raw_path = RAW_DIR / f"{_slugify(name)}.csv"
    status: dict[str, Any] = {
        "district": name,
        "region": district["region"],
        "latitude": district["lat"],
        "longitude": district["lng"],
        "raw_file": str(raw_path.relative_to(PROJECT_ROOT)),
        "source": None,
        "records": 0,
        "first_date": None,
        "last_date": None,
        "failed_years": [],
        "error": None,
    }

    if not args.force and _raw_is_complete(raw_path, expected_hours):
        raw = pd.read_csv(raw_path)
        status["source"] = "cache"
    else:
        session = requests.Session()
        frames: list[pd.DataFrame] = []
        for chunk_start, chunk_end in _year_ranges(args.start, args.end):
            params = {
                "latitude": district["lat"],
                "longitude": district["lng"],
                "start_date": chunk_start.isoformat(),
                "end_date": chunk_end.isoformat(),
                "hourly": ",".join(HOURLY_VARS),
                "timezone": TIMEZONE,
                "models": API_MODEL,
            }
            label = f"{name} {chunk_start.year}"
            try:
                payload = _request_json(session, params, args, label)
            except Exception as exc:  # keep other years/districts going
                status["failed_years"].append({"year": chunk_start.year, "error": str(exc)})
                continue
            frames.append(pd.DataFrame(payload["hourly"]))

        if not frames:
            raise RuntimeError("no hourly data returned for any year")

        raw = pd.concat(frames, ignore_index=True)
        raw = raw[["time", *HOURLY_VARS]].drop_duplicates(subset=["time"]).sort_values("time")
        RAW_DIR.mkdir(parents=True, exist_ok=True)
        raw.to_csv(raw_path, index=False)
        status["source"] = "api"

    hourly = _prepare_hourly(raw)
    daily = _aggregate_daily(hourly, district)

    status["records"] = int(daily.shape[0])
    status["first_date"] = str(daily["date"].min()) if not daily.empty else None
    status["last_date"] = str(daily["date"].max()) if not daily.empty else None
    return daily, status


def _write_manifest(statuses: list[dict[str, Any]], args: argparse.Namespace) -> dict[str, Any]:
    succeeded = [
        item for item in statuses if not item["error"] and not item["failed_years"]
    ]
    partial = [item for item in statuses if not item["error"] and item["failed_years"]]
    failed = [item for item in statuses if item["error"]]
    total_records = sum(int(item.get("records") or 0) for item in statuses)

    manifest = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "source": DATASET_METADATA,
        "api": {
            "url": API_URL,
            "model": API_MODEL,
            "timezone": TIMEZONE,
            "period": {"start": args.start.isoformat(), "end": args.end.isoformat()},
            "hourly_variables": HOURLY_VARS,
        },
        "aggregation": {
            "temperature_2m": "daily mean",
            "temperature_2m_min": "daily minimum",
            "temperature_2m_max": "daily maximum",
            "relative_humidity_2m": "daily mean",
            "precipitation": "daily sum",
            "rain": "daily sum",
            "pressure_msl": "daily mean",
            "cloud_cover": "daily mean",
            "wind_speed_10m": "daily mean",
            "wind_speed_10m_max": "daily maximum",
            "wind_direction_10m": "daily circular mean (degrees)",
        },
        "districts": statuses,
        "summary": {
            "districts_requested": len(statuses),
            "districts_succeeded": len(succeeded),
            "districts_partial": len(partial),
            "districts_failed": len(failed),
            "failed_districts": [
                item["district"] for item in statuses if item["error"] or item["failed_years"]
            ],
            "total_daily_records": total_records,
        },
    }

    RAW_DIR.mkdir(parents=True, exist_ok=True)
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest


def main(argv: Iterable[str] | None = None) -> int:
    args = _parse_args(argv)

    all_districts = load_districts()
    order = {district["name"]: index for index, district in enumerate(all_districts)}

    if args.district:
        wanted = {name.strip() for name in args.district}
        unknown = sorted(wanted - set(order))
        if unknown:
            raise SystemExit(f"Unknown district(s): {', '.join(unknown)}")
        districts = [district for district in all_districts if district["name"] in wanted]
    else:
        districts = all_districts

    expected_days = (args.end - args.start).days + 1
    expected_hours = expected_days * 24
    args.output.parent.mkdir(parents=True, exist_ok=True)
    RAW_DIR.mkdir(parents=True, exist_ok=True)

    print(f"[download] source: Open-Meteo {API_MODEL.upper()} ({TIMEZONE})")
    print(f"[download] period: {args.start} .. {args.end} ({expected_days} days)")
    print(f"[download] districts: {len(districts)} | workers: {args.workers}")
    print(f"[download] cache: {'disabled (--force)' if args.force else 'reuse complete raw files'}")

    started = time.time()
    daily_frames: list[pd.DataFrame] = []
    statuses: list[dict[str, Any]] = []

    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = {
            pool.submit(_collect_district, district, args, expected_hours): district
            for district in districts
        }
        for future in as_completed(futures):
            district = futures[future]
            name = district["name"]
            try:
                daily, status = future.result()
            except Exception as exc:
                status = {
                    "district": name,
                    "region": district["region"],
                    "latitude": district["lat"],
                    "longitude": district["lng"],
                    "raw_file": None,
                    "source": None,
                    "records": 0,
                    "first_date": None,
                    "last_date": None,
                    "failed_years": [],
                    "error": str(exc),
                }
                print(f"[download] {name:<18} FAILED: {exc}")
            else:
                daily_frames.append(daily)
                note = ""
                if status["failed_years"]:
                    years = ", ".join(str(item["year"]) for item in status["failed_years"])
                    note = f" | incomplete years: {years}"
                print(
                    f"[download] {name:<18} {status['records']:>5} daily rows "
                    f"({status['source']}){note}"
                )
            statuses.append(status)

    statuses.sort(key=lambda item: order.get(item["district"], 999))
    manifest = _write_manifest(statuses, args)

    if daily_frames:
        processed = pd.concat(daily_frames, ignore_index=True)
        processed["_order"] = processed["district"].map(order)
        processed = processed.sort_values(["_order", "date"]).drop(columns=["_order"])
        processed = processed[PROCESSED_COLUMNS]
        args.output.parent.mkdir(parents=True, exist_ok=True)
        processed.to_csv(args.output, index=False, na_rep="")
        print(f"[download] wrote {processed.shape[0]} rows to {args.output}")
    else:
        print("[download] no data collected; processed CSV was not written")

    if not args.no_report and args.output.exists():
        report = build_quality_report(
            dataset_path=args.output,
            districts=all_districts,
            start=args.start,
            end=args.end,
            manifest_path=MANIFEST_PATH,
        )
        write_report(report, args.report)
        summary = report["summary"]
        print(
            f"[download] quality status: {summary['status']} | "
            f"records: {summary['total_records']} | "
            f"districts: {summary['districts_present']}/{summary['districts_expected']}"
        )
        print(f"[download] quality report: {args.report}")

    elapsed = time.time() - started
    print(
        f"[download] done in {elapsed:.1f}s | "
        f"succeeded: {manifest['summary']['districts_succeeded']} | "
        f"partial: {manifest['summary']['districts_partial']} | "
        f"failed: {manifest['summary']['districts_failed']}"
    )

    return 0 if manifest["summary"]["districts_failed"] == 0 and manifest["summary"]["districts_partial"] == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
