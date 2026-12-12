"""Persistent JSON-lines worker that loads the Joblib models once."""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime
from typing import Any

from live_pipeline import OPEN_METEO_ENDPOINT
from predict_live import (
    ModelContractError,
    ModelUnavailableError,
    _json_default,
    _select_districts,
    build_live_prediction_result,
    load_models,
)
from tn_districts import load_districts


def _send(payload: dict[str, Any]) -> None:
    print(
        json.dumps(payload, default=_json_default, allow_nan=False),
        flush=True,
    )


def _startup_error(exc: Exception) -> dict[str, Any]:
    code = (
        "MODEL_UNAVAILABLE"
        if isinstance(exc, ModelUnavailableError)
        else "MODEL_FEATURE_MISMATCH"
    )
    return {
        "type": "startup_error",
        "generated_at": datetime.now().astimezone().isoformat(timespec="seconds"),
        "error": {
            "code": code,
            "message": str(exc),
            "details": getattr(exc, "details", {}),
        },
    }


def _select_request_districts(
    all_districts: list[dict[str, Any]], request: dict[str, Any]
) -> list[dict[str, Any]]:
    district = request.get("district")
    if not district:
        return all_districts
    args = argparse.Namespace(district=str(district), districts=None)
    return _select_districts(all_districts, args)


def main() -> int:
    try:
        all_districts = load_districts()
        manifest, models = load_models()
    except (ModelUnavailableError, ModelContractError) as exc:
        _send(_startup_error(exc))
        return 3
    except Exception as exc:
        _send(
            {
                "type": "startup_error",
                "error": {
                    "code": "MODEL_WORKER_STARTUP_FAILED",
                    "message": str(exc),
                    "details": {},
                },
            }
        )
        return 3

    _send(
        {
            "type": "ready",
            "loaded_at": datetime.now().astimezone().isoformat(timespec="seconds"),
            "model": {
                "name": manifest.get("model_name"),
                "version": manifest.get("format_version"),
                "trained_at": manifest.get("created_at"),
                "features": manifest.get("features"),
                "feature_count": len(manifest.get("features") or []),
                "classification_threshold": manifest.get("classification_threshold"),
                "rain_probability_supported": models["rainfall_classifier"].get("task")
                == "classification",
            },
            "districts": len(all_districts),
        }
    )

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        request_id: Any = None
        try:
            request = json.loads(line)
            request_id = request.get("id")
            selected = _select_request_districts(all_districts, request)
            payload, exit_code = build_live_prediction_result(
                selected,
                manifest,
                models,
                str(request.get("endpoint") or OPEN_METEO_ENDPOINT),
                float(request.get("timeout", 15.0)),
                int(request.get("retries", 2)),
                int(request.get("workers", 6)),
            )
            _send(
                {
                    "type": "result",
                    "id": request_id,
                    "payload": payload,
                    "exit_code": exit_code,
                }
            )
        except ValueError as exc:
            try:
                details = json.loads(str(exc))
            except Exception:
                details = {"error": str(exc)}
            _send(
                {
                    "type": "error",
                    "id": request_id,
                    "error": {
                        "code": "INVALID_DISTRICT",
                        "status": 404,
                        "message": (
                            "One or more districts are not in the Tamil Nadu "
                            "master list"
                        ),
                        "details": details,
                    },
                }
            )
        except Exception as exc:
            _send(
                {
                    "type": "error",
                    "id": request_id,
                    "error": {
                        "code": "PREDICTION_FAILED",
                        "status": 500,
                        "message": str(exc),
                        "details": {},
                    },
                }
            )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
