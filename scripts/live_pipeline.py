from __future__ import annotations

import time
from datetime import datetime, timezone
from typing import Any

import numpy as np
import pandas as pd
import requests

from ml_contract import (
    DAILY_WEATHER_FEATURES,
    FEATURE_COLUMNS,
    LAG_FEATURES,
    SEASON_BY_MONTH,
    SEASON_CODES,
    validate_feature_vector,
)

OPEN_METEO_ENDPOINT = "https://api.open-meteo.com/v1/forecast"
HOURLY_VARIABLES = [
    "temperature_2m",
    "relative_humidity_2m",
    "precipitation",
    "rain",
    "pressure_msl",
    "cloud_cover",
    "wind_speed_10m",
    "wind_direction_10m",
]
CURRENT_VARIABLES = [
    "temperature_2m",
    "relative_humidity_2m",
    "surface_pressure",
    "pressure_msl",
    "wind_speed_10m",
    "wind_direction_10m",
    "cloud_cover",
    "precipitation",
]
DAILY_VARIABLES = [
    "temperature_2m_max",
    "temperature_2m_min",
    "precipitation_sum",
    "rain_sum",
]
PAST_DAYS = 8
FORECAST_DAYS = 2
TIMEZONE = "Asia/Kolkata"


class LiveWeatherError(RuntimeError):
    def __init__(self, message: str, details: dict[str, Any] | None = None):
        super().__init__(message)
        self.details = details or {}


class MissingHistoricalDataError(RuntimeError):
    def __init__(self, message: str, details: dict[str, Any] | None = None):
        super().__init__(message)
        self.details = details or {}


def _request_params(district: dict[str, Any]) -> dict[str, Any]:
    return {
        "latitude": district["lat"],
        "longitude": district["lng"],
        "current": ",".join(CURRENT_VARIABLES),
        "hourly": ",".join(HOURLY_VARIABLES),
        "daily": ",".join(DAILY_VARIABLES),
        "past_days": PAST_DAYS,
        "forecast_days": FORECAST_DAYS,
        "timezone": TIMEZONE,
    }


def fetch_forecast(
    district: dict[str, Any],
    endpoint: str = OPEN_METEO_ENDPOINT,
    timeout_seconds: float = 15.0,
    retries: int = 2,
    session: requests.Session | None = None,
) -> tuple[dict[str, Any], dict[str, Any]]:
    params = _request_params(district)
    requester = session or requests
    last_error: Exception | None = None
    for attempt in range(retries + 1):
        try:
            response = requester.get(endpoint, params=params, timeout=timeout_seconds)
            if 400 <= response.status_code < 500:
                raise LiveWeatherError(
                    f"Open-Meteo rejected the request with HTTP {response.status_code}",
                    {
                        "status_code": response.status_code,
                        "body": response.text[:500],
                        "district": district["name"],
                    },
                )
            if response.status_code >= 500:
                raise LiveWeatherError(
                    f"Open-Meteo returned HTTP {response.status_code}",
                    {
                        "status_code": response.status_code,
                        "district": district["name"],
                    },
                )
            payload = response.json()
            if "hourly" not in payload or "daily" not in payload:
                raise LiveWeatherError(
                    "Open-Meteo response is missing hourly or daily data",
                    {"district": district["name"]},
                )
            metadata = {
                "endpoint": endpoint,
                "parameters": {
                    "latitude": district["lat"],
                    "longitude": district["lng"],
                    "past_days": PAST_DAYS,
                    "forecast_days": FORECAST_DAYS,
                    "timezone": TIMEZONE,
                },
                "fetched_at": datetime.now(timezone.utc).isoformat(),
                "attempts": attempt + 1,
            }
            return payload, metadata
        except LiveWeatherError:
            raise
        except requests.RequestException as exc:
            last_error = exc
            if attempt < retries:
                time.sleep(0.5 * (attempt + 1))
    raise LiveWeatherError(
        f"Open-Meteo request failed after {retries + 1} attempts: {last_error}",
        {"district": district["name"]},
    )


def _numeric_series(hourly: dict[str, Any], name: str) -> pd.Series:
    values = hourly.get(name)
    if values is None:
        raise LiveWeatherError(f"Open-Meteo hourly data is missing {name}")
    return pd.to_numeric(pd.Series(values), errors="coerce")


def hourly_to_daily(payload: dict[str, Any], district: dict[str, Any]) -> tuple[pd.DataFrame, dict[str, int]]:
    hourly = payload["hourly"]
    times = pd.to_datetime(hourly.get("time", []), errors="coerce")
    frame = pd.DataFrame({"time": times})
    for name in HOURLY_VARIABLES:
        frame[name] = _numeric_series(hourly, name).to_numpy()
    frame = frame.loc[frame["time"].notna()].copy()
    if frame.empty:
        raise LiveWeatherError(
            "Open-Meteo returned no valid hourly timestamps",
            {"district": district["name"]},
        )
    frame["date"] = frame["time"].dt.strftime("%Y-%m-%d")
    frame["_wd_sin"] = np.sin(np.deg2rad(frame["wind_direction_10m"]))
    frame["_wd_cos"] = np.cos(np.deg2rad(frame["wind_direction_10m"]))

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
            hour_count=("time", "count"),
        )
        .reset_index()
    )
    daily["wind_direction_10m"] = (
        np.degrees(np.arctan2(daily["_wd_sin"], daily["_wd_cos"])) % 360
    )
    daily = daily.drop(columns=["_wd_sin", "_wd_cos"])
    for name in DAILY_WEATHER_FEATURES:
        daily[name] = pd.to_numeric(daily[name], errors="coerce").round(2)
    hour_counts = {
        str(row["date"]): int(row["hour_count"]) for _, row in daily.iterrows()
    }
    return daily, hour_counts


