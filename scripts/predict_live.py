from __future__ import annotations

import argparse
import json
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np

from live_pipeline import (
    FORECAST_DAYS,
    OPEN_METEO_ENDPOINT,
    PAST_DAYS,
    TIMEZONE,
    LiveWeatherError,
    MissingHistoricalDataError,
    build_live_features,
    fetch_forecast,
)
from ml_contract import (
    FEATURE_COLUMNS,
    MANIFEST_PATH,
    MODELS_DIR,
    PROJECT_ROOT,
    RAIN_THRESHOLD_MM,
)
from numpy_mlp import predict, predict_proba
from tn_districts import load_districts

SCIENTIFIC_ROUND = 4


class ModelUnavailableError(RuntimeError):
    def __init__(self, message: str, details: dict[str, Any] | None = None):
        super().__init__(message)
        self.details = details or {}


class ModelContractError(RuntimeError):
    def __init__(self, message: str, details: dict[str, Any] | None = None):
        super().__init__(message)
        self.details = details or {}


def _json_default(value: Any) -> Any:
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating,)):
        number = float(value)
        return None if np.isnan(number) or np.isinf(number) else number
    if isinstance(value, (np.bool_,)):
        return bool(value)
    if isinstance(value, Path):
        return str(value)
    raise TypeError(f"Object of type {type(value).__name__} is not JSON serializable")


def _round(value: float, digits: int = SCIENTIFIC_ROUND) -> float:
    return float(round(float(value), digits))


def _error_payload(
    status: str,
    code: str,
    message: str,
    details: dict[str, Any] | None = None,
) -> dict[str, Any]:
    return {
        "source": "live",
        "status": status,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "error": {
            "code": code,
            "message": message,
            "details": details or {},
        },
    }


def load_models() -> tuple[dict[str, Any], dict[str, Any]]:
    if not MANIFEST_PATH.exists():
        raise ModelUnavailableError(
            "The trained model manifest is missing",
            {
                "manifest_path": str(MANIFEST_PATH),
                "expected_models_dir": str(MODELS_DIR),
                "expected_levels": [
                    "rainfall_classifier",
                    "temperature_min_regressor",
                    "temperature_max_regressor",
                ],
            },
        )
    try:
        manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    except Exception as exc:
        raise ModelUnavailableError(
            "The trained model manifest could not be parsed",
            {"manifest_path": str(MANIFEST_PATH), "error": str(exc)},
        )
    required = [
        "rainfall_classifier",
        "temperature_min_regressor",
        "temperature_max_regressor",
    ]
    missing_entries = [key for key in required if key not in manifest.get("models", {})]
    if missing_entries:
        raise ModelUnavailableError(
            "The model manifest does not describe all required models",
            {"manifest_path": str(MANIFEST_PATH), "missing_entries": missing_entries},
        )

    models: dict[str, Any] = {}
    missing_artifacts: list[str] = []
    for key in required:
        artifact = PROJECT_ROOT / manifest["models"][key]["artifact"]
        if not artifact.exists():
            missing_artifacts.append(str(artifact))
            continue
        try:
            models[key] = joblib.load(artifact)
        except Exception as exc:
            raise ModelUnavailableError(
                f"Failed to load Joblib artifact for {key}",
                {"artifact": str(artifact), "error": str(exc)},
            )
    if missing_artifacts:
        raise ModelUnavailableError(
            "One or more trained Joblib artifacts are missing",
            {
                "manifest_path": str(MANIFEST_PATH),
                "missing_artifacts": missing_artifacts,
                "hint": "Run scripts/train_prediction_models.py offline; the API never trains models.",
            },
        )

    features = manifest.get("features") or FEATURE_COLUMNS
    contract_problems: list[str] = []
    expected_tasks = {
        "rainfall_classifier": "classification",
        "temperature_min_regressor": "regression",
        "temperature_max_regressor": "regression",
    }
    for key in required:
        model = models[key]
        model_features = list(model.get("feature_columns") or [])
        if model_features != list(features):
            contract_problems.append(
                f"{key}: artifact features differ from manifest features "
                f"(artifact={model_features}, manifest={list(features)})"
            )
        if model.get("model_type") != "numpy_mlp":
            contract_problems.append(
                f"{key}: unsupported model_type {model.get('model_type')!r}"
            )
        if model.get("task") != expected_tasks[key]:
            contract_problems.append(
                f"{key}: expected task {expected_tasks[key]!r}, "
                f"artifact has {model.get('task')!r}"
            )
        if len(np.asarray(model.get("scaler_mean", []))) != len(features):
            contract_problems.append(
                f"{key}: scaler length does not match feature count {len(features)}"
            )
        if len(np.asarray(model.get("scaler_std", []))) != len(features):
            contract_problems.append(
                f"{key}: scaler_std length does not match feature count {len(features)}"
            )
    if contract_problems:
        raise ModelContractError(
            "The trained model artifacts do not match the shared feature contract",
            {
                "manifest_path": str(MANIFEST_PATH),
                "expected_features": list(features),
                "problems": contract_problems,
            },
        )
    return manifest, models


