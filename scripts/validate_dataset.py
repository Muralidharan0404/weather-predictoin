#!/usr/bin/env python3
"""Validate the processed Tamil Nadu historical weather dataset.

The validator reads the combined CSV as raw text (so that empty cells are kept
distinct from numeric values), then produces a machine-readable quality report
covering record counts, duplicates, date coverage, numeric sanity and missing
values across all 38 districts.

No observations are imputed or generated here. Missing values are reported as
missing, never replaced.
"""

from __future__ import annotations

import argparse
import json
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

import pandas as pd

from tn_districts import District, load_districts

PROJECT_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DATASET = PROJECT_ROOT / "data" / "processed" / "tamil_nadu_weather_2015_2025.csv"
DEFAULT_REPORT = PROJECT_ROOT / "reports" / "dataset_quality_report.json"
DEFAULT_MANIFEST = PROJECT_ROOT / "data" / "raw" / "manifest.json"

DEFAULT_START = date(2015, 1, 1)
DEFAULT_END = date(2025, 12, 31)

METADATA_COLUMNS = ["district", "region", "latitude", "longitude", "date"]

# Daily aggregates produced from the ERA5 hourly variables.
NUMERIC_COLUMNS = [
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

REQUIRED_COLUMNS = METADATA_COLUMNS + NUMERIC_COLUMNS

DATASET_METADATA = {
    "source": "Open-Meteo Historical Weather API",
    "source_url": "https://open-meteo.com/en/docs/historical-weather-api",
    "model": "ERA5",
    "provider": "European Centre for Medium-Range Weather Forecasts (ECMWF) via Open-Meteo",
    "timezone": "Asia/Kolkata",
    "attribution": (
        "Historical weather data provided by Open-Meteo (https://open-meteo.com/). "
        "ERA5 reanalysis data is produced by ECMWF/Copernicus Climate Change Service."
    ),
}


def read_dataset(path: Path) -> pd.DataFrame:
    """Load the CSV with every cell as text, preserving blanks."""

    return pd.read_csv(
        path,
        dtype=str,
        keep_default_na=False,
        na_filter=False,
        encoding="utf-8",
    )


def _numeric_stats(raw: pd.Series) -> dict[str, Any]:
    stripped = raw.fillna("").astype(str).str.strip()
    empty_mask = stripped.eq("")
    numeric = pd.to_numeric(stripped.where(~empty_mask), errors="coerce")
    invalid_mask = ~empty_mask & numeric.isna()
    valid = numeric.dropna()

    def rounded(value: float) -> float | None:
        if pd.isna(value):
            return None
        return round(float(value), 4)

    return {
        "missing": int(empty_mask.sum()),
        "non_numeric": int(invalid_mask.sum()),
        "valid": int(valid.shape[0]),
        "min": rounded(valid.min()) if not valid.empty else None,
        "max": rounded(valid.max()) if not valid.empty else None,
        "mean": rounded(valid.mean()) if not valid.empty else None,
    }


def _load_manifest(path: Path | None) -> dict[str, Any] | None:
    if not path or not path.exists():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None


def _manifest_failures(manifest: dict[str, Any] | None) -> list[dict[str, Any]]:
    if not manifest:
        return []
    failures: list[dict[str, Any]] = []
    for status in manifest.get("districts", []):
        failed_years = status.get("failed_years") or []
        error = status.get("error")
        if failed_years or error:
            failures.append(
                {
                    "district": status.get("district"),
                    "error": error,
                    "failed_years": failed_years,
                }
            )
    return failures


def build_quality_report(
    dataset_path: Path,
    districts: list[District],
    start: date = DEFAULT_START,
    end: date = DEFAULT_END,
    manifest_path: Path | None = DEFAULT_MANIFEST,
) -> dict[str, Any]:
    """Build a quality report dict for the processed dataset."""

    df = read_dataset(dataset_path)
    total_records = int(df.shape[0])

    missing_columns = [column for column in REQUIRED_COLUMNS if column not in df.columns]

    master = {item["name"]: item for item in districts}
    master_names = [item["name"] for item in districts]
    master_name_set = set(master_names)

    expected_days = (end - start).days + 1
    expected_dates = pd.date_range(start=start, end=end, freq="D").strftime("%Y-%m-%d")
    expected_date_set = set(expected_dates)

    present_names = (
        sorted(set(df["district"].astype(str).str.strip().tolist()))
        if "district" in df.columns
        else []
    )
    present_name_set = set(present_names)
    missing_districts = [name for name in master_names if name not in present_name_set]
    unknown_districts = sorted(present_name_set - master_name_set)

    # Duplicate district-date rows.
    if {"district", "date"}.issubset(df.columns):
        keys = df[["district", "date"]].copy()
        keys["district"] = keys["district"].str.strip()
        keys["date"] = keys["date"].str.strip()
        duplicate_records = int(keys.duplicated(subset=["district", "date"]).sum())
        unique_district_date = int(keys.drop_duplicates().shape[0])
    else:
        duplicate_records = 0
        unique_district_date = 0

    # Date parsing and range validation.
    if "date" in df.columns:
        date_text = df["date"].fillna("").astype(str).str.strip()
        parsed_dates = pd.to_datetime(date_text, errors="coerce")
        empty_dates = int(date_text.eq("").sum())
        invalid_dates = int(parsed_dates.isna().sum()) - empty_dates
        within_range = parsed_dates.dropna().dt.date
        out_of_range = int(((within_range < start) | (within_range > end)).sum())
    else:
        empty_dates = total_records
        invalid_dates = 0
        out_of_range = 0

    # Numeric field validation.
    numeric_report: list[dict[str, Any]] = []
    total_missing_values = 0
    total_non_numeric = 0
    for column in NUMERIC_COLUMNS:
        if column in df.columns:
            stats = _numeric_stats(df[column])
        else:
            stats = {"missing": total_records, "non_numeric": 0, "valid": 0, "min": None, "max": None, "mean": None}
        stats["column"] = column
        stats["missing_pct"] = (
            round(stats["missing"] / total_records * 100, 3) if total_records else 0.0
        )
        total_missing_values += stats["missing"]
        total_non_numeric += stats["non_numeric"]
        numeric_report.append(stats)

    # Coordinate consistency against the master list.
    coordinate_errors: list[dict[str, Any]] = []
    coordinate_checked = 0
    if {"district", "latitude", "longitude"}.issubset(df.columns):
        pairs = df[["district", "latitude", "longitude"]].drop_duplicates()
        for _, row in pairs.iterrows():
            name = str(row["district"]).strip()
            expected = master.get(name)
            if expected is None:
                continue
            coordinate_checked += 1
            try:
                lat = float(str(row["latitude"]).strip())
                lng = float(str(row["longitude"]).strip())
            except (TypeError, ValueError):
                coordinate_errors.append({"district": name, "reason": "non-numeric coordinates"})
                continue
            if abs(lat - expected["lat"]) > 1e-4 or abs(lng - expected["lng"]) > 1e-4:
                coordinate_errors.append(
                    {
                        "district": name,
                        "expected": {"lat": expected["lat"], "lng": expected["lng"]},
                        "found": {"lat": lat, "lng": lng},
                    }
                )

    # Per-district record counts and date coverage.
    district_reports: list[dict[str, Any]] = []
    all_full_coverage = True
    for name in master_names:
        if "district" in df.columns:
            subset = df[df["district"].astype(str).str.strip() == name]
        else:
            subset = df.iloc[0:0]
        records = int(subset.shape[0])
        if "date" in subset.columns and records:
            dates = set(subset["date"].astype(str).str.strip())
        else:
            dates = set()
        valid_dates = dates & expected_date_set
        missing_dates = len(expected_date_set - dates)
        extra_dates = len(dates - expected_date_set)
        if records == 0 or missing_dates:
            all_full_coverage = False
        district_reports.append(
            {
                "district": name,
                "region": master[name]["region"],
                "records": records,
                "expected_records": expected_days,
                "first_date": min(dates) if dates else None,
                "last_date": max(dates) if dates else None,
                "missing_dates": missing_dates,
                "extra_dates": extra_dates,
                "dates_with_records": len(valid_dates),
            }
        )

    manifest = _load_manifest(manifest_path)
    fetch_failures = _manifest_failures(manifest)

    checks = {
        "required_columns_present": not missing_columns,
        "all_38_districts_present": not missing_districts,
        "no_unknown_districts": not unknown_districts,
        "unique_district_date_records": duplicate_records == 0,
        "coordinates_match_master": not coordinate_errors,
        "dates_parse": invalid_dates == 0 and empty_dates == 0,
        "dates_within_configured_period": out_of_range == 0,
        "full_date_coverage": all_full_coverage,
        "numeric_fields_valid": total_non_numeric == 0,
        "no_missing_values": total_missing_values == 0,
    }

    hard_check_names = [
        "required_columns_present",
        "all_38_districts_present",
        "no_unknown_districts",
        "unique_district_date_records",
        "coordinates_match_master",
        "dates_parse",
        "dates_within_configured_period",
        "full_date_coverage",
        "numeric_fields_valid",
    ]
    hard_failures = [name for name in hard_check_names if not checks[name]]

    if hard_failures:
        status = "fail"
    elif total_missing_values or fetch_failures:
        status = "pass_with_warnings"
    else:
        status = "pass"

    expected_records = len(master_names) * expected_days

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "dataset": {
            **DATASET_METADATA,
            "path": str(dataset_path),
            "period": {"start": start.isoformat(), "end": end.isoformat()},
            "expected_days": expected_days,
            "columns": REQUIRED_COLUMNS,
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
        },
        "summary": {
            "status": status,
            "districts_expected": len(master_names),
            "districts_present": len(present_names),
            "districts_missing": missing_districts,
            "unknown_districts": unknown_districts,
            "total_records": total_records,
            "expected_records": expected_records,
            "record_coverage_pct": round(total_records / expected_records * 100, 3)
            if expected_records
            else 0.0,
            "unique_district_date_records": unique_district_date,
            "duplicate_records": duplicate_records,
            "missing_values_total": total_missing_values,
            "non_numeric_values_total": total_non_numeric,
            "empty_dates": empty_dates,
            "invalid_dates": invalid_dates,
            "out_of_range_dates": out_of_range,
            "coordinate_errors": len(coordinate_errors),
            "fetch_failures": fetch_failures,
            "hard_failures": hard_failures,
            "checks": checks,
        },
        "columns": numeric_report,
        "districts": district_reports,
        "coordinate_errors": coordinate_errors,
        "missing_columns": missing_columns,
        "manifest": manifest.get("summary") if manifest else None,
    }


