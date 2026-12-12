# weather-predictoin

WEATHER PREDICTION ANALYZER USING AI

TN Weather AI is a full-stack weather dashboard for the 38 districts of Tamil
Nadu. The React frontend serves the dashboard and live prediction UI, while the
Node backend exposes the existing dashboard API and the Phase 4 live prediction
API.

## Phase 3A - Historical Weather Dataset Collection

This phase collects genuine historical weather observations for all 38 Tamil
Nadu districts and builds an ML-ready daily dataset. No models are trained in
this phase.

### Source, model and period

- **Source:** [Open-Meteo Historical Weather API](https://open-meteo.com/en/docs/historical-weather-api)
- **Reanalysis model:** ERA5 (European Centre for Medium-Range Weather
  Forecasts / Copernicus Climate Change Service, delivered by Open-Meteo)
- **Period:** 2015-01-01 through 2025-12-31
- **Timezone:** `Asia/Kolkata`
- **Districts and coordinates:** read from the existing
  `backend/data/districts.js` master list, so the pipeline and the web app stay
  consistent.

### Variables and daily aggregation

Hourly ERA5 data is downloaded yearly per district for these variables:

`temperature_2m`, `relative_humidity_2m`, `precipitation`, `rain`,
`pressure_msl`, `cloud_cover`, `wind_speed_10m`, `wind_direction_10m`

The processed CSV contains one row per **district per day**:

| Column | Aggregation |
| --- | --- |
| `temperature_2m` | daily mean |
| `temperature_2m_min` / `temperature_2m_max` | daily min / max |
| `relative_humidity_2m` | daily mean |
| `precipitation` / `rain` | daily sum |
| `pressure_msl` | daily mean |
| `cloud_cover` | daily mean |
| `wind_speed_10m` | daily mean |
| `wind_speed_10m_max` | daily max |
| `wind_direction_10m` | daily circular mean (degrees) |

Metadata columns: `district`, `region`, `latitude`, `longitude`, `date`
(`YYYY-MM-DD`).

Missing observations are **not** filled with random or synthetic values. If the
API omits an hour, the daily aggregate uses the available hours and the missing
value is reported in the quality report.

### Setup

Requires Python 3.10+.

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

On macOS/Linux use `source .venv/bin/activate`.

### Run the collector

```powershell
# Full collection for all 38 districts (2015-2025)
python scripts/download_weather_data.py

# Reuse complete per-district raw files and only fetch what is missing
python scripts/download_weather_data.py

# Force a fresh download for every district
python scripts/download_weather_data.py --force

# Limited run (useful for smoke tests)
python scripts/download_weather_data.py --district Chennai --district Madurai
```

Useful options: `--start`, `--end`, `--workers`, `--max-retries`,
`--retry-base-delay`, `--request-timeout`, `--request-delay`, `--output`,
`--report`, `--no-report`.

The collector handles retries with exponential backoff, HTTP 429 rate limits
(honouring `Retry-After`), server errors, timeouts, empty payloads and
incomplete per-year responses. Complete raw files are reused automatically, so
interrupted runs can resume without re-downloading finished districts.

### Validate the dataset

```powershell
python scripts/validate_dataset.py
```

The validator checks required columns, all 38 districts, duplicate
district-date records, date coverage, coordinate consistency, numeric fields
and missing values, then writes `reports/dataset_quality_report.json`.

### Outputs

```text
data/
  raw/
    <District>.csv          # raw hourly ERA5 records per district
    manifest.json           # source, period, per-district status and failures
  processed/
    tamil_nadu_weather_2015_2025.csv
reports/
  dataset_quality_report.json
scripts/
  download_weather_data.py
  validate_dataset.py
  tn_districts.py
requirements.txt
```

Generated datasets and reports are git-ignored because they are large and
reproducible with the scripts above.

### Attribution

Historical weather data provided by [Open-Meteo](https://open-meteo.com/).
ERA5 reanalysis data is produced by the European Centre for Medium-Range
Weather Forecasts (ECMWF) and the Copernicus Climate Change Service.

## Phase 3B-3E - ML Dataset and Offline Models

`scripts/preprocess_ml_dataset.py` builds `ml/data/processed/tamil_nadu_weather_ml_ready.csv`
with one row per district and day. It adds next-day targets, calendar fields,
season encoding and lag features, then writes
`reports/ml_data_quality_report.json`.

Only 20 of the 38 districts have genuine daily historical observations. The
processed dataset contains 80,360 rows before lag/target filtering; 80,200 rows
are used for model training. The 18 missing districts are listed in the model
manifest and the data-quality report. They are not filled with synthetic daily
observations.

`scripts/train_prediction_models.py` trains three offline models with a pure
NumPy MLP implementation:

- rainfall classifier (`next_day_rain`, threshold `1.0 mm`)
- next-day minimum-temperature regressor
- next-day maximum-temperature regressor

```powershell
python scripts/train_prediction_models.py
```

The trainer writes:

```text
ml/models/
  rainfall_classifier.joblib
  temperature_min_regressor.joblib
  temperature_max_regressor.joblib
  model_manifest.json
reports/
  model_evaluation.json
  district_performance.csv
  model_comparison.csv
```

The models are trained offline and are never retrained by API requests. The
trainer refuses to overwrite existing artifacts unless run with `--force`.
`scikit-learn` is not required; the NumPy implementation avoids compiled
extension dependencies.

## Phase 4 - Live AI Predictions

The live pipeline fetches Open-Meteo forecast data, reproduces the exact daily
feature contract used during training, loads the saved Joblib artifacts, and
predicts tomorrow's rain probability and temperature range for all 38 districts.

```powershell
# Optional one-off CLI check
python scripts/predict_live.py --district Chennai --pretty
python scripts/predict_live.py --all

# Start the API and frontend
npm run backend
npm run dev
```

The API does not train or modify models. Open-Meteo is used for live weather
inputs; the saved Joblib models remain the prediction source.

### API endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/predictions/live` | Live batch prediction for all 38 districts |
| `GET` | `/api/predictions/live/{district}` | Live prediction for one district |
| `GET` | `/api/predictions/live/{district}?refresh=1` | Bypass the server cache |
| `GET` | `/api/predictions/history` | Recorded live prediction snapshots |
| `GET` | `/api/predictions/model-info` | Actual saved-model metrics and training metadata |

`/api/predictions/live` responses include `source: "live"`, the Open-Meteo
input timestamp, the model threshold, the 21 input features, the provider
forecast (shown separately), and warnings. The server caches live batches for
10 minutes by default. History snapshots are written to
`data/predictions/live_history.json`.

Optional environment variables:

- `PYTHON_BIN` - Python interpreter path (defaults to `.venv` on Windows)
- `LIVE_PREDICTIONS_TTL_MS` - live cache TTL, default `600000`
- `LIVE_PREDICTIONS_TIMEOUT_MS` - Python bridge timeout, default `180000`
- `PREDICTION_HISTORY_PATH` - custom history file path
- `MAX_PREDICTION_HISTORY` - maximum stored snapshots, default `200`

### Frontend

New routes:

- `/live-predictions` - all 38 live predictions, per-district detail, input
  features, provider forecast and transparency notes
- `/prediction-history` - recorded live snapshots with district filtering
- `/model-performance` - actual holdout metrics from the saved models, training
  coverage and evaluation setup

The pages do not substitute demo values when live data is unavailable. They
show an explicit error state instead. Existing dashboard/legacy endpoints and
their demo/live labels remain available.

### Important limitations

- The rainfall model predicts a probability and a binary class at a `1.0 mm`
  threshold. It does not predict rainfall millimetres.
- Temperature metrics and district evaluation are genuine only for the 20
  districts with historical observations.
- Live predictions can cover all 38 districts because Open-Meteo is queried by
  district coordinates. This does not imply that the model was trained on all
  38 districts.
- Current-day daily aggregates can include forecast hours for the rest of today;
  the prediction target is tomorrow. No future-day observation is used as an
  input.
- Open-Meteo can fail or return incomplete weather. The API reports per-district
  errors and partial results rather than inventing values.
