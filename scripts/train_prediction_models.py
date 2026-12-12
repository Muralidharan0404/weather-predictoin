from __future__ import annotations

import argparse
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd

from ml_contract import (
    EVALUATION_REPORT,
    FEATURE_COLUMNS,
    MANIFEST_PATH,
    MODELS_DIR,
    PROCESSED_DATASET,
    RAIN_THRESHOLD_MM,
    RANGE_RULES,
    prepare_model_frame,
)
from numpy_mlp import (
    classification_metrics,
    predict,
    predict_proba,
    regression_metrics,
    train_classifier,
    train_regressor,
)
from tn_districts import load_districts

PROJECT_ROOT = Path(__file__).resolve().parents[1]
DISTRICT_PERFORMANCE_CSV = PROJECT_ROOT / "reports" / "district_performance.csv"
MODEL_COMPARISON_CSV = PROJECT_ROOT / "reports" / "model_comparison.csv"

RAINFALL_ARTIFACT = MODELS_DIR / "rainfall_classifier.joblib"
TEMPERATURE_MIN_ARTIFACT = MODELS_DIR / "temperature_min_regressor.joblib"
TEMPERATURE_MAX_ARTIFACT = MODELS_DIR / "temperature_max_regressor.joblib"

TRAIN_END = pd.Timestamp("2021-12-31")
VALIDATION_START = pd.Timestamp("2022-01-01")
VALIDATION_END = pd.Timestamp("2023-12-31")
TEST_START = pd.Timestamp("2024-01-01")

MODEL_NAME = "TN-AI-NeuralNet-v1.0"


def _json_default(value: Any) -> Any:
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating,)):
        number = float(value)
        return None if np.isnan(number) or np.isinf(number) else number
    if isinstance(value, (np.bool_,)):
        return bool(value)
    if isinstance(value, (pd.Timestamp, datetime)):
        return value.isoformat()
    if isinstance(value, Path):
        return str(value)
    raise TypeError(f"Object of type {type(value).__name__} is not JSON serializable")


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _class_balance(values: pd.Series) -> dict[str, Any]:
    values = values.astype("int64")
    return {
        "n": int(values.shape[0]),
        "no_rain": int((values == 0).sum()),
        "rain": int((values == 1).sum()),
        "rain_pct": round(float(values.mean() * 100), 4) if len(values) else None,
    }


def _f1_score(y_true: np.ndarray, predictions: np.ndarray) -> float:
    y_true = np.asarray(y_true, dtype="int64")
    predictions = np.asarray(predictions, dtype="int64")
    true_positive = int(np.sum((y_true == 1) & (predictions == 1)))
    false_positive = int(np.sum((y_true == 0) & (predictions == 1)))
    false_negative = int(np.sum((y_true == 1) & (predictions == 0)))
    precision = (
        true_positive / (true_positive + false_positive)
        if true_positive + false_positive
        else 0.0
    )
    recall = (
        true_positive / (true_positive + false_negative)
        if true_positive + false_negative
        else 0.0
    )
    return 2.0 * precision * recall / (precision + recall) if precision + recall else 0.0


def _best_threshold(y_true: np.ndarray, probabilities: np.ndarray) -> tuple[float, float]:
    best_threshold = 0.5
    best_f1 = -1.0
    for threshold in np.arange(0.05, 0.951, 0.01):
        predictions = (probabilities >= threshold).astype("int64")
        score = _f1_score(y_true, predictions)
        if score > best_f1:
            best_f1 = float(score)
            best_threshold = float(round(threshold, 2))
    return best_threshold, best_f1