def _predict_district(
    district: dict[str, Any],
    manifest: dict[str, Any],
    models: dict[str, Any],
    endpoint: str,
    timeout_seconds: float,
    retries: int,
) -> tuple[dict[str, Any], dict[str, Any]]:
    payload, metadata = fetch_forecast(
        district,
        endpoint=endpoint,
        timeout_seconds=timeout_seconds,
        retries=retries,
    )
    features, context = build_live_features(payload, district)
    feature_columns = manifest["features"]
    matrix = np.array(
        [[float(features[column]) for column in feature_columns]], dtype="float64"
    )
    threshold = float(
        manifest.get("classification_threshold", RAIN_THRESHOLD_MM)
    )
    rain_probability = float(predict_proba(models["rainfall_classifier"], matrix)[0])
    temperature_min = float(predict(models["temperature_min_regressor"], matrix)[0])
    temperature_max = float(predict(models["temperature_max_regressor"], matrix)[0])
    target_date = context["target_date"]
    prediction_timestamp = datetime.now(timezone.utc).isoformat()
    warnings: list[str] = []
    if context.get("input_data_timestamp") is None:
        warnings.append("Open-Meteo did not provide a current observation timestamp.")
    if context.get("provider_forecast") is None:
        warnings.append(
            "Open-Meteo did not provide a provider forecast for the target date."
        )
    if temperature_min > temperature_max:
        warnings.append(
            "Predicted minimum temperature is greater than predicted maximum "
            "temperature; the model outputs are reported without post-processing."
        )
    if abs(rain_probability - threshold) < 0.01:
        warnings.append(
            "The rainfall probability is close to the model decision threshold; "
            "treat the binary rain flag as uncertain."
        )
    training_dataset = manifest.get("training_dataset") or {}
    date_range = training_dataset.get("date_range") or {}
    try:
        start_year = int(str(date_range.get("start", ""))[:4])
        end_year = int(str(date_range.get("end", ""))[:4])
        if start_year and end_year and not (start_year <= features["year"] <= end_year):
            warnings.append(
                f"The input year {int(features['year'])} is outside the training "
                f"data range {start_year}-{end_year}; temporal extrapolation may "
                "reduce reliability."
            )
    except (TypeError, ValueError):
        pass
    trained_districts = set(training_dataset.get("districts_present") or [])
    if trained_districts and district["name"] not in trained_districts:
        warnings.append(
            f"{district['name']} was not in the model's historical training set; "
            "this prediction uses Open-Meteo features and district coordinates."
        )
    provider = context.get("provider_forecast") or {}
    prediction = {
        "district": district["name"],
        "region": district["region"],
        "coordinates": {"lat": district["lat"], "lng": district["lng"]},
        "status": "ok",
        "target_date": target_date,
        "prediction_generated_at": prediction_timestamp,
        "input_data_timestamp": context.get("input_data_timestamp"),
        "rain_expected": bool(rain_probability >= threshold),
        "rain_probability": _round(rain_probability, 6),
        "rain_probability_pct": _round(rain_probability * 100, 2),
        "decision_threshold": _round(threshold, 4),
        "predicted_rainfall_mm": None,
        "rainfall_amount_note": (
            "The rainfall classifier predicts a probability and a binary class only; "
            "it does not predict rainfall millimetres. Provider rainfall amount is "
            "shown separately and is not a model output."
        ),
        "temperature_min_c": _round(temperature_min, 1),
        "temperature_max_c": _round(temperature_max, 1),
        "temperature_min_c_raw": _round(temperature_min, 4),
        "temperature_max_c_raw": _round(temperature_max, 4),
        "provider_forecast": provider,
        "current": context.get("current"),
        "input_features": {
            key: _round(value) for key, value in features.items()
        },
        "history": context.get("history"),
        "hour_counts": context.get("hour_counts"),
        "warnings": warnings,
    }
    return prediction, metadata


