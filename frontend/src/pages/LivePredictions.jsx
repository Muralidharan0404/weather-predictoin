import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  Clock,
  CloudRain,
  Database,
  Droplets,
  Gauge,
  MapPin,
  RefreshCw,
  Search,
  Thermometer,
  Wind,
} from 'lucide-react'
import PageHeader from '../components/dashboard/PageHeader'
import StatCard from '../components/dashboard/StatCard'
import DataBadge from '../components/common/DataBadge'
import { useLivePredictions } from '../hooks/useLivePredictions'

function formatNumber(value, digits = 1) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—'
  return Number(value).toFixed(digits)
}

function formatDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function formatTimestamp(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function probabilityTone(value) {
  if (value >= 65) return 'text-rose-600 bg-rose-50 ring-rose-100'
  if (value >= 40) return 'text-amber-600 bg-amber-50 ring-amber-100'
  return 'text-sky-600 bg-sky-50 ring-sky-100'
}

function LoadingState() {
  return (
    <div className="flex min-h-[420px] flex-col items-center justify-center rounded-2xl border border-sky-100 bg-white p-10 text-center shadow-sm">
      <RefreshCw size={30} className="animate-spin text-sky-500" />
      <h2 className="mt-4 text-lg font-semibold text-slate-800">Running live predictions</h2>
      <p className="mt-2 max-w-md text-sm text-slate-500">
        Fetching Open-Meteo weather for Tamil Nadu and running the saved Joblib models
        for all 38 districts. This can take a little longer than cached views.
      </p>
    </div>
  )
}

function ErrorState({ error, onRetry }) {
  return (
    <div className="rounded-2xl border border-rose-100 bg-rose-50/50 p-8 text-center">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-rose-500 ring-1 ring-rose-100">
        <AlertTriangle size={28} />
      </div>
      <h2 className="mt-4 text-lg font-semibold text-slate-800">Live predictions unavailable</h2>
      <p className="mx-auto mt-2 max-w-xl text-sm text-slate-600">
        {error.message || 'The live prediction service could not be reached.'}
      </p>
      {error.code && (
        <p className="mt-2 inline-flex rounded-full bg-white px-3 py-1 text-[11px] font-medium text-rose-600 ring-1 ring-rose-100">
          {error.code}
        </p>
      )}
      <p className="mx-auto mt-4 max-w-lg text-xs text-slate-500">
        No demo or invented values are substituted. Start the backend and make sure the
        saved model artifacts exist, then retry.
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-5 inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-700"
      >
        <RefreshCw size={15} /> Retry live prediction
      </button>
    </div>
  )
}

function SelectedPrediction({ prediction }) {
  if (!prediction) return null
  const provider = prediction.provider_forecast
  const current = prediction.current
  const features = Object.entries(prediction.input_features || {})
  const history = prediction.history || []

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Selected district</p>
            <h2 className="mt-1 text-xl font-bold text-slate-800">{prediction.district}</h2>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
              <MapPin size={13} className="text-sky-500" /> {prediction.region} Tamil Nadu
            </p>
          </div>
          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 ring-1 ring-emerald-100">
            Tomorrow
          </span>
        </div>

        <div className="mt-4 rounded-2xl bg-gradient-to-br from-sky-600 to-sky-700 p-4 text-white">
          <p className="text-xs font-medium uppercase tracking-wide text-sky-100">
            Rain probability for {formatDate(prediction.target_date)}
          </p>
          <div className="mt-2 flex items-end gap-2">
            <span className="text-4xl font-bold">{formatNumber(prediction.rain_probability_pct, 1)}</span>
            <span className="pb-1 text-sm text-sky-100">%</span>
          </div>
          <div className="mt-3 flex items-center justify-between text-xs text-sky-100">
            <span>{prediction.rain_expected ? 'Rain expected' : 'No rain expected'}</span>
            <span>Threshold {formatNumber(prediction.decision_threshold * 100, 0)}%</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-sky-900/30">
            <div
              className="h-full rounded-full bg-white"
              style={{ width: `${Math.max(0, Math.min(100, prediction.rain_probability_pct))}%` }}
            />
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-sky-50 bg-sky-50/40 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Min temperature</p>
            <p className="mt-1 text-2xl font-bold text-slate-800">
              {formatNumber(prediction.temperature_min_c)}<span className="text-sm font-medium text-slate-400">°C</span>
            </p>
          </div>
          <div className="rounded-xl border border-amber-50 bg-amber-50/50 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Max temperature</p>
            <p className="mt-1 text-2xl font-bold text-slate-800">
              {formatNumber(prediction.temperature_max_c)}<span className="text-sm font-medium text-slate-400">°C</span>
            </p>
          </div>
        </div>

        <p className="mt-4 rounded-xl bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-500">
          {prediction.rainfall_amount_note}
        </p>
      </div>

      <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center gap-2">
          <Database size={16} className="text-sky-600" />
          <h3 className="text-sm font-semibold text-slate-800">Open-Meteo provider forecast</h3>
        </div>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-lg bg-sky-50/50 p-2.5">
            <dt className="text-[10px] uppercase tracking-wide text-slate-500">Rainfall</dt>
            <dd className="mt-1 font-semibold text-slate-800">{formatNumber(provider?.rainfall_mm)} mm</dd>
          </div>
          <div className="rounded-lg bg-sky-50/50 p-2.5">
            <dt className="text-[10px] uppercase tracking-wide text-slate-500">Liquid rain</dt>
            <dd className="mt-1 font-semibold text-slate-800">{formatNumber(provider?.rainfall_mm_liquid)} mm</dd>
          </div>
          <div className="rounded-lg bg-sky-50/50 p-2.5">
            <dt className="text-[10px] uppercase tracking-wide text-slate-500">Min temp</dt>
            <dd className="mt-1 font-semibold text-slate-800">{formatNumber(provider?.temperature_min_c)}°C</dd>
          </div>
          <div className="rounded-lg bg-sky-50/50 p-2.5">
            <dt className="text-[10px] uppercase tracking-wide text-slate-500">Max temp</dt>
            <dd className="mt-1 font-semibold text-slate-800">{formatNumber(provider?.temperature_max_c)}°C</dd>
          </div>
        </dl>
        <p className="mt-3 text-[10px] text-slate-400">
          Provider values are shown separately and are not outputs of the trained model.
        </p>
      </div>

      <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center gap-2">
          <Wind size={16} className="text-sky-600" />
          <h3 className="text-sm font-semibold text-slate-800">Current conditions</h3>
        </div>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-[10px] uppercase tracking-wide text-slate-500">Temperature</dt>
            <dd className="font-semibold text-slate-800">{formatNumber(current?.temperature_c)}°C</dd>
          </div>
          <div>
            <dt className="text-[10px] uppercase tracking-wide text-slate-500">Humidity</dt>
            <dd className="font-semibold text-slate-800">{formatNumber(current?.relative_humidity_pct, 0)}%</dd>
          </div>
          <div>
            <dt className="text-[10px] uppercase tracking-wide text-slate-500">Wind</dt>
            <dd className="font-semibold text-slate-800">{formatNumber(current?.wind_speed_kmh)} km/h</dd>
          </div>
          <div>
            <dt className="text-[10px] uppercase tracking-wide text-slate-500">Cloud cover</dt>
            <dd className="font-semibold text-slate-800">{formatNumber(current?.cloud_cover_pct, 0)}%</dd>
          </div>
        </dl>
        <p className="mt-3 flex items-center gap-1.5 text-[10px] text-slate-400">
          <Clock size={12} /> Input timestamp {formatTimestamp(prediction.input_data_timestamp)}
        </p>
      </div>

      <details className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
        <summary className="cursor-pointer text-sm font-semibold text-slate-800">
          Model input features ({features.length})
        </summary>
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
          {features.map(([key, value]) => (
            <div key={key} className="flex items-center justify-between gap-2 border-b border-slate-50 py-1">
              <dt className="truncate text-slate-500">{key.replaceAll('_', ' ')}</dt>
              <dd className="shrink-0 font-medium text-slate-700">{formatNumber(value, 2)}</dd>
            </div>
          ))}
        </dl>
      </details>

      <details className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
        <summary className="cursor-pointer text-sm font-semibold text-slate-800">
          Recent daily weather ({history.length} days)
        </summary>
        <div className="mt-3 space-y-1.5">
          {history.map((row) => (
            <div key={row.date} className="flex items-center justify-between rounded-lg bg-sky-50/40 px-3 py-1.5 text-xs">
              <span className="text-slate-600">{formatDate(row.date)}</span>
              <span className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1 text-sky-700">
                  <Droplets size={12} /> {formatNumber(row.precipitation_mm)} mm
                </span>
                <span className="inline-flex items-center gap-1 text-slate-600">
                  <Thermometer size={12} /> {formatNumber(row.temperature_mean_c)}°C
                </span>
              </span>
            </div>
          ))}
        </div>
      </details>

      {prediction.warnings?.length > 0 && (
        <div className="rounded-2xl border border-amber-100 bg-amber-50/60 p-4">
          <p className="flex items-center gap-2 text-xs font-semibold text-amber-800">
            <AlertTriangle size={14} /> Prediction warnings
          </p>
          <ul className="mt-2 space-y-1 text-[11px] text-amber-800">
            {prediction.warnings.map((warning) => (
              <li key={warning}>• {warning}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

export default function LivePredictions() {
  const { data, error, loading, refreshing, reload } = useLivePredictions()
  const [query, setQuery] = useState('')
  const [region, setRegion] = useState('All')
  const [selectedName, setSelectedName] = useState(null)

  const predictions = useMemo(() => data?.predictions || [], [data])
  const regions = useMemo(
    () => ['All', ...Array.from(new Set(predictions.map((item) => item.region))).sort()],
    [predictions],
  )
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return predictions.filter((item) => {
      const matchesRegion = region === 'All' || item.region === region
      const matchesQuery =
        !needle ||
        item.district.toLowerCase().includes(needle) ||
        item.region.toLowerCase().includes(needle)
      return matchesRegion && matchesQuery
    })
  }, [predictions, query, region])

  const selected =
    predictions.find((item) => item.district === selectedName) || filtered[0] || predictions[0]

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Live AI Predictions" description="Loading live Open-Meteo predictions." />
        <LoadingState />
      </div>
    )
  }

  if (error) {
    return (
      <div className="space-y-6">
        <PageHeader title="Live AI Predictions" description="Live weather inputs with saved Joblib models." />
        <ErrorState error={error} onRetry={() => reload({ refresh: true })} />
      </div>
    )
  }

  if (!data) return null

  const model = data.model || {}
  const weather = data.weather_source || {}
  const rainfallTest = model.evaluation?.rainfall?.test
  const tempMinTest = model.evaluation?.temperature_min?.test
  const tempMaxTest = model.evaluation?.temperature_max?.test

  return (
    <div className="space-y-6">
      <PageHeader
        title="Live AI Predictions"
        description="Tomorrow's rain probability and temperature range for Tamil Nadu, using live Open-Meteo inputs and saved Joblib models."
        badge={<DataBadge source="live-ai" label="Live weather + AI" />}
      >
        <button
          type="button"
          onClick={() => reload({ refresh: true })}
          disabled={refreshing}
          className="inline-flex items-center gap-2 rounded-lg border border-sky-100 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:border-sky-200 hover:text-sky-700 disabled:opacity-60"
        >
          <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} />
          {refreshing ? 'Refreshing' : 'Refresh'}
        </button>
      </PageHeader>

      <div className="rounded-2xl border border-sky-100 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <Gauge size={14} className="text-sky-600" />
            Model <span className="font-semibold text-slate-800">{model.name || '—'}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock size={14} className="text-sky-600" />
            Target <span className="font-semibold text-slate-800">{formatDate(predictions[0]?.target_date)}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Database size={14} className="text-sky-600" />
            {weather.provider || 'Open-Meteo'} input{' '}
            <span className="font-semibold text-slate-800">{formatTimestamp(weather.input_data_timestamp)}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CloudRain size={14} className="text-sky-600" />
            Rain threshold <span className="font-semibold text-slate-800">{formatNumber(model.rain_threshold_mm)} mm</span>
          </span>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
          The classifier predicts rain probability and a binary class at a {formatNumber(model.rain_threshold_mm)} mm
          threshold. It does not predict rainfall millimetres. Provider rainfall amounts are shown separately.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Districts Predicted"
          value={data.summary.districts_ok}
          unit={`/ ${data.summary.districts_requested}`}
          subtitle={`${data.summary.districts_failed} failed`}
          icon={MapPin}
          accent="sky"
        />
        <StatCard
          title="Rain Expected"
          value={data.summary.rain_expected_districts}
          unit="districts"
          subtitle={`At ${formatNumber(model.classification_threshold * 100, 0)}% decision threshold`}
          icon={CloudRain}
          accent="blue"
        />
        <StatCard
          title="Average Rain Probability"
          value={formatNumber(data.summary.average_rain_probability_pct, 1)}
          unit="%"
          subtitle={`Across ${data.summary.districts_ok} predicted districts`}
          icon={Droplets}
          accent="amber"
        />
        <StatCard
          title="Rain Model ROC-AUC"
          value={rainfallTest ? formatNumber(rainfallTest.roc_auc * 100, 1) : '—'}
          unit="%"
          subtitle={rainfallTest ? `Holdout n=${rainfallTest.n}` : 'Metrics unavailable'}
          icon={Gauge}
          accent="emerald"
        />
      </div>

      {data.status === 'partial' && data.errors?.length > 0 && (
        <div className="rounded-2xl border border-amber-100 bg-amber-50/60 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-amber-800">
            <AlertTriangle size={16} /> Partial live result
          </p>
          <p className="mt-1 text-xs text-amber-800">
            {data.errors.length} district(s) could not be predicted. No values were invented for them.
          </p>
          <ul className="mt-2 space-y-1 text-[11px] text-amber-800">
            {data.errors.map((item) => (
              <li key={item.district}>
                • {item.district}: {item.error?.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.65fr)_minmax(300px,0.85fr)]">
        <div className="overflow-hidden rounded-2xl border border-sky-100 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-sky-50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-800">All district predictions</h2>
              <p className="text-xs text-slate-500">Click a row to inspect inputs and provider values.</p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative">
                <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search district"
                  className="w-full rounded-lg border border-sky-100 bg-white py-1.5 pl-8 pr-2 text-sm text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-sky-300 focus:ring-2 focus:ring-sky-100 sm:w-44"
                />
              </div>
              <select
                value={region}
                onChange={(event) => setRegion(event.target.value)}
                className="rounded-lg border border-sky-100 bg-white px-2.5 py-1.5 text-sm text-slate-700 outline-none focus:border-sky-300 focus:ring-2 focus:ring-sky-100"
              >
                {regions.map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="max-h-[760px] overflow-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="sticky top-0 z-10 bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">District</th>
                  <th className="px-4 py-2.5 font-semibold">Rain</th>
                  <th className="px-4 py-2.5 font-semibold">Min / Max</th>
                  <th className="px-4 py-2.5 font-semibold">Provider rain</th>
                  <th className="px-4 py-2.5 font-semibold">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sky-50">
                {filtered.map((item) => (
                  <tr
                    key={item.district}
                    onClick={() => setSelectedName(item.district)}
                    className={`cursor-pointer transition hover:bg-sky-50/60 ${
                      selected?.district === item.district ? 'bg-sky-50' : ''
                    }`}
                  >
                    <td className="px-4 py-2.5">
                      <p className="font-semibold text-slate-800">{item.district}</p>
                      <p className="text-[10px] text-slate-500">{item.region}</p>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${probabilityTone(item.rain_probability_pct)}`}>
                          {item.rain_expected ? 'Rain' : 'No rain'}
                        </span>
                        <span className="font-semibold text-slate-700">{formatNumber(item.rain_probability_pct, 1)}%</span>
                      </div>
                      <div className="mt-1 h-1 w-24 overflow-hidden rounded-full bg-sky-100">
                        <div className="h-full rounded-full bg-sky-500" style={{ width: `${item.rain_probability_pct}%` }} />
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">
                      {formatNumber(item.temperature_min_c)}° / {formatNumber(item.temperature_max_c)}°
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {formatNumber(item.provider_forecast?.rainfall_mm)} mm
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-500">
                      {formatTimestamp(item.prediction_generated_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filtered.length === 0 && (
              <p className="px-4 py-10 text-center text-sm text-slate-500">No districts match this filter.</p>
            )}
          </div>
        </div>

        <div className="xl:sticky xl:top-4 xl:self-start">
          <SelectedPrediction prediction={selected} />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-sky-100 bg-white p-4 shadow-sm">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Temperature minimum model</p>
          <p className="mt-1 text-sm font-semibold text-slate-800">
            MAE {formatNumber(tempMinTest?.mae)}°C · R² {formatNumber(tempMinTest?.r2, 3)}
          </p>
        </div>
        <div className="rounded-2xl border border-sky-100 bg-white p-4 shadow-sm">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Temperature maximum model</p>
          <p className="mt-1 text-sm font-semibold text-slate-800">
            MAE {formatNumber(tempMaxTest?.mae)}°C · R² {formatNumber(tempMaxTest?.r2, 3)}
          </p>
        </div>
        <div className="rounded-2xl border border-sky-100 bg-white p-4 shadow-sm">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Training coverage</p>
          <p className="mt-1 text-sm font-semibold text-slate-800">
            {model.training_data?.districts_present ?? '—'} of {model.training_data?.districts_expected ?? 38} districts have historical observations
          </p>
        </div>
      </div>

      {data.warnings?.length > 0 && (
        <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
          <p className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <AlertTriangle size={16} className="text-amber-500" /> Transparency notes
          </p>
          <ul className="mt-2 space-y-1 text-[11px] leading-relaxed text-slate-500">
            {data.warnings.filter(Boolean).map((warning) => (
              <li key={warning}>• {warning}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
