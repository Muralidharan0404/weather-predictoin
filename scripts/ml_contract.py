from __future__ import annotations

from pathlib import Path
from typing import Any, Iterable

import numpy as np
import pandas as pd

PROJECT_ROOT = Path(__file__).resolve().parents[1]
MODELS_DIR = PROJECT_ROOT / "ml" / "models"
MANIFEST_PATH = MODELS_DIR / "model_manifest.json"
PROCESSED_DATASET = (
    PROJECT_ROOT / "ml" / "data" / "processed" / "tamil_nadu_weather_ml_ready.csv"
)
EVALUATION_REPORT = PROJECT_ROOT / "reports" / "model_evaluation.json"

RAIN_THRESHOLD_MM = 1.0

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

SEASON_CODES = {
    "Winter": 0,
    "Summer": 1,
    "Southwest Monsoon": 2,
    "Northeast Monsoon": 3,
}

IDENTITY_FEATURES = ["latitude", "longitude"]
TIME_FEATURES = ["day", "month", "year", "season_code"]
DAILY_WEATHER_FEATURES = [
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
LAG_FEATURES = [
    "previous_day_rainfall",
    "previous_3day_rainfall",
    "previous_7day_rainfall",
    "previous_day_temperature",
]
FEATURE_COLUMNS = IDENTITY_FEATURES + TIME_FEATURES + DAILY_WEATHER_FEATURES + LAG_FEATURES
TARGET_COLUMNS = [
    "next_day_rain",
    "next_day_temperature_min",
    "next_day_temperature_max",
]

RANGE_RULES: dict[str, tuple[float, float]] = {
    "latitude": (5.0, 16.0),
    "longitude": (74.0, 83.0),
    "day": (1.0, 31.0),
    "month": (1.0, 12.0),
    "year": (2000.0, 2100.0),
    "season_code": (0.0, 3.0),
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
    "previous_day_rainfall": (0.0, 10000.0),
    "previous_3day_rainfall": (0.0, 10000.0),
    "previous_7day_rainfall": (0.0, 10000.0),
    "previous_day_temperature": (-20.0, 60.0),
}


def add_season_code(frame: pd.DataFrame) -> pd.DataFrame:
    result = frame.copy()
    parsed = pd.to_datetime(result["date"], errors="coerce")
    if "day" not in result.columns:
        result["day"] = parsed.dt.day
    if "month" not in result.columns:
        result["month"] = parsed.dt.month
    if "year" not in result.columns:
        result["year"] = parsed.dt.year
    month_numbers = pd.to_numeric(result["month"], errors="coerce")
    result["season_code"] = month_numbers.map(
        lambda month: SEASON_CODES.get(SEASON_BY_MONTH.get(int(month)), -1)
        if pd.notna(month)
        else -1
    )
    return result


def prepare_model_frame(frame: pd.DataFrame) -> pd.DataFrame:
    result = add_season_code(frame)
    for column in FEATURE_COLUMNS + TARGET_COLUMNS:
        if column not in result.columns:
            result[column] = np.nan
        result[column] = pd.to_numeric(result[column], errors="coerce")
    mask = result[FEATURE_COLUMNS + TARGET_COLUMNS].notna().all(axis=1)
    result = result.loc[mask].copy()
    result["next_day_rain"] = result["next_day_rain"].astype("int64")
    return result.reset_index(drop=True)


def validate_feature_vector(features: dict[str, Any], columns: Iterable[str]) -> list[str]:
    problems: list[str] = []
    for column in columns:
        if column not in features or features[column] is None:
            problems.append(f"{column}: missing")
            continue
        try:
            value = float(features[column])
        except (TypeError, ValueError):
            problems.append(f"{column}: not numeric")
            continue
        if not np.isfinite(value):
            problems.append(f"{column}: not finite")
            continue
        limits = RANGE_RULES.get(column)
        if limits and not (limits[0] <= value <= limits[1]):
            problems.append(
                f"{column}: {value} outside [{limits[0]}, {limits[1]}]"
            )
    return problems


def feature_vector_from_row(row: pd.Series, columns: Iterable[str]) -> dict[str, float]:
    return {column: float(row[column]) for column in columns}