def _split_frame(frame: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    dates = pd.to_datetime(frame["date"])
    train = frame.loc[dates <= TRAIN_END].copy()
    validation = frame.loc[
        (dates >= VALIDATION_START) & (dates <= VALIDATION_END)
    ].copy()
    test = frame.loc[dates >= TEST_START].copy()
    return train, validation, test


def _feature_matrix(frame: pd.DataFrame) -> np.ndarray:
    return frame[FEATURE_COLUMNS].to_numpy(dtype="float64")


def _model_summary(model: dict[str, Any]) -> dict[str, Any]:
    return {
        "model_type": model["model_type"],
        "task": model["task"],
        "hidden_size": model["hidden_size"],
        "best_epoch": model["best_epoch"],
        "best_validation_loss": model["best_validation_loss"],
        "feature_count": int(len(model["feature_columns"])),
    }


def _model_comparison_rows(
    rainfall_model: dict[str, Any],
    temperature_min_model: dict[str, Any],
    temperature_max_model: dict[str, Any],
    split_name: str,
    split: pd.DataFrame,
    threshold: float,
    majority_class: int,
    majority_probability: float,
) -> list[dict[str, Any]]:
    features = _feature_matrix(split)
    rows: list[dict[str, Any]] = []

    rain_probabilities = predict_proba(rainfall_model, features)
    rain_predictions = (rain_probabilities >= threshold).astype("int64")
    rows.append(
        {
            "task": "rainfall",
            "model": "neural_net",
            "split": split_name,
            **classification_metrics(
                split["next_day_rain"].to_numpy(), rain_probabilities, rain_predictions
            ),
            "mae": None,
            "rmse": None,
            "r2": None,
        }
    )

    majority_predictions = np.full(split.shape[0], majority_class, dtype="int64")
    majority_probabilities = np.full(split.shape[0], majority_probability, dtype="float64")
    rows.append(
        {
            "task": "rainfall",
            "model": "majority_class_baseline",
            "split": split_name,
            **classification_metrics(
                split["next_day_rain"].to_numpy(),
                majority_probabilities,
                majority_predictions,
            ),
            "mae": None,
            "rmse": None,
            "r2": None,
        }
    )

    persistence_probabilities = features[:, FEATURE_COLUMNS.index("previous_day_rainfall")]
    persistence_predictions = (
        persistence_probabilities >= RAIN_THRESHOLD_MM
    ).astype("int64")
    rows.append(
        {
            "task": "rainfall",
            "model": "previous_day_persistence_baseline",
            "split": split_name,
            **classification_metrics(
                split["next_day_rain"].to_numpy(),
                persistence_probabilities,
                persistence_predictions,
            ),
            "mae": None,
            "rmse": None,
            "r2": None,
        }
    )

    min_predictions = predict(temperature_min_model, features)
    rows.append(
        {
            "task": "temperature_min",
            "model": "neural_net",
            "split": split_name,
            **regression_metrics(
                split["next_day_temperature_min"].to_numpy(), min_predictions
            ),
            "accuracy": None,
            "precision": None,
            "recall": None,
            "f1": None,
            "roc_auc": None,
            "pr_auc": None,
        }
    )
    min_baseline = features[:, FEATURE_COLUMNS.index("temperature_2m_min")]
    rows.append(
        {
            "task": "temperature_min",
            "model": "previous_day_persistence_baseline",
            "split": split_name,
            **regression_metrics(
                split["next_day_temperature_min"].to_numpy(), min_baseline
            ),
            "accuracy": None,
            "precision": None,
            "recall": None,
            "f1": None,
            "roc_auc": None,
            "pr_auc": None,
        }
    )

    max_predictions = predict(temperature_max_model, features)
    rows.append(
        {
            "task": "temperature_max",
            "model": "neural_net",
            "split": split_name,
            **regression_metrics(
                split["next_day_temperature_max"].to_numpy(), max_predictions
            ),
            "accuracy": None,
            "precision": None,
            "recall": None,
            "f1": None,
            "roc_auc": None,
            "pr_auc": None,
        }
    )
    max_baseline = features[:, FEATURE_COLUMNS.index("temperature_2m_max")]
    rows.append(
        {
            "task": "temperature_max",
            "model": "previous_day_persistence_baseline",
            "split": split_name,
            **regression_metrics(
                split["next_day_temperature_max"].to_numpy(), max_baseline
            ),
            "accuracy": None,
            "precision": None,
            "recall": None,
            "f1": None,
            "roc_auc": None,
            "pr_auc": None,
        }
    )
    return rows


def _district_rows(
    test_predictions: pd.DataFrame,
    districts: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for district in districts:
        name = district["name"]
        subset = test_predictions.loc[test_predictions["district"] == name]
        if subset.empty:
            rows.append(
                {
                    "district": name,
                    "region": district["region"],
                    "dataset_status": "not_in_processed_daily_dataset",
                    "test_rows": 0,
                    "rainfall_accuracy": None,
                    "rainfall_precision": None,
                    "rainfall_recall": None,
                    "rainfall_f1": None,
                    "rainfall_roc_auc": None,
                    "rainfall_pr_auc": None,
                    "rainfall_baseline_f1": None,
                    "temp_min_mae": None,
                    "temp_min_rmse": None,
                    "temp_min_r2": None,
                    "temp_min_baseline_mae": None,
                    "temp_max_mae": None,
                    "temp_max_rmse": None,
                    "temp_max_r2": None,
                    "temp_max_baseline_mae": None,
                }
            )
            continue
        rain_model = classification_metrics(
            subset["actual_rain"].to_numpy(),
            subset["proba_rain"].to_numpy(),
            subset["pred_rain"].to_numpy(),
        )
        rain_baseline = classification_metrics(
            subset["actual_rain"].to_numpy(),
            subset["baseline_proba_rain"].to_numpy(),
            subset["baseline_pred_rain"].to_numpy(),
        )
        temp_min = regression_metrics(
            subset["actual_temperature_min"].to_numpy(),
            subset["predicted_temperature_min"].to_numpy(),
        )
        temp_min_baseline = regression_metrics(
            subset["actual_temperature_min"].to_numpy(),
            subset["baseline_temperature_min"].to_numpy(),
        )
        temp_max = regression_metrics(
            subset["actual_temperature_max"].to_numpy(),
            subset["predicted_temperature_max"].to_numpy(),
        )
        temp_max_baseline = regression_metrics(
            subset["actual_temperature_max"].to_numpy(),
            subset["baseline_temperature_max"].to_numpy(),
        )
        rows.append(
            {
                "district": name,
                "region": district["region"],
                "dataset_status": "evaluated",
                "test_rows": int(subset.shape[0]),
                "rainfall_accuracy": rain_model["accuracy"],
                "rainfall_precision": rain_model["precision"],
                "rainfall_recall": rain_model["recall"],
                "rainfall_f1": rain_model["f1"],
                "rainfall_roc_auc": rain_model["roc_auc"],
                "rainfall_pr_auc": rain_model["pr_auc"],
                "rainfall_baseline_f1": rain_baseline["f1"],
                "temp_min_mae": temp_min["mae"],
                "temp_min_rmse": temp_min["rmse"],
                "temp_min_r2": temp_min["r2"],
                "temp_min_baseline_mae": temp_min_baseline["mae"],
                "temp_max_mae": temp_max["mae"],
                "temp_max_rmse": temp_max["rmse"],
                "temp_max_r2": temp_max["r2"],
                "temp_max_baseline_mae": temp_max_baseline["mae"],
            }
        )
    return rows


def _parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Train and persist the TN Weather AI Joblib models."
    )
    parser.add_argument("--dataset", type=Path, default=PROCESSED_DATASET)
    parser.add_argument("--force", action="store_true")
    return parser.parse_args()


def main() -> int:
    args = _parse_args()
    existing = [
        path
        for path in [
            RAINFALL_ARTIFACT,
            TEMPERATURE_MIN_ARTIFACT,
            TEMPERATURE_MAX_ARTIFACT,
            MANIFEST_PATH,
        ]
        if path.exists()
    ]
    if existing and not args.force:
        print("[train] existing model artifacts found; refusing to overwrite:")
        for path in existing:
            print(f"[train]   {path}")
        print("[train] pass --force only if you intend to replace them")
        return 1

    if not args.dataset.exists():
        print(f"[train] dataset not found: {args.dataset}")
        return 1

    raw = pd.read_csv(args.dataset, low_memory=False)
    frame = prepare_model_frame(raw)
    train, validation, test = _split_frame(frame)
    if train.empty or validation.empty or test.empty:
        print(
            f"[train] empty chronological split: train={len(train)}, "
            f"validation={len(validation)}, test={len(test)}"
        )
        return 1

    x_train = _feature_matrix(train)
    x_validation = _feature_matrix(validation)
    x_test = _feature_matrix(test)

    print(f"[train] rows: train={len(train)} validation={len(validation)} test={len(test)}")
    print("[train] fitting rainfall classifier")
    rainfall_model = train_classifier(
        x_train,
        train["next_day_rain"].to_numpy(dtype="int64"),
        x_validation,
        validation["next_day_rain"].to_numpy(dtype="int64"),
        hidden_size=32,
        epochs=120,
        patience=15,
        seed=42,
    )
    rainfall_model["feature_columns"] = FEATURE_COLUMNS

    print("[train] fitting minimum temperature regressor")
    temperature_min_model = train_regressor(
        x_train,
        train["next_day_temperature_min"].to_numpy(dtype="float64"),
        x_validation,
        validation["next_day_temperature_min"].to_numpy(dtype="float64"),
        hidden_size=48,
        epochs=120,
        patience=15,
        seed=43,
    )
    temperature_min_model["feature_columns"] = FEATURE_COLUMNS

    print("[train] fitting maximum temperature regressor")
    temperature_max_model = train_regressor(
        x_train,
        train["next_day_temperature_max"].to_numpy(dtype="float64"),
        x_validation,
        validation["next_day_temperature_max"].to_numpy(dtype="float64"),
        hidden_size=48,
        epochs=120,
        patience=15,
        seed=44,
    )
    temperature_max_model["feature_columns"] = FEATURE_COLUMNS

    validation_rain_probabilities = predict_proba(rainfall_model, x_validation)
    threshold, validation_f1 = _best_threshold(
        validation["next_day_rain"].to_numpy(dtype="int64"),
        validation_rain_probabilities,
    )

    majority_class = int(train["next_day_rain"].mean() >= 0.5)
    majority_probability = float(train["next_day_rain"].mean())

    validation_rows = _model_comparison_rows(
        rainfall_model,
        temperature_min_model,
        temperature_max_model,
        "validation",
        validation,
        threshold,
        majority_class,
        majority_probability,
    )
    test_rows = _model_comparison_rows(
        rainfall_model,
        temperature_min_model,
        temperature_max_model,
        "test",
        test,
        threshold,
        majority_class,
        majority_probability,
    )

    test_rain_probabilities = predict_proba(rainfall_model, x_test)
    test_rain_predictions = (test_rain_probabilities >= threshold).astype("int64")
    test_min_predictions = predict(temperature_min_model, x_test)
    test_max_predictions = predict(temperature_max_model, x_test)

    test_predictions = test[
        [
            "district",
            "region",
            "date",
            "next_day_rain",
            "next_day_temperature_min",
            "next_day_temperature_max",
            "previous_day_rainfall",
            "temperature_2m_min",
            "temperature_2m_max",
        ]
    ].copy()
    test_predictions = test_predictions.rename(
        columns={
            "next_day_rain": "actual_rain",
            "next_day_temperature_min": "actual_temperature_min",
            "next_day_temperature_max": "actual_temperature_max",
        }
    )
    test_predictions["proba_rain"] = test_rain_probabilities
    test_predictions["pred_rain"] = test_rain_predictions
    test_predictions["baseline_proba_rain"] = test_predictions[
        "previous_day_rainfall"
    ].to_numpy(dtype="float64")
    test_predictions["baseline_pred_rain"] = (
        test_predictions["baseline_proba_rain"] >= RAIN_THRESHOLD_MM
    ).astype("int64")
    test_predictions["predicted_temperature_min"] = test_min_predictions
    test_predictions["predicted_temperature_max"] = test_max_predictions
    test_predictions["baseline_temperature_min"] = test_predictions[
        "temperature_2m_min"
    ].to_numpy(dtype="float64")
    test_predictions["baseline_temperature_max"] = test_predictions[
        "temperature_2m_max"
    ].to_numpy(dtype="float64")

    districts = load_districts()
    district_rows = _district_rows(test_predictions, districts)

    rainfall_test_metrics = classification_metrics(
        test["next_day_rain"].to_numpy(dtype="int64"),
        test_rain_probabilities,
        test_rain_predictions,
    )
    rainfall_validation_metrics = classification_metrics(
        validation["next_day_rain"].to_numpy(dtype="int64"),
        validation_rain_probabilities,
        (validation_rain_probabilities >= threshold).astype("int64"),
    )
    rainfall_test_default = classification_metrics(
        test["next_day_rain"].to_numpy(dtype="int64"),
        test_rain_probabilities,
        (test_rain_probabilities >= 0.5).astype("int64"),
    )

    min_test_metrics = regression_metrics(
        test["next_day_temperature_min"].to_numpy(dtype="float64"),
        test_min_predictions,
    )
    min_validation_metrics = regression_metrics(
        validation["next_day_temperature_min"].to_numpy(dtype="float64"),
        predict(temperature_min_model, x_validation),
    )
    max_test_metrics = regression_metrics(
        test["next_day_temperature_max"].to_numpy(dtype="float64"),
        test_max_predictions,
    )
    max_validation_metrics = regression_metrics(
        validation["next_day_temperature_max"].to_numpy(dtype="float64"),
        predict(temperature_max_model, x_validation),
    )

    present_districts = sorted(frame["district"].unique().tolist())
    missing_districts = [
        district["name"]
        for district in districts
        if district["name"] not in set(present_districts)
    ]
    warnings = [
        (
            f"Only {len(present_districts)} of {len(districts)} districts have genuine "
            "daily observations in the processed dataset."
        ),
        (
            "The rainfall model predicts a probability and a binary class at a "
            f"{RAIN_THRESHOLD_MM} mm threshold; it does not predict rainfall millimetres."
        ),
        (
            "Temperature baselines use the latest observed daily min/max "
            "(the previous day's temperature) as the persistence forecast."
        ),
        (
            "No pre-existing Joblib model artifacts were present when this training "
            "run was executed; these artifacts were created offline and are never "
            "retrained by API requests."
        ),
    ]

    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    EVALUATION_REPORT.parent.mkdir(parents=True, exist_ok=True)

    joblib.dump(rainfall_model, RAINFALL_ARTIFACT)
    joblib.dump(temperature_min_model, TEMPERATURE_MIN_ARTIFACT)
    joblib.dump(temperature_max_model, TEMPERATURE_MAX_ARTIFACT)

    comparison_frame = pd.DataFrame(validation_rows + test_rows)
    comparison_frame.to_csv(MODEL_COMPARISON_CSV, index=False)

    district_frame = pd.DataFrame(district_rows)
    district_frame.to_csv(DISTRICT_PERFORMANCE_CSV, index=False)

    created_at = datetime.now(timezone.utc).isoformat()
    manifest = {
        "format_version": 1,
        "phase": "3C-3E",
        "created_at": created_at,
        "model_family": "NumPyMLP",
        "model_name": MODEL_NAME,
        "training_dataset": {
            "path": str(args.dataset),
            "rows_used": int(frame.shape[0]),
            "date_range": {
                "start": str(frame["date"].min()),
                "end": str(frame["date"].max()),
            },
            "districts_present": present_districts,
            "districts_missing": missing_districts,
        },
        "features": FEATURE_COLUMNS,
        "targets": {
            "rainfall_classifier": "next_day_rain",
            "temperature_min_regressor": "next_day_temperature_min",
            "temperature_max_regressor": "next_day_temperature_max",
        },
        "rain_threshold_mm": RAIN_THRESHOLD_MM,
        "classification_threshold": threshold,
        "split": {
            "train_end": TRAIN_END.strftime("%Y-%m-%d"),
            "validation": [
                VALIDATION_START.strftime("%Y-%m-%d"),
                VALIDATION_END.strftime("%Y-%m-%d"),
            ],
            "test_start": TEST_START.strftime("%Y-%m-%d"),
            "rows": {
                "train": int(train.shape[0]),
                "validation": int(validation.shape[0]),
                "test": int(test.shape[0]),
            },
            "dates": {
                "train": [str(train["date"].min()), str(train["date"].max())],
                "validation": [
                    str(validation["date"].min()),
                    str(validation["date"].max()),
                ],
                "test": [str(test["date"].min()), str(test["date"].max())],
            },
        },
        "class_balance": {
            "train": _class_balance(train["next_day_rain"]),
            "validation": _class_balance(validation["next_day_rain"]),
            "test": _class_balance(test["next_day_rain"]),
        },
        "models": {
            "rainfall_classifier": {
                "name": "TN-AI-NeuralNet-Rainfall-v1.0",
                "type": "NumPyMLP",
                "artifact": str(RAINFALL_ARTIFACT.relative_to(PROJECT_ROOT)),
                "target": "next_day_rain",
                "threshold": threshold,
                "architecture": _model_summary(rainfall_model),
                "metrics": {
                    "validation": rainfall_validation_metrics,
                    "test": rainfall_test_metrics,
                    "test_at_0_5_threshold": rainfall_test_default,
                },
            },
            "temperature_min_regressor": {
                "name": "TN-AI-NeuralNet-TempMin-v1.0",
                "type": "NumPyMLP",
                "artifact": str(TEMPERATURE_MIN_ARTIFACT.relative_to(PROJECT_ROOT)),
                "target": "next_day_temperature_min",
                "architecture": _model_summary(temperature_min_model),
                "metrics": {
                    "validation": min_validation_metrics,
                    "test": min_test_metrics,
                },
            },
            "temperature_max_regressor": {
                "name": "TN-AI-NeuralNet-TempMax-v1.0",
                "type": "NumPyMLP",
                "artifact": str(TEMPERATURE_MAX_ARTIFACT.relative_to(PROJECT_ROOT)),
                "target": "next_day_temperature_max",
                "architecture": _model_summary(temperature_max_model),
                "metrics": {
                    "validation": max_validation_metrics,
                    "test": max_test_metrics,
                },
            },
        },
        "training_data": {
            "districts_present": len(present_districts),
            "districts_expected": len(districts),
            "districts_missing": missing_districts,
            "coverage_warning": (
                "Models were trained on the districts with genuine daily observations. "
                "Live predictions for all 38 districts use Open-Meteo features and "
                "district coordinates."
            ),
        },
        "evaluation_report": str(EVALUATION_REPORT.relative_to(PROJECT_ROOT)),
        "district_performance_csv": str(
            DISTRICT_PERFORMANCE_CSV.relative_to(PROJECT_ROOT)
        ),
        "model_comparison_csv": str(MODEL_COMPARISON_CSV.relative_to(PROJECT_ROOT)),
        "warnings": warnings,
        "live_input_contract": {
            "daily_aggregation": {
                "temperature_2m": "hourly mean",
                "temperature_2m_min": "hourly minimum",
                "temperature_2m_max": "hourly maximum",
                "relative_humidity_2m": "hourly mean",
                "precipitation": "hourly sum",
                "rain": "hourly sum",
                "pressure_msl": "hourly mean",
                "cloud_cover": "hourly mean",
                "wind_speed_10m": "hourly mean",
                "wind_speed_10m_max": "hourly maximum",
                "wind_direction_10m": "circular mean in degrees",
            },
            "lag_features": {
                "previous_day_rainfall": "precipitation from the previous calendar day",
                "previous_3day_rainfall": "sum of precipitation over the previous 3 days",
                "previous_7day_rainfall": "sum of precipitation over the previous 7 days",
                "previous_day_temperature": "mean temperature from the previous calendar day",
            },
            "feature_columns": FEATURE_COLUMNS,
            "input_ranges": {key: list(value) for key, value in RANGE_RULES.items()},
            "no_missing_imputation": True,
        },
    }

    MANIFEST_PATH.write_text(
        json.dumps(manifest, indent=2, default=_json_default), encoding="utf-8"
    )

    report = {
        "generated_at": created_at,
        "phase": "3C-3E",
        "model_name": MODEL_NAME,
        "dataset": {
            "path": str(args.dataset),
            "rows_used": int(frame.shape[0]),
            "rows_available": int(raw.shape[0]),
            "rows_dropped_for_missing_features_or_targets": int(
                raw.shape[0] - frame.shape[0]
            ),
            "districts_present": present_districts,
            "districts_missing": missing_districts,
        },
        "split": manifest["split"],
        "class_balance": manifest["class_balance"],
        "features": FEATURE_COLUMNS,
        "classification_threshold": threshold,
        "classification_threshold_tuning": {
            "selected_on": "validation",
            "selected_f1": validation_f1,
            "grid": "0.05 to 0.95 in 0.01 increments",
        },
        "rainfall": {
            "model": manifest["models"]["rainfall_classifier"],
            "baselines": {
                "majority_class": {
                    "class": majority_class,
                    "training_positive_rate": majority_probability,
                    "validation": classification_metrics(
                        validation["next_day_rain"].to_numpy(dtype="int64"),
                        np.full(validation.shape[0], majority_probability),
                        np.full(validation.shape[0], majority_class, dtype="int64"),
                    ),
                    "test": classification_metrics(
                        test["next_day_rain"].to_numpy(dtype="int64"),
                        np.full(test.shape[0], majority_probability),
                        np.full(test.shape[0], majority_class, dtype="int64"),
                    ),
                },
                "previous_day_persistence": {
                    "threshold_mm": RAIN_THRESHOLD_MM,
                    "validation": classification_metrics(
                        validation["next_day_rain"].to_numpy(dtype="int64"),
                        validation["previous_day_rainfall"].to_numpy(dtype="float64"),
                        (
                            validation["previous_day_rainfall"].to_numpy(dtype="float64")
                            >= RAIN_THRESHOLD_MM
                        ).astype("int64"),
                    ),
                    "test": classification_metrics(
                        test["next_day_rain"].to_numpy(dtype="int64"),
                        test["previous_day_rainfall"].to_numpy(dtype="float64"),
                        (
                            test["previous_day_rainfall"].to_numpy(dtype="float64")
                            >= RAIN_THRESHOLD_MM
                        ).astype("int64"),
                    ),
                },
            },
        },
        "temperature_min": {
            "model": manifest["models"]["temperature_min_regressor"],
            "baseline": {
                "name": "previous_day_temperature_persistence",
                "validation": regression_metrics(
                    validation["next_day_temperature_min"].to_numpy(dtype="float64"),
                    validation["temperature_2m_min"].to_numpy(dtype="float64"),
                ),
                "test": regression_metrics(
                    test["next_day_temperature_min"].to_numpy(dtype="float64"),
                    test["temperature_2m_min"].to_numpy(dtype="float64"),
                ),
            },
        },
        "temperature_max": {
            "model": manifest["models"]["temperature_max_regressor"],
            "baseline": {
                "name": "previous_day_temperature_persistence",
                "validation": regression_metrics(
                    validation["next_day_temperature_max"].to_numpy(dtype="float64"),
                    validation["temperature_2m_max"].to_numpy(dtype="float64"),
                ),
                "test": regression_metrics(
                    test["next_day_temperature_max"].to_numpy(dtype="float64"),
                    test["temperature_2m_max"].to_numpy(dtype="float64"),
                ),
            },
        },
        "district_performance": {
            "csv": str(DISTRICT_PERFORMANCE_CSV.relative_to(PROJECT_ROOT)),
            "districts_evaluated": int(
                sum(1 for row in district_rows if row["dataset_status"] == "evaluated")
            ),
            "districts_without_daily_data": int(
                sum(1 for row in district_rows if row["dataset_status"] != "evaluated")
            ),
        },
        "model_comparison": {
            "csv": str(MODEL_COMPARISON_CSV.relative_to(PROJECT_ROOT)),
            "rows": int(comparison_frame.shape[0]),
        },
        "artifacts": {
            "manifest": str(MANIFEST_PATH.relative_to(PROJECT_ROOT)),
            "rainfall_classifier": {
                "path": str(RAINFALL_ARTIFACT.relative_to(PROJECT_ROOT)),
                "sha256": _sha256(RAINFALL_ARTIFACT),
            },
            "temperature_min_regressor": {
                "path": str(TEMPERATURE_MIN_ARTIFACT.relative_to(PROJECT_ROOT)),
                "sha256": _sha256(TEMPERATURE_MIN_ARTIFACT),
            },
            "temperature_max_regressor": {
                "path": str(TEMPERATURE_MAX_ARTIFACT.relative_to(PROJECT_ROOT)),
                "sha256": _sha256(TEMPERATURE_MAX_ARTIFACT),
            },
        },
        "warnings": warnings,
        "notes": [
            "All metrics are computed on chronological hold-out splits; no scores are hardcoded.",
            "Rows with missing model features or targets were excluded, not imputed.",
            "District metrics cover only the districts present in the processed daily dataset.",
            "The models are pure NumPy MLPs serialized with Joblib because compiled scikit-learn extensions are blocked by the host Application Control policy.",
        ],
    }
    EVALUATION_REPORT.write_text(
        json.dumps(report, indent=2, default=_json_default), encoding="utf-8"
    )

    print(f"[train] classification threshold: {threshold}")
    print(
        f"[train] rainfall test accuracy={rainfall_test_metrics['accuracy']:.4f} "
        f"f1={rainfall_test_metrics['f1']:.4f} "
        f"roc_auc={rainfall_test_metrics['roc_auc']:.4f}"
    )
    print(
        f"[train] temp min test MAE={min_test_metrics['mae']:.4f} "
        f"RMSE={min_test_metrics['rmse']:.4f} R2={min_test_metrics['r2']:.4f}"
    )
    print(
        f"[train] temp max test MAE={max_test_metrics['mae']:.4f} "
        f"RMSE={max_test_metrics['rmse']:.4f} R2={max_test_metrics['r2']:.4f}"
    )
    print(f"[train] artifacts: {MODELS_DIR}")
    print(f"[train] manifest: {MANIFEST_PATH}")
    print(f"[train] evaluation report: {EVALUATION_REPORT}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
