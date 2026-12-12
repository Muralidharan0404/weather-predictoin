import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Archive, Clock, CloudRain, MapPin, RefreshCw } from 'lucide-react'
import PageHeader from '../components/dashboard/PageHeader'
import StatCard from '../components/dashboard/StatCard'
import DataBadge from '../components/common/DataBadge'
import { usePredictionHistory } from '../hooks/useLivePredictions'
import { DISTRICTS } from '../data/districts'

function formatNumber(value, digits = 1) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—'
  return Number(value).toFixed(digits)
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

function formatDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

export default function PredictionHistory() {
  const [district, setDistrict] = useState('')
  const { data, error, loading, reload } = usePredictionHistory({
    district: district || null,
    limit: 200,
  })

  const rows = useMemo(() => data?.data || [], [data])
  const uniqueDistricts = useMemo(
    () => new Set(rows.map((row) => row.district)).size,
    [rows],
  )
  const latest = rows[0]?.prediction_generated_at || rows[0]?.history_generated_at

  return (
    <div className="space-y-6">
      <PageHeader
        title="Prediction History"
        description="Recorded live prediction snapshots from the Joblib models and Open-Meteo inputs."
        badge={<DataBadge source="model" label="Recorded history" />}
      >
        <button
          type="button"
          onClick={() => reload()}
          className="inline-flex items-center gap-2 rounded-lg border border-sky-100 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:border-sky-200 hover:text-sky-700"
        >
          <RefreshCw size={15} /> Refresh
        </button>
      </PageHeader>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Recorded Rows" value={rows.length} subtitle={`Limit ${data?.total_rows ?? rows.length}`} icon={Archive} accent="sky" />
        <StatCard title="Snapshots" value={data?.snapshots ?? 0} subtitle="Each live request is recorded" icon={Clock} accent="blue" />
        <StatCard title="Districts Covered" value={uniqueDistricts} subtitle="In the returned rows" icon={MapPin} accent="amber" />
        <StatCard
          title="Latest Prediction"
          value={latest ? formatTimestamp(latest).split(',')[0] : '—'}
          subtitle="Most recent recorded snapshot"
          icon={CloudRain}
          accent="emerald"
        />
      </div>

      <div className="rounded-2xl border border-sky-100 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-800">Recorded predictions</h2>
            <p className="text-xs text-slate-500">
              History is written when live predictions are requested. It contains saved model outputs, not demo rows.
            </p>
          </div>
          <select
            value={district}
            onChange={(event) => setDistrict(event.target.value)}
            className="rounded-lg border border-sky-100 bg-white px-2.5 py-1.5 text-sm text-slate-700 outline-none focus:border-sky-300 focus:ring-2 focus:ring-sky-100"
          >
            <option value="">All districts</option>
            {DISTRICTS.map((item) => (
              <option key={item.name} value={item.name}>{item.name}</option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-100 bg-rose-50/50 p-6 text-center">
          <AlertTriangle size={26} className="mx-auto text-rose-500" />
          <p className="mt-2 text-sm font-semibold text-slate-800">History could not be loaded</p>
          <p className="mt-1 text-xs text-slate-600">{error.message}</p>
          <button
            type="button"
            onClick={() => reload()}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
          >
            <RefreshCw size={13} /> Retry
          </button>
        </div>
      )}

      {loading && !error && (
        <div className="rounded-2xl border border-sky-100 bg-white p-10 text-center shadow-sm">
          <RefreshCw size={24} className="mx-auto animate-spin text-sky-500" />
          <p className="mt-3 text-sm text-slate-500">Loading recorded predictions...</p>
        </div>
      )}

      {!loading && !error && rows.length === 0 && (
        <div className="rounded-2xl border border-dashed border-sky-200 bg-white/70 p-10 text-center">
          <Archive size={30} className="mx-auto text-sky-400" />
          <h2 className="mt-3 text-lg font-semibold text-slate-800">No prediction history yet</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
            {data?.message || 'Run a live prediction to create the first recorded snapshot.'}
          </p>
          <Link
            to="/live-predictions"
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700"
          >
            <CloudRain size={15} /> Open live predictions
          </Link>
        </div>
      )}

      {!loading && !error && rows.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-sky-100 bg-white shadow-sm">
          <div className="max-h-[720px] overflow-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="sticky top-0 z-10 bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Generated</th>
                  <th className="px-4 py-2.5 font-semibold">District</th>
                  <th className="px-4 py-2.5 font-semibold">Target</th>
                  <th className="px-4 py-2.5 font-semibold">Rain</th>
                  <th className="px-4 py-2.5 font-semibold">Min / Max</th>
                  <th className="px-4 py-2.5 font-semibold">Provider rain</th>
                  <th className="px-4 py-2.5 font-semibold">Model</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sky-50">
                {rows.map((row, index) => (
                  <tr key={`${row.district}-${row.prediction_generated_at}-${index}`} className="hover:bg-sky-50/50">
                    <td className="px-4 py-2.5 text-xs text-slate-500">
                      {formatTimestamp(row.prediction_generated_at || row.history_generated_at)}
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="font-semibold text-slate-800">{row.district}</p>
                      <p className="text-[10px] text-slate-500">{row.region}</p>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{formatDate(row.target_date)}</td>
                    <td className="px-4 py-2.5">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${
                        row.rain_expected
                          ? 'bg-rose-50 text-rose-600 ring-rose-100'
                          : 'bg-sky-50 text-sky-600 ring-sky-100'
                      }`}>
                        {row.rain_expected ? 'Rain' : 'No rain'}
                      </span>
                      <span className="ml-2 font-semibold text-slate-700">{formatNumber(row.rain_probability_pct, 1)}%</span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">
                      {formatNumber(row.temperature_min_c)}° / {formatNumber(row.temperature_max_c)}°
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {formatNumber(row.provider_forecast?.rainfall_mm)} mm
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-500">{row.model?.name || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