def build_live_prediction_result(
    selected: list[dict[str, Any]],
    manifest: dict[str, Any],
    models: dict[str, Any],
    endpoint: str,
    timeout_seconds: float,
    retries: int,
    workers: int,
) -> tuple[dict[str, Any], int]:
    predictions: list[dict[str, Any]] = []
    metadata_samples: list[dict[str, Any]] = []
    errors: list[dict[str, Any]] = []
    worker_count = max(1, min(workers, len(selected)))
    if len(selected) == 1:
        try:
            prediction, metadata = _predict_district(
                selected[0],
                manifest,
                models,
                endpoint,
                timeout_seconds,
                retries,
            )
            predictions.append(prediction)
            metadata_samples.append(metadata)
        except (LiveWeatherError, MissingHistoricalDataError) as exc:
            errors.append(
                {
                    "district": selected[0]["name"],
                    "region": selected[0]["region"],
                    "status": "error",
                    "error": {
                        "code": (
                            "MISSING_HISTORICAL_FEATURES"
                            if isinstance(exc, MissingHistoricalDataError)
                            else "LIVE_WEATHER_UNAVAILABLE"
                        ),
                        "message": str(exc),
                        "details": exc.details,
                    },
                }
            )
        except Exception as exc:
            errors.append(
                {
                    "district": selected[0]["name"],
                    "region": selected[0]["region"],
                    "status": "error",
                    "error": {
                        "code": "PREDICTION_FAILED",
                        "message": str(exc),
                        "details": {},
                    },
                }
            )
    else:
        with ThreadPoolExecutor(max_workers=worker_count) as executor:
            futures = {
                executor.submit(
                    _predict_district,
                    district,
                    manifest,
                    models,
                    endpoint,
                    timeout_seconds,
                    retries,
                ): district
                for district in selected
            }
            for future in as_completed(futures):
                district = futures[future]
                try:
                    prediction, metadata = future.result()
                    predictions.append(prediction)
                    metadata_samples.append(metadata)
                except (LiveWeatherError, MissingHistoricalDataError) as exc:
                    errors.append(
                        {
                            "district": district["name"],
                            "region": district["region"],
                            "status": "error",
                            "error": {
                                "code": (
                                    "MISSING_HISTORICAL_FEATURES"
                                    if isinstance(exc, MissingHistoricalDataError)
                                    else "LIVE_WEATHER_UNAVAILABLE"
                                ),
                                "message": str(exc),
                                "details": exc.details,
                            },
                        }
                    )
                except Exception as exc:
                    errors.append(
                        {
                            "district": district["name"],
                            "region": district["region"],
                            "status": "error",
                            "error": {
                                "code": "PREDICTION_FAILED",
                                "message": str(exc),
                                "details": {},
                            },
                        }
                    )

    predictions.sort(key=lambda item: item["district"])
    errors.sort(key=lambda item: item["district"])
    if not predictions:
        payload = _error_payload(
            "live_weather_unavailable",
            "LIVE_WEATHER_UNAVAILABLE",
            "No district prediction could be produced from the live weather API",
            {
                "districts_requested": len(selected),
                "errors": errors,
            },
        )
        payload["model"] = {
            "source": "joblib",
            "manifest_path": str(MANIFEST_PATH),
            "name": manifest.get("model_name"),
        }
        return payload, 4

    generated_at = datetime.now(timezone.utc).isoformat()
    input_timestamps = [
        item.get("input_data_timestamp")
        for item in predictions
        if item.get("input_data_timestamp")
    ]
    fetched_at = (
        metadata_samples[0]["fetched_at"] if metadata_samples else generated_at
    )
    status = "ok" if not errors else "partial"
    warnings = list(manifest.get("warnings", []))
    warnings.append(
        "Current-day daily aggregates include forecast hours for the remainder of "
        "today; the target is tomorrow. No future-day observation is used as input."
    )
    if errors:
        warnings.append(
            f"{len(errors)} district(s) could not be predicted from live weather; "
            "see the per-district error details."
        )
    if manifest.get("training_data", {}).get("districts_present", 0) < 38:
        warnings.append(manifest["training_data"].get("coverage_warning", ""))

    result = {
        "source": "live",
        "status": status,
        "generated_at": generated_at,
        "weather_source": {
            "provider": "Open-Meteo Forecast API",
            "endpoint": endpoint,
            "timezone": TIMEZONE,
            "past_days": PAST_DAYS,
            "forecast_days": FORECAST_DAYS,
            "fetched_at": fetched_at,
            "input_data_timestamp": input_timestamps[0] if input_timestamps else None,
        },
        "model": {
            "source": "joblib",
            "name": manifest.get("model_name"),
            "version": manifest.get("format_version"),
            "manifest_path": str(MANIFEST_PATH),
            "trained_at": manifest.get("created_at"),
            "features": manifest.get("features"),
            "classification_threshold": manifest.get("classification_threshold"),
            "rain_threshold_mm": manifest.get("rain_threshold_mm", RAIN_THRESHOLD_MM),
            "rain_probability_supported": models["rainfall_classifier"].get("task")
            == "classification",
            "training_data": manifest.get("training_data"),
            "evaluation": {
                "rainfall": manifest["models"]["rainfall_classifier"]["metrics"],
                "temperature_min": manifest["models"]["temperature_min_regressor"][
                    "metrics"
                ],
                "temperature_max": manifest["models"]["temperature_max_regressor"][
                    "metrics"
                ],
                "evaluation_report": manifest.get("evaluation_report"),
            },
            "warnings": manifest.get("warnings", []),
        },
        "summary": {
            "districts_requested": len(selected),
            "districts_ok": len(predictions),
            "districts_failed": len(errors),
            "rain_expected_districts": sum(
                1 for item in predictions if item["rain_expected"]
            ),
            "average_rain_probability_pct": _round(
                float(
                    np.mean(
                        [item["rain_probability_pct"] for item in predictions]
                    )
                ),
                2,
            ),
            "temperature_min_c_range": [
                _round(min(item["temperature_min_c"] for item in predictions), 1),
                _round(max(item["temperature_min_c"] for item in predictions), 1),
            ],
            "temperature_max_c_range": [
                _round(min(item["temperature_max_c"] for item in predictions), 1),
                _round(max(item["temperature_max_c"] for item in predictions), 1),
            ],
        },
        "predictions": predictions,
        "errors": errors,
        "warnings": warnings,
    }
    return result, 0


