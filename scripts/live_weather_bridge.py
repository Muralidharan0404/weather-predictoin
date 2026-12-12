"""Return live Open-Meteo weather records as JSON for the backend API."""

from __future__ import annotations

import argparse
import json
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime
from types import SimpleNamespace
from typing import Any
from zoneinfo import ZoneInfo

from collect_live_weather import SOURCE, _collect_district, _select_districts
from live_pipeline import OPEN_METEO_ENDPOINT, TIMEZONE, LiveWeatherError
from tn_districts import load_districts

KOLKATA = ZoneInfo(TIMEZONE)


def _parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Fetch live Open-Meteo weather as JSON."
    )
    parser.add_argument("--district", default=None)
    parser.add_argument("--endpoint", default=OPEN_METEO_ENDPOINT)
    parser.add_argument("--timeout", type=float, default=15.0)
    parser.add_argument("--retries", type=int, default=2)
    parser.add_argument("--workers", type=int, default=6)
    return parser.parse_args()


def _error_entry(district: dict[str, Any], exc: Exception) -> dict[str, Any]:
    if isinstance(exc, LiveWeatherError):
        code = "LIVE_WEATHER_UNAVAILABLE"
        details = exc.details
    else:
        code = "LIVE_WEATHER_FAILED"
        details = {}
    return {
        "district": district["name"],
        "code": code,
        "message": str(exc),
        "details": details,
    }


def _payload(
    status: str,
    data: Any,
    summary: dict[str, Any],
    errors: list[dict[str, Any]],
) -> dict[str, Any]:
    return {
        "source": "live",
        "provider": SOURCE,
        "timezone": TIMEZONE,
        "generated_at": datetime.now(KOLKATA).isoformat(timespec="seconds"),
        "status": status,
        "summary": summary,
        "data": data,
        "errors": errors,
    }


def main() -> int:
    args = _parse_args()
    all_districts = load_districts()
    requested = [args.district] if args.district else None
    selected, invalid = _select_districts(all_districts, requested)
    if invalid:
        payload = _payload(
            "invalid_district",
            None,
            {
                "total_districts": 0,
                "successful_districts": 0,
                "failed_districts": 0,
                "failed_district_names": [],
            },
            [],
        )
        payload["error"] = {
            "code": "INVALID_DISTRICT",
            "message": "One or more districts are not in the Tamil Nadu master list",
            "details": {"invalid_districts": invalid},
        }
        print(json.dumps(payload, ensure_ascii=False, default=str))
        return 2

    fetch_args = SimpleNamespace(
        endpoint=args.endpoint,
        timeout=args.timeout,
        retries=args.retries,
    )
    records: list[dict[str, Any]] = []
    errors: list[dict[str, Any]] = []
    workers = max(1, min(args.workers, len(selected)))

    if len(selected) == 1:
        try:
            records.append(_collect_district(selected[0], fetch_args))
        except Exception as exc:
            errors.append(_error_entry(selected[0], exc))
    else:
        with ThreadPoolExecutor(max_workers=workers) as executor:
            futures = {
                executor.submit(_collect_district, district, fetch_args): district
                for district in selected
            }
            for future in as_completed(futures):
                district = futures[future]
                try:
                    records.append(future.result())
                except Exception as exc:
                    errors.append(_error_entry(district, exc))

        if errors:
            failed_names = {item["district"] for item in errors}
            retry_districts = [
                district for district in selected if district["name"] in failed_names
            ]
            retry_workers = max(1, min(args.workers, len(retry_districts)))
            recovered: set[str] = set()
            with ThreadPoolExecutor(max_workers=retry_workers) as executor:
                futures = {
                    executor.submit(_collect_district, district, fetch_args): district
                    for district in retry_districts
                }
                for future in as_completed(futures):
                    district = futures[future]
                    try:
                        records.append(future.result())
                        recovered.add(district["name"])
                    except Exception:
                        pass
            if recovered:
                errors = [item for item in errors if item["district"] not in recovered]

    records.sort(key=lambda item: item["district"])
    errors.sort(key=lambda item: item["district"])
    summary = {
        "total_districts": len(selected),
        "successful_districts": len(records),
        "failed_districts": len(errors),
        "failed_district_names": [item["district"] for item in errors],
    }
    if not records:
        print(
            json.dumps(
                _payload("error", None, summary, errors),
                ensure_ascii=False,
                default=str,
            )
        )
        return 4

    data = records[0] if len(selected) == 1 else records
    status = "ok" if not errors else "partial"
    print(
        json.dumps(
            _payload(status, data, summary, errors),
            ensure_ascii=False,
            default=str,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