def write_report(report: dict[str, Any], path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(report, indent=2), encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate the processed TN weather dataset.")
    parser.add_argument("--dataset", type=Path, default=DEFAULT_DATASET)
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT)
    parser.add_argument("--manifest", type=Path, default=DEFAULT_MANIFEST)
    parser.add_argument("--start", default=DEFAULT_START.isoformat())
    parser.add_argument("--end", default=DEFAULT_END.isoformat())
    args = parser.parse_args()

    if not args.dataset.exists():
        print(f"[validate] dataset not found: {args.dataset}")
        return 1

    districts = load_districts()
    start = date.fromisoformat(args.start)
    end = date.fromisoformat(args.end)

    report = build_quality_report(
        dataset_path=args.dataset,
        districts=districts,
        start=start,
        end=end,
        manifest_path=args.manifest,
    )
    write_report(report, args.report)

    summary = report["summary"]
    print(f"[validate] status: {summary['status']}")
    print(
        f"[validate] districts: {summary['districts_present']}/"
        f"{summary['districts_expected']} present, {len(summary['districts_missing'])} missing"
    )
    print(
        f"[validate] records: {summary['total_records']} "
        f"(expected {summary['expected_records']}, coverage {summary['record_coverage_pct']}%)"
    )
    print(
        f"[validate] duplicates: {summary['duplicate_records']} | "
        f"missing values: {summary['missing_values_total']} | "
        f"non-numeric: {summary['non_numeric_values_total']}"
    )
    if summary["hard_failures"]:
        print(f"[validate] hard failures: {', '.join(summary['hard_failures'])}")
    print(f"[validate] report written to {args.report}")
    return 0 if summary["status"] in {"pass", "pass_with_warnings"} else 1


if __name__ == "__main__":
    raise SystemExit(main())