def _parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Fetch live Open-Meteo data and run the saved Joblib models."
    )
    parser.add_argument("--district", default=None)
    parser.add_argument("--districts", default=None)
    parser.add_argument("--all", action="store_true", help="Predict all districts (default)")
    parser.add_argument("--endpoint", default=OPEN_METEO_ENDPOINT)
    parser.add_argument("--timeout", type=float, default=15.0)
    parser.add_argument("--retries", type=int, default=2)
    parser.add_argument("--workers", type=int, default=6)
    parser.add_argument("--pretty", action="store_true")
    return parser.parse_args()


def _select_districts(
    all_districts: list[dict[str, Any]], args: argparse.Namespace
) -> list[dict[str, Any]]:
    if args.district:
        requested = [args.district]
    elif args.districts:
        requested = [item.strip() for item in args.districts.split(",") if item.strip()]
    else:
        return all_districts
    by_name = {item["name"].lower(): item for item in all_districts}
    selected: list[dict[str, Any]] = []
    invalid: list[str] = []
    for name in requested:
        match = by_name.get(name.lower())
        if match:
            selected.append(match)
        else:
            invalid.append(name)
    if invalid:
        raise ValueError(
            json.dumps(
                {
                    "invalid_districts": invalid,
                    "valid_district_count": len(all_districts),
                }
            )
        )
    return selected


def main() -> int:
    args = _parse_args()
    all_districts = load_districts()
    try:
        selected = _select_districts(all_districts, args)
    except ValueError as exc:
        payload = _error_payload(
            "invalid_district",
            "INVALID_DISTRICT",
            "One or more districts are not in the Tamil Nadu master list",
            json.loads(str(exc)),
        )
        print(json.dumps(payload, indent=2 if args.pretty else None))
        return 2

    try:
        manifest, models = load_models()
    except (ModelUnavailableError, ModelContractError) as exc:
        code = (
            "MODEL_UNAVAILABLE"
            if isinstance(exc, ModelUnavailableError)
            else "MODEL_FEATURE_MISMATCH"
        )
        payload = _error_payload(
            "model_unavailable", code, str(exc), exc.details
        )
        payload["model"] = {
            "source": "joblib",
            "manifest_path": str(MANIFEST_PATH),
            "expected_features": FEATURE_COLUMNS,
        }
        print(json.dumps(payload, indent=2 if args.pretty else None))
        return 3

    result, exit_code = build_live_prediction_result(
        selected,
        manifest,
        models,
        args.endpoint,
        args.timeout,
        args.retries,
        args.workers,
    )
    print(
        json.dumps(
            result,
            indent=2 if args.pretty else None,
            default=_json_default,
            allow_nan=False,
        )
    )
    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