def add_lag_features(daily: pd.DataFrame) -> pd.DataFrame:
    result = daily.sort_values("date").copy()
    result["previous_day_rainfall"] = result["precipitation"].shift(1).round(2)
    result["previous_3day_rainfall"] = (
        result["precipitation"].shift(1).rolling(3, min_periods=3).sum().round(2)
    )
    result["previous_7day_rainfall"] = (
        result["precipitation"].shift(1).rolling(7, min_periods=7).sum().round(2)
    )
    result["previous_day_temperature"] = (
        result["temperature_2m"].shift(1).round(2)
    )
    return result


def _today_from_payload(payload: dict[str, Any]) -> str:
    current = payload.get("current") or {}
    current_time = current.get("time")
    if isinstance(current_time, str) and len(current_time) >= 10:
        return current_time[:10]
    daily_times = (payload.get("daily") or {}).get("time") or []
    if len(daily_times) >= 2:
        return str(daily_times[-2])
    raise LiveWeatherError("Open-Meteo response does not include a usable current date")


def _provider_forecast(payload: dict[str, Any], target_date: str) -> dict[str, Any] | None:
    daily = payload.get("daily") or {}
    dates = daily.get("time") or []
    if target_date not in dates:
        return None
    index = dates.index(target_date)
    values: dict[str, Any] = {}
    for name in DAILY_VARIABLES:
        series = daily.get(name) or []
        values[name] = series[index] if index < len(series) else None
    return {
        "source": "Open-Meteo Forecast API",
        "target_date": target_date,
        "rainfall_mm": values.get("precipitation_sum"),
        "rainfall_mm_liquid": values.get("rain_sum"),
        "temperature_min_c": values.get("temperature_2m_min"),
        "temperature_max_c": values.get("temperature_2m_max"),
    }


def build_live_features(
    payload: dict[str, Any], district: dict[str, Any]
) -> tuple[dict[str, float], dict[str, Any]]:
    daily, hour_counts = hourly_to_daily(payload, district)
    today = _today_from_payload(payload)
    target_date = (
        pd.Timestamp(today) + pd.Timedelta(days=1)
    ).strftime("%Y-%m-%d")
    enriched = add_lag_features(daily)
    row_frame = enriched.loc[enriched["date"] == today]
    if row_frame.empty:
        raise MissingHistoricalDataError(
            f"Open-Meteo did not return a daily row for today ({today})",
            {
                "district": district["name"],
                "today": today,
                "available_dates": daily["date"].tolist(),
            },
        )
    row = row_frame.iloc[0]
    parsed_today = pd.Timestamp(today)
    features: dict[str, float] = {
        "latitude": float(district["lat"]),
        "longitude": float(district["lng"]),
        "day": float(parsed_today.day),
        "month": float(parsed_today.month),
        "year": float(parsed_today.year),
        "season_code": float(
            SEASON_CODES[SEASON_BY_MONTH[parsed_today.month]]
        ),
    }
    for name in DAILY_WEATHER_FEATURES:
        features[name] = row[name]
    for name in LAG_FEATURES:
        features[name] = row[name]
    features = {
        key: float(value) if value is not None else float("nan")
        for key, value in features.items()
    }
    problems = validate_feature_vector(features, FEATURE_COLUMNS)
    if problems:
        raise MissingHistoricalDataError(
            "Live inputs are incomplete or outside the training contract",
            {
                "district": district["name"],
                "today": today,
                "target_date": target_date,
                "problems": problems,
                "hour_counts": hour_counts,
                "feature_row": features,
            },
        )
    current = payload.get("current") or {}
    context = {
        "today": today,
        "target_date": target_date,
        "feature_row_date": today,
        "input_data_timestamp": current.get("time"),
        "hour_counts": hour_counts,
        "history": [
            {
                "date": str(item["date"]),
                "precipitation_mm": _safe_number(item["precipitation"]),
                "temperature_mean_c": _safe_number(item["temperature_2m"]),
            }
            for _, item in enriched.tail(PAST_DAYS + 2).iterrows()
        ],
        "current": {
            "time": current.get("time"),
            "temperature_c": _safe_number(current.get("temperature_2m")),
            "relative_humidity_pct": _safe_number(
                current.get("relative_humidity_2m")
            ),
            "surface_pressure_hpa": _safe_number(current.get("surface_pressure")),
            "pressure_msl_hpa": _safe_number(current.get("pressure_msl")),
            "wind_speed_kmh": _safe_number(current.get("wind_speed_10m")),
            "wind_direction_deg": _safe_number(current.get("wind_direction_10m")),
            "cloud_cover_pct": _safe_number(current.get("cloud_cover")),
            "precipitation_mm": _safe_number(current.get("precipitation")),
        },
        "provider_forecast": _provider_forecast(payload, target_date),
    }
    return features, context


def _safe_number(value: Any) -> float | int | None:
    if value is None:
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if np.isnan(number) or np.isinf(number):
        return None
    return number
