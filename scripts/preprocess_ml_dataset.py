#!/usr/bin/env python3
"""Phase 3B: build the ML-ready Tamil Nadu daily weather dataset.

The script inspects the genuine per-district hourly ERA5 files under
``data/raw`` (or an already aggregated daily CSV passed with ``--input``),
aggregates them to one record per district per day, validates the observations,
adds past-only time/lag features and next-day targets, and writes:

    ml/data/processed/tamil_nadu_weather_ml_ready.csv
    reports/ml_data_quality_report.json

No observations are imputed, interpolated, randomised, or replaced. Missing
values stay missing. Future values are used only to build target columns; they
are never used as input features.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from tn_districts import District, load_districts

PROJECT_ROOT = Path(__file__).resolve().parents[1]
RAW_DIR = PROJECT_ROOT / "data" / "raw"
COMBINED_DAILY_CSV = PROJECT_ROOT / "data" / "processed" / "tamil_nadu_weather_2015_2025.csv"
MONTHLY_CSV = PROJECT_ROOT / "backend" / "data" / "tn_weather_history.csv"
DEFAULT_OUTPUT = PROJECT_ROOT / "ml" / "data" / "processed" / "tamil_nadu_weather_ml_ready.csv"
DEFAULT_REPORT = PROJECT_ROOT / "reports" / "ml_data_quality_report.json"

PERIOD_START = date(2015, 1, 1)
PERIOD_END = date(2025, 12, 31)

HOURLY_COLUMNS = [
    "temperature_2m",
    "relative_humidity_2m",
    "precipitation",
    "rain",
    "pressure_msl",
    "cloud_cover",
    "wind_speed_10m",
    "wind_direction_10m",
]

METADATA_COLUMNS = ["district", "region", "latitude", "longitude", "date"]
DAILY_WEATHER_COLUMNS = [
    "temperature_2m",
    "temperature_2m_min",
    "temperature_2m_max",
    "relative_humidity_2m",
    "precipitation",
    "rain",
    "pressure_msl",
    "cloud_cover",
    "wind_speed_10m",
    "wind_speed_10m_max",
    "wind_direction_10m",
]
TIME_FEATURE_COLUMNS = ["day", "month", "year", "season"]
LAG_FEATURE_COLUMNS = [
    "previous_day_rainfall",
    "previous_3day_rainfall",
    "previous_7day_rainfall",
    "previous_day_temperature",
]
TARGET_COLUMNS = [
    "next_day_rainfall",
    "next_day_rain",
    "next_day_temperature_min",
    "next_day_temperature_max",
]
BASE_COLUMNS = METADATA_COLUMNS + DAILY_WEATHER_COLUMNS
OUTPUT_COLUMNS = (
    METADATA_COLUMNS
    + TIME_FEATURE_COLUMNS
    + DAILY_WEATHER_COLUMNS
    + LAG_FEATURE_COLUMNS
    + TARGET_COLUMNS
)
FEATURE_COLUMNS = TIME_FEATURE_COLUMNS + DAILY_WEATHER_COLUMNS + LAG_FEATURE_COLUMNS

SEASON_BY_MONTH = {
    1: "Winter",
    2: "Winter",
    3: "Summer",
    4: "Summer",
    5: "Summer",
    6: "Southwest Monsoon",
    7: "Southwest Monsoon",
    8: "Southwest Monsoon",
    9: "Southwest Monsoon",
    10: "Northeast Monsoon",
    11: "Northeast Monsoon",
    12: "Winter",
}

RANGE_RULES: dict[str, tuple[float, float]] = {
    "temperature_2m": (-20.0, 60.0),
    "temperature_2m_min": (-20.0, 60.0),
    "temperature_2m_max": (-20.0, 60.0),
    "relative_humidity_2m": (0.0, 100.0),
    "precipitation": (0.0, 2000.0),
    "rain": (0.0, 2000.0),
    "pressure_msl": (800.0, 1100.0),
    "cloud_cover": (0.0, 100.0),
    "wind_speed_10m": (0.0, 300.0),
    "wind_speed_10m_max": (0.0, 300.0),
    "wind_direction_10m": (0.0, 360.0),
}

RAIN_THRESHOLD_MM = 1.0


def _round(value: Any, digits: int = 4) -> float | None:
    if value is None:
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if math.isnan(number) or math.isinf(number):
        return None
    return round(number, digits)


def _json_default(value: Any) -> Any:
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating,)):
        number = float(value)
        return None if math.isnan(number) or math.isinf(number) else number
    if isinstance(value, (np.bool_,)):
        return bool(value)
    if isinstance(value, (pd.Timestamp, datetime, date)):
        return str(value)
    if isinstance(value, Path):
        return str(value)
    raise TypeError(f"Object of type {type(value).__name__} is not JSON serializable")


def _normalise_name(name: str) -> str:
    cleaned = name.strip().lower().replace("_", " ").replace("-", " ")
    return " ".join(cleaned.split())


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _read_header(path: Path) -> list[str]:
    with path.open("r", encoding="utf-8") as handle:
        return [part.strip() for part in handle.readline().strip().split(",")]


def discover_raw_files(
    raw_dir: Path, districts: list[District]
) -> tuple[dict[str, Path], list[str]]:
    master = {_normalise_name(item["name"]): item["name"] for item in districts}
    found: dict[str, Path] = {}
    unknown: list[str] = []
    if not raw_dir.exists():
        return found, unknown
    for path in sorted(raw_dir.glob("*.csv")):
        name = master.get(_normalise_name(path.stem))
        if name:
            found[name] = path
        else:
            unknown.append(path.name)
    return found, unknown


def _aggregate_hourly(
    raw: pd.DataFrame, district: District
) -> pd.DataFrame:
    wind_radians = np.deg2rad(raw["wind_direction_10m"].astype("float64"))
    raw["_wd_sin"] = np.sin(wind_radians)
    raw["_wd_cos"] = np.cos(wind_radians)

    daily = (
        raw.groupby("date", sort=True)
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

    for column in DAILY_WEATHER_COLUMNS:
        daily[column] = pd.to_numeric(daily[column], errors="coerce").round(2)

    daily.insert(0, "district", district["name"])
    daily.insert(1, "region", district["region"])
    daily.insert(2, "latitude", district["lat"])
    daily.insert(3, "longitude", district["lng"])
    return daily[BASE_COLUMNS]


def inspect_and_aggregate_raw(
    path: Path, district: District
) -> tuple[pd.DataFrame, dict[str, Any]]:
    header = _read_header(path)
    required = ["time", *HOURLY_COLUMNS]
    missing_columns = [column for column in required if column not in header]
    if missing_columns:
        raise ValueError(
            f"{path.name} is missing required column(s): {', '.join(missing_columns)}"
        )

    raw = pd.read_csv(path, low_memory=False)
    parsed_time = pd.to_datetime(raw["time"], errors="coerce")
    invalid_time = int(parsed_time.isna().sum())
    duplicate_hours = int(parsed_time.duplicated().sum())

    raw = raw.loc[parsed_time.notna()].copy()
    raw["_datetime"] = parsed_time.loc[parsed_time.notna()]

    missing_hourly: dict[str, int] = {}
    non_numeric: dict[str, int] = {}
    for column in HOURLY_COLUMNS:
        original = raw[column]
        numeric = pd.to_numeric(original, errors="coerce")
        missing_hourly[column] = int(original.isna().sum())
        non_numeric[column] = int((original.notna() & numeric.isna()).sum())
        raw[column] = numeric.astype("float64")

    raw["date"] = raw["_datetime"].dt.strftime("%Y-%m-%d")
    daily = _aggregate_hourly(raw, district)

    inspection = {
        "file": str(path.relative_to(PROJECT_ROOT)),
        "district": district["name"],
        "header": header,
        "rows": int(raw.shape[0]),
        "hourly_columns": HOURLY_COLUMNS,
        "missing_hourly_values": missing_hourly,
        "non_numeric_hourly_values": non_numeric,
        "invalid_timestamps": invalid_time,
        "duplicate_timestamps": duplicate_hours,
        "first_timestamp": str(raw["_datetime"].min()) if not raw.empty else None,
        "last_timestamp": str(raw["_datetime"].max()) if not raw.empty else None,
        "daily_rows": int(daily.shape[0]),
        "first_date": str(daily["date"].min()) if not daily.empty else None,
        "last_date": str(daily["date"].max()) if not daily.empty else None,
    }
    return daily, inspection


def build_from_raw(
    raw_dir: Path, districts: list[District]
) -> tuple[pd.DataFrame, dict[str, Path], list[str], list[dict[str, Any]]]:
    found, unknown = discover_raw_files(raw_dir, districts)
    if not found:
        raise FileNotFoundError(
            f"No district CSV files found in {raw_dir}. Run the Phase 3A collector first."
        )

    order = {item["name"]: index for index, item in enumerate(districts)}
    frames: list[pd.DataFrame] = []
    inspections: list[dict[str, Any]] = []

    for district in districts:
        path = found.get(district["name"])
        if path is None:
            continue
        daily, inspection = inspect_and_aggregate_raw(path, district)
        frames.append(daily)
        inspections.append(inspection)

    combined = pd.concat(frames, ignore_index=True)
    combined["_order"] = combined["district"].map(order)
    combined = combined.sort_values(["_order", "date"], kind="stable").drop(columns=["_order"])
    combined = combined.reset_index(drop=True)
    return combined, found, unknown, inspections


def build_from_daily_csv(path: Path) -> pd.DataFrame:
    frame = pd.read_csv(path, dtype={"district": str, "region": str, "date": str})
    missing = [column for column in BASE_COLUMNS if column not in frame.columns]
    if missing:
        raise ValueError(f"{path} is missing required column(s): {', '.join(missing)}")

    for column in DAILY_WEATHER_COLUMNS:
        frame[column] = pd.to_numeric(frame[column], errors="coerce").round(2)

    frame["date"] = pd.to_datetime(frame["date"], errors="coerce").dt.strftime("%Y-%m-%d")
    return frame[BASE_COLUMNS]


def add_time_features(frame: pd.DataFrame) -> pd.DataFrame:
    result = frame.copy()
    parsed = pd.to_datetime(result["date"], errors="coerce")
    result["day"] = parsed.dt.day.astype("Int64")
    result["month"] = parsed.dt.month.astype("Int64")
    result["year"] = parsed.dt.year.astype("Int64")
    result["season"] = parsed.dt.month.map(SEASON_BY_MONTH)
    return result


def add_lag_and_target_features(frame: pd.DataFrame) -> pd.DataFrame:
    result = frame.copy()
    grouped = result.groupby("district", sort=False)

    result["previous_day_rainfall"] = grouped["precipitation"].shift(1).round(2)
    result["previous_3day_rainfall"] = grouped["precipitation"].transform(
        lambda values: values.shift(1).rolling(3, min_periods=3).sum()
    ).round(2)
    result["previous_7day_rainfall"] = grouped["precipitation"].transform(
        lambda values: values.shift(1).rolling(7, min_periods=7).sum()
    ).round(2)
    result["previous_day_temperature"] = grouped["temperature_2m"].shift(1).round(2)

    result["next_day_rainfall"] = grouped["precipitation"].shift(-1).round(2)
    result["next_day_temperature_min"] = grouped["temperature_2m_min"].shift(-1).round(2)
    result["next_day_temperature_max"] = grouped["temperature_2m_max"].shift(-1).round(2)

    rain_flag = pd.Series(pd.NA, index=result.index, dtype="Int64")
    known = result["next_day_rainfall"].notna()
    rain_flag.loc[known] = (
        result.loc[known, "next_day_rainfall"] >= RAIN_THRESHOLD_MM
    ).astype("int64")
    result["next_day_rain"] = rain_flag

    return result


def _numeric_stats(series: pd.Series) -> dict[str, Any]:
    valid = series.dropna()
    return {
        "valid": int(valid.shape[0]),
        "missing": int(series.isna().sum()),
        "min": _round(valid.min()) if not valid.empty else None,
        "max": _round(valid.max()) if not valid.empty else None,
        "mean": _round(valid.mean()) if not valid.empty else None,
    }


def _range_violations(
    frame: pd.DataFrame, column: str, low: float, high: float, limit: int = 5
) -> tuple[int, list[dict[str, Any]]]:
    values = frame[column]
    mask = values.notna() & ((values < low) | (values > high))
    count = int(mask.sum())
    examples = (
        frame.loc[mask, ["district", "date", column]].head(limit).to_dict("records")
        if count
        else []
    )
    return count, examples


def _logical_violations(
    frame: pd.DataFrame, mask: pd.Series, columns: list[str], limit: int = 5
) -> tuple[int, list[dict[str, Any]]]:
    count = int(mask.sum())
    examples = (
        frame.loc[mask, ["district", "date", *columns]].head(limit).to_dict("records")
        if count
        else []
    )
    return count, examples


def _series_comparison(actual: pd.Series, expected: pd.Series) -> dict[str, int]:
    left = pd.to_numeric(actual, errors="coerce").astype("float64").to_numpy()
    right = pd.to_numeric(expected, errors="coerce").astype("float64").to_numpy()
    both = ~np.isnan(left) & ~np.isnan(right)
    nan_mismatch = int((np.isnan(left) != np.isnan(right)).sum())
    mismatch = int((both & ~np.isclose(left, right, rtol=1e-6, atol=1e-6)).sum())
    return {"compared": int(both.sum()), "mismatches": mismatch, "nan_mismatches": nan_mismatch}


def verify_leakage(frame: pd.DataFrame) -> dict[str, Any]:
    checks: dict[str, dict[str, int]] = {
        "previous_day_rainfall": {"mismatches": 0, "nan_mismatches": 0, "compared": 0},
        "previous_3day_rainfall": {"mismatches": 0, "nan_mismatches": 0, "compared": 0},
        "previous_7day_rainfall": {"mismatches": 0, "nan_mismatches": 0, "compared": 0},
        "previous_day_temperature": {
            "mismatches": 0,
            "nan_mismatches": 0,
            "compared": 0,
        },
        "next_day_rainfall": {"mismatches": 0, "nan_mismatches": 0, "compared": 0},
        "next_day_rain": {"mismatches": 0, "nan_mismatches": 0, "compared": 0},
        "next_day_temperature_min": {
            "mismatches": 0,
            "nan_mismatches": 0,
            "compared": 0,
        },
        "next_day_temperature_max": {
            "mismatches": 0,
            "nan_mismatches": 0,
            "compared": 0,
        },
    }
    first_lag_nan_failures = 0
    last_target_nan_failures = 0

    for _, group in frame.groupby("district", sort=False):
        ordered = group.sort_values("date")
        expected = {
            "previous_day_rainfall": ordered["precipitation"].shift(1),
            "previous_3day_rainfall": ordered["precipitation"]
            .shift(1)
            .rolling(3, min_periods=3)
            .sum(),
            "previous_7day_rainfall": ordered["precipitation"]
            .shift(1)
            .rolling(7, min_periods=7)
            .sum(),
            "previous_day_temperature": ordered["temperature_2m"].shift(1),
            "next_day_rainfall": ordered["precipitation"].shift(-1),
            "next_day_temperature_min": ordered["temperature_2m_min"].shift(-1),
            "next_day_temperature_max": ordered["temperature_2m_max"].shift(-1),
        }
        expected_rain = ordered["next_day_rainfall"].ge(RAIN_THRESHOLD_MM)
        expected_rain = expected_rain.astype("float64")
        expected_rain[ordered["next_day_rainfall"].isna()] = np.nan
        expected["next_day_rain"] = expected_rain

        for name, series in expected.items():
            comparison = _series_comparison(ordered[name], series)
            checks[name]["compared"] += comparison["compared"]
            checks[name]["mismatches"] += comparison["mismatches"]
            checks[name]["nan_mismatches"] += comparison["nan_mismatches"]

        if not pd.isna(ordered["previous_day_rainfall"].iloc[0]):
            first_lag_nan_failures += 1
        if not pd.isna(ordered["next_day_rainfall"].iloc[-1]):
            last_target_nan_failures += 1

    past_only_ok = all(
        checks[name]["mismatches"] == 0 and checks[name]["nan_mismatches"] == 0
        for name in [
            "previous_day_rainfall",
            "previous_3day_rainfall",
            "previous_7day_rainfall",
            "previous_day_temperature",
        ]
    )
    targets_ok = all(
        checks[name]["mismatches"] == 0 and checks[name]["nan_mismatches"] == 0
        for name in [
            "next_day_rainfall",
            "next_day_rain",
            "next_day_temperature_min",
            "next_day_temperature_max",
        ]
    )
    passed = (
        past_only_ok
        and targets_ok
        and first_lag_nan_failures == 0
        and last_target_nan_failures == 0
    )

    return {
        "passed": passed,
        "past_only_features_verified": past_only_ok,
        "next_day_targets_verified": targets_ok,
        "first_row_lag_nan_failures": first_lag_nan_failures,
        "last_row_target_nan_failures": last_target_nan_failures,
        "checks": checks,
        "method": (
            "Recomputed every lag/rolling feature from prior rows and every target "
            "from the next row, then compared with the stored columns per district."
        ),
    }


def _per_district_report(
    frame: pd.DataFrame,
    districts: list[District],
    expected_start: date,
    expected_end: date,
    invalid_row_mask: pd.Series,
) -> tuple[list[dict[str, Any]], bool]:
    expected_days = (expected_end - expected_start).days + 1
    expected_dates = set(
        pd.date_range(start=expected_start, end=expected_end, freq="D").strftime("%Y-%m-%d")
    )
    reports: list[dict[str, Any]] = []
    all_full = True

    for district in districts:
        name = district["name"]
        subset = frame[frame["district"] == name]
        records = int(subset.shape[0])
        if records:
            dates = set(subset["date"].astype(str))
            first_date = min(dates)
            last_date = max(dates)
            missing_dates = len(expected_dates - dates)
            extra_dates = len(dates - expected_dates)
            duplicate_dates = int(subset["date"].duplicated().sum())
            missing_values = int(subset[DAILY_WEATHER_COLUMNS].isna().sum().sum())
            invalid_rows = int(invalid_row_mask.loc[subset.index].sum())
            district_order_ok = bool(pd.to_datetime(subset["date"]).is_monotonic_increasing)
        else:
            first_date = None
            last_date = None
            missing_dates = expected_days
            extra_dates = 0
            duplicate_dates = 0
            missing_values = 0
            invalid_rows = 0
            district_order_ok = True

        full_coverage = records > 0 and missing_dates == 0 and duplicate_dates == 0
        all_full = all_full and full_coverage
        reports.append(
            {
                "district": name,
                "region": district["region"],
                "records": records,
                "expected_records": expected_days,
                "first_date": first_date,
                "last_date": last_date,
                "missing_dates": missing_dates,
                "extra_dates": extra_dates,
                "duplicate_dates": duplicate_dates,
                "full_date_coverage": full_coverage,
                "chronological_order": district_order_ok,
                "missing_weather_values": missing_values,
                "invalid_weather_rows": invalid_rows,
            }
        )

    return reports, all_full


def _inspect_monthly_source(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {"path": str(path), "exists": False, "used": False}
    try:
        frame = pd.read_csv(path)
    except Exception as exc:
        return {"path": str(path), "exists": True, "used": False, "error": str(exc)}
    return {
        "path": str(path.relative_to(PROJECT_ROOT)),
        "exists": True,
        "rows": int(frame.shape[0]),
        "columns": list(frame.columns),
        "districts": int(frame["district"].nunique()) if "district" in frame.columns else None,
        "granularity": "monthly (year, month)"
        if {"year", "month"}.issubset(frame.columns)
        else "unknown",
        "used": False,
        "reason": (
            "This file contains monthly aggregates only. Daily lag and next-day "
            "targets cannot be derived from it without fabricating daily observations."
        ),
    }


def build_report(
    frame: pd.DataFrame,
    districts: list[District],
    present: list[str],
    missing: list[str],
    unknown_files: list[str],
    raw_inspections: list[dict[str, Any]],
    source: str,
    output_path: Path,
    expected_start: date,
    expected_end: date,
    leakage: dict[str, Any],
    integrity: dict[str, Any],
    raw_dir: Path,
) -> dict[str, Any]:
    total_rows = int(frame.shape[0])
    total_columns = int(frame.shape[1])

    expected_dates = set(
        pd.date_range(start=expected_start, end=expected_end, freq="D").strftime("%Y-%m-%d")
    )
    parsed_dates = pd.to_datetime(frame["date"], errors="coerce")
    empty_dates = int(frame["date"].isna().sum())
    invalid_dates = int(parsed_dates.isna().sum()) - empty_dates
    out_of_range_dates = int(
        ((parsed_dates < pd.Timestamp(expected_start)) | (parsed_dates > pd.Timestamp(expected_end))).sum()
    )

    duplicate_district_date = int(frame.duplicated(subset=["district", "date"]).sum())
    duplicate_full_rows = int(frame.duplicated().sum())

    order_map = {item["name"]: index for index, item in enumerate(districts)}
    district_order = frame["district"].map(order_map)
    district_order_ok = bool(district_order.is_monotonic_increasing)
    within_district_order_ok = all(
        bool(pd.to_datetime(group["date"]).is_monotonic_increasing)
        for _, group in frame.groupby("district", sort=False)
    )
    chronological_order = district_order_ok and within_district_order_ok

    range_results: dict[str, Any] = {}
    invalid_row_mask = pd.Series(False, index=frame.index)
    total_range_violations = 0
    for column, (low, high) in RANGE_RULES.items():
        count, examples = _range_violations(frame, column, low, high)
        total_range_violations += count
        range_results[column] = {
            "allowed_min": low,
            "allowed_max": high,
            "violations": count,
            "examples": examples,
            "stats": _numeric_stats(frame[column]),
        }
        invalid_row_mask |= frame[column].notna() & (
            (frame[column] < low) | (frame[column] > high)
        )

    temp_min_gt_max_mask = (
        frame["temperature_2m_min"].notna()
        & frame["temperature_2m_max"].notna()
        & (frame["temperature_2m_min"] > frame["temperature_2m_max"] + 1e-9)
    )
    temp_mean_outside_mask = (
        frame["temperature_2m"].notna()
        & frame["temperature_2m_min"].notna()
        & frame["temperature_2m_max"].notna()
        & (
            (frame["temperature_2m"] < frame["temperature_2m_min"] - 0.01)
            | (frame["temperature_2m"] > frame["temperature_2m_max"] + 0.01)
        )
    )
    rain_gt_precip_mask = (
        frame["rain"].notna()
        & frame["precipitation"].notna()
        & (frame["rain"] > frame["precipitation"] + 0.01)
    )
    invalid_row_mask |= temp_min_gt_max_mask | temp_mean_outside_mask | rain_gt_precip_mask

    temp_min_max_count, temp_min_max_examples = _logical_violations(
        frame,
        temp_min_gt_max_mask,
        ["temperature_2m_min", "temperature_2m_max"],
    )
    temp_mean_count, temp_mean_examples = _logical_violations(
        frame,
        temp_mean_outside_mask,
        ["temperature_2m", "temperature_2m_min", "temperature_2m_max"],
    )
    rain_precip_count, rain_precip_examples = _logical_violations(
        frame,
        rain_gt_precip_mask,
        ["precipitation", "rain"],
    )

    base_missing = {
        column: int(frame[column].isna().sum()) for column in DAILY_WEATHER_COLUMNS
    }
    feature_missing = {
        column: int(frame[column].isna().sum())
        for column in TIME_FEATURE_COLUMNS + LAG_FEATURE_COLUMNS + TARGET_COLUMNS
    }
    total_base_missing = int(sum(base_missing.values()))

    numeric_columns = []
    for column in DAILY_WEATHER_COLUMNS:
        stats = _numeric_stats(frame[column])
        stats["column"] = column
        stats["missing_pct"] = (
            round(stats["missing"] / total_rows * 100, 4) if total_rows else 0.0
        )
        stats["allowed_min"] = RANGE_RULES[column][0]
        stats["allowed_max"] = RANGE_RULES[column][1]
        stats["range_violations"] = range_results[column]["violations"]
        numeric_columns.append(stats)

    rain_flag = frame["next_day_rain"]
    rain_known = rain_flag.dropna()
    next_day_rain_balance = {
        "threshold_mm": RAIN_THRESHOLD_MM,
        "available": int(rain_known.shape[0]),
        "missing": int(rain_flag.isna().sum()),
        "no_rain": int((rain_known == 0).sum()),
        "rain": int((rain_known == 1).sum()),
        "rain_pct": round(float((rain_known == 1).mean() * 100), 4) if not rain_known.empty else None,
    }

    model_ready_mask = frame[FEATURE_COLUMNS + TARGET_COLUMNS].notna().all(axis=1)
    model_ready_rows = int(model_ready_mask.sum())
    model_ready_by_district = (
        frame.loc[model_ready_mask].groupby("district").size().astype(int).to_dict()
    )

    district_reports, all_full_coverage = _per_district_report(
        frame, districts, expected_start, expected_end, invalid_row_mask
    )

    raw_missing_cells = int(
        sum(sum(item["missing_hourly_values"].values()) for item in raw_inspections)
    )
    raw_non_numeric_cells = int(
        sum(sum(item["non_numeric_hourly_values"].values()) for item in raw_inspections)
    )
    raw_invalid_timestamps = int(
        sum(item["invalid_timestamps"] for item in raw_inspections)
    )
    raw_duplicate_timestamps = int(
        sum(item["duplicate_timestamps"] for item in raw_inspections)
    )

    raw_headers = [tuple(item["header"]) for item in raw_inspections]
    header_sets = sorted({header for header in raw_headers})
    raw_inspection = {
        "directory": str(raw_dir.relative_to(PROJECT_ROOT)) if raw_dir.is_relative_to(PROJECT_ROOT) else str(raw_dir),
        "files_found": len(raw_inspections),
        "districts_found": present,
        "districts_missing": missing,
        "unknown_files": unknown_files,
        "expected_hourly_columns": HOURLY_COLUMNS,
        "unique_header_sets": [list(header) for header in header_sets],
        "headers_consistent": len(header_sets) <= 1,
        "total_hourly_rows": int(sum(item["rows"] for item in raw_inspections)),
        "missing_hourly_cells": raw_missing_cells,
        "non_numeric_hourly_cells": raw_non_numeric_cells,
        "invalid_timestamps": raw_invalid_timestamps,
        "duplicate_timestamps": raw_duplicate_timestamps,
        "files": raw_inspections,
    }

    structural_checks = {
        "required_columns_present": all(column in frame.columns for column in OUTPUT_COLUMNS),
        "duplicate_district_date_records": duplicate_district_date == 0,
        "dates_parse": invalid_dates == 0 and empty_dates == 0,
        "dates_within_configured_period": out_of_range_dates == 0,
        "chronological_order": chronological_order,
        "no_future_leakage": bool(leakage["passed"]),
        "temperature_min_max_consistency": temp_min_max_count == 0,
        "numeric_weather_columns": raw_non_numeric_cells == 0,
    }
    checks = {
        **structural_checks,
        "all_38_districts_present": len(missing) == 0,
        "no_missing_weather_values": total_base_missing == 0,
        "no_range_violations": total_range_violations == 0,
        "no_rain_above_precipitation": rain_precip_count == 0,
    }
    hard_failures = [name for name, passed in structural_checks.items() if not passed]

    warnings: list[str] = []
    if missing:
        warnings.append(
            f"Only {len(present)} of {len(districts)} districts have daily raw observations; "
            f"missing districts: {', '.join(missing)}."
        )
    if total_base_missing:
        warnings.append(f"{total_base_missing} base weather value(s) are missing and were left as missing.")
    if total_range_violations:
        warnings.append(f"{total_range_violations} value(s) fall outside the configured plausibility ranges.")
    if rain_precip_count:
        warnings.append(f"{rain_precip_count} row(s) have rain greater than precipitation.")
    if raw_invalid_timestamps or raw_duplicate_timestamps:
        warnings.append(
            f"Raw files contain {raw_invalid_timestamps} invalid timestamp(s) and "
            f"{raw_duplicate_timestamps} duplicate timestamp(s)."
        )

    status = "fail" if hard_failures else ("pass_with_warnings" if warnings else "pass")

    summary = {
        "status": status,
        "completeness": "complete" if not missing else "partial",
        "districts_expected": len(districts),
        "districts_present": len(present),
        "districts_missing": missing,
        "rows": total_rows,
        "columns": total_columns,
        "records_per_present_district": (
            sorted(set(district["records"] for district in district_reports if district["records"]))
        ),
        "duplicate_district_date_records": duplicate_district_date,
        "duplicate_full_rows": duplicate_full_rows,
        "missing_base_values": total_base_missing,
        "range_violations": total_range_violations,
        "hard_failures": hard_failures,
        "warnings": warnings,
        "checks": checks,
    }

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "phase": "3B",
        "dataset": {
            "path": str(output_path),
            "source": source,
            "period": {"start": expected_start.isoformat(), "end": expected_end.isoformat()},
            "rows": total_rows,
            "columns": total_columns,
            "column_names": list(frame.columns),
            "districts_expected": len(districts),
            "districts_present": len(present),
            "districts_missing": missing,
        },
        "summary": summary,
        "source_inspection": {
            "raw_hourly_csv": raw_inspection,
            "monthly_summary_csv": _inspect_monthly_source(MONTHLY_CSV),
        },
        "duplicates": {
            "district_date_records": duplicate_district_date,
            "full_rows": duplicate_full_rows,
            "raw_duplicate_timestamps": raw_duplicate_timestamps,
            "raw_invalid_timestamps": raw_invalid_timestamps,
        },
        "date_coverage": {
            "configured_start": expected_start.isoformat(),
            "configured_end": expected_end.isoformat(),
            "expected_days": len(expected_dates),
            "actual_first_date": str(frame["date"].min()) if total_rows else None,
            "actual_last_date": str(frame["date"].max()) if total_rows else None,
            "empty_dates": empty_dates,
            "invalid_dates": invalid_dates,
            "out_of_range_dates": out_of_range_dates,
            "all_present_districts_full_coverage": all_full_coverage,
        },
        "missing_values": {
            "policy": (
                "No imputation, interpolation, or synthetic values. Missing observations "
                "remain missing/empty in the output CSV."
            ),
            "base_weather": base_missing,
            "derived_features_and_targets": feature_missing,
            "raw_hourly_missing_cells": raw_missing_cells,
            "raw_hourly_non_numeric_cells": raw_non_numeric_cells,
        },
        "numeric_columns": numeric_columns,
        "invalid_weather_values": {
            "range_violations_total": total_range_violations,
            "range_checks": {
                column: {
                    "allowed_min": data["allowed_min"],
                    "allowed_max": data["allowed_max"],
                    "violations": data["violations"],
                    "examples": data["examples"],
                }
                for column, data in range_results.items()
            },
            "logical_checks": {
                "temperature_min_greater_than_max": {
                    "violations": temp_min_max_count,
                    "examples": temp_min_max_examples,
                },
                "temperature_mean_outside_min_max": {
                    "violations": temp_mean_count,
                    "examples": temp_mean_examples,
                },
                "rain_greater_than_precipitation": {
                    "violations": rain_precip_count,
                    "examples": rain_precip_examples,
                },
            },
        },
        "range_summary": {
            "rainfall": {
                "column": "precipitation",
                "min_mm": _round(frame["precipitation"].min()),
                "max_mm": _round(frame["precipitation"].max()),
                "mean_mm": _round(frame["precipitation"].mean()),
                "dry_days": int((frame["precipitation"] == 0).sum()),
                "rainy_days_ge_1mm": int((frame["precipitation"] >= RAIN_THRESHOLD_MM).sum()),
            },
            "temperature": {
                "mean_c": _numeric_stats(frame["temperature_2m"]),
                "min_c": _numeric_stats(frame["temperature_2m_min"]),
                "max_c": _numeric_stats(frame["temperature_2m_max"]),
            },
            "humidity": {
                "column": "relative_humidity_2m",
                **_numeric_stats(frame["relative_humidity_2m"]),
            },
            "wind": {
                "speed": _numeric_stats(frame["wind_speed_10m"]),
                "speed_max": _numeric_stats(frame["wind_speed_10m_max"]),
                "direction": _numeric_stats(frame["wind_direction_10m"]),
            },
            "pressure": {
                "column": "pressure_msl",
                **_numeric_stats(frame["pressure_msl"]),
            },
        },
        "districts": district_reports,
        "feature_engineering": {
            "time_features": {
                "day": "day of month from date",
                "month": "month number from date",
                "year": "calendar year from date",
                "season": "Tamil Nadu season derived from month",
            },
            "season_mapping": {str(month): season for month, season in SEASON_BY_MONTH.items()},
            "lag_features": {
                "previous_day_rainfall": "precipitation from the previous calendar day",
                "previous_3day_rainfall": "sum of precipitation from the previous 3 calendar days",
                "previous_7day_rainfall": "sum of precipitation from the previous 7 calendar days",
                "previous_day_temperature": "daily mean temperature from the previous calendar day",
                "uses_only_past_observations": True,
            },
            "targets": {
                "next_day_rainfall": "precipitation on the next calendar day",
                "next_day_rain": f"1 when next_day_rainfall >= {RAIN_THRESHOLD_MM} mm, else 0",
                "next_day_temperature_min": "daily minimum temperature on the next calendar day",
                "next_day_temperature_max": "daily maximum temperature on the next calendar day",
                "uses_future_observations": True,
                "future_used_only_for_targets": True,
            },
            "missing_counts": feature_missing,
            "next_day_rain_balance": next_day_rain_balance,
            "model_ready_rows": model_ready_rows,
            "model_ready_pct": round(model_ready_rows / total_rows * 100, 4) if total_rows else 0.0,
            "model_ready_rows_by_district": {
                key: int(value) for key, value in model_ready_by_district.items()
            },
        },
        "leakage_prevention": leakage,
        "raw_integrity": integrity,
        "notes": [
            "The raw per-district hourly CSV files are read-only inputs and were not modified.",
            "No ML model was trained in this phase.",
            "Lag and rolling features use only observations from earlier dates.",
            "Next-day columns are targets and are never used as input features.",
            "The first rows of each district have missing lag features because no prior observations exist.",
            "The last row of each district has missing targets because no next-day observation exists.",
            "The monthly backend/data/tn_weather_history.csv file was inspected but not used for daily features.",
        ],
    }


def _parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Build the Phase 3B ML-ready Tamil Nadu daily weather dataset."
    )
    parser.add_argument("--raw-dir", type=Path, default=RAW_DIR)
    parser.add_argument(
        "--input",
        type=Path,
        default=None,
        help="Optional already-aggregated daily CSV; defaults to the raw hourly files.",
    )
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT)
    parser.add_argument("--start", default=PERIOD_START.isoformat())
    parser.add_argument("--end", default=PERIOD_END.isoformat())
    return parser.parse_args()


def main() -> int:
    args = _parse_args()
    districts = load_districts()
    expected_start = date.fromisoformat(args.start)
    expected_end = date.fromisoformat(args.end)

    if expected_start > expected_end:
        raise SystemExit("--start must be on or before --end")

    pre_hashes: dict[str, str] = {}
    if args.input:
        source = f"daily_csv:{args.input}"
        base = build_from_daily_csv(args.input)
        found: dict[str, Path] = {}
        unknown_files: list[str] = []
        raw_inspections: list[dict[str, Any]] = []
    else:
        found, unknown_files = discover_raw_files(args.raw_dir, districts)
        pre_hashes = {name: _sha256(path) for name, path in found.items()}
        base, found, unknown_files, raw_inspections = build_from_raw(
            args.raw_dir, districts
        )
        source = f"raw_hourly_csv:{args.raw_dir}"

    present = [item["name"] for item in districts if item["name"] in set(base["district"])]
    missing = [item["name"] for item in districts if item["name"] not in set(present)]

    order_map = {item["name"]: index for index, item in enumerate(districts)}
    base["_order"] = base["district"].map(order_map)
    base = base.sort_values(["_order", "date"], kind="stable").drop(columns=["_order"])
    base = base.reset_index(drop=True)

    frame = add_time_features(base)
    frame = add_lag_and_target_features(frame)
    frame = frame[OUTPUT_COLUMNS]

    leakage = verify_leakage(frame)

    args.output.parent.mkdir(parents=True, exist_ok=True)
    frame.to_csv(args.output, index=False, na_rep="", encoding="utf-8")

    post_hashes = {name: _sha256(path) for name, path in found.items()}
    if pre_hashes:
        changed = [name for name in pre_hashes if pre_hashes[name] != post_hashes.get(name)]
        integrity = {
            "checked": True,
            "files": len(pre_hashes),
            "unchanged": not changed,
            "changed_files": changed,
        }
    else:
        integrity = {
            "checked": False,
            "reason": "No raw hourly files were used for this run.",
        }

    report = build_report(
        frame=frame,
        districts=districts,
        present=present,
        missing=missing,
        unknown_files=unknown_files,
        raw_inspections=raw_inspections,
        source=source,
        output_path=args.output,
        expected_start=expected_start,
        expected_end=expected_end,
        leakage=leakage,
        integrity=integrity,
        raw_dir=args.raw_dir,
    )
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(
        json.dumps(report, indent=2, default=_json_default), encoding="utf-8"
    )

    summary = report["summary"]
    print(f"[preprocess] source: {source}")
    print(
        f"[preprocess] dataset: {summary['rows']} rows x {summary['columns']} columns "
        f"-> {args.output}"
    )
    print(
        f"[preprocess] districts: {summary['districts_present']}/"
        f"{summary['districts_expected']} present, {len(summary['districts_missing'])} missing"
    )
    if summary["districts_missing"]:
        print(f"[preprocess] missing: {', '.join(summary['districts_missing'])}")
    print(
        f"[preprocess] duplicates: {summary['duplicate_district_date_records']} | "
        f"missing base values: {summary['missing_base_values']} | "
        f"range violations: {summary['range_violations']}"
    )
    print(
        f"[preprocess] leakage checks: {'passed' if leakage['passed'] else 'FAILED'} | "
        f"chronological order: {summary['checks']['chronological_order']}"
    )
    print(f"[preprocess] raw files unchanged: {integrity.get('unchanged', 'n/a')}")
    print(f"[preprocess] status: {summary['status']}")
    print(f"[preprocess] quality report: {args.report}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
