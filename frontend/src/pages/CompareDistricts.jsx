import { useMemo, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts'
import { GitCompareArrows, Search, Plus, X, Check } from 'lucide-react'
import PageHeader from '../components/dashboard/PageHeader'
import DataBadge from '../components/common/DataBadge'
import { DISTRICTS, formatDistrictLabel } from '../data/districts'
import { useDistrictCompare } from '../hooks/useWeatherData'

const MAX_COMPARE = 6

export default function CompareDistricts() {
  const { selectedCity } = useOutletContext()
  const [picked, setPicked] = useState(() =>
    [...new Set([selectedCity, 'Coimbatore', 'Madurai'])].slice(0, MAX_COMPARE),
  )
  const [query, setQuery] = useState('')

  const { data: rows, source } = useDistrictCompare(picked)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return DISTRICTS.filter((d) => !q || d.name.toLowerCase().includes(q) || d.region.toLowerCase().includes(q))
  }, [query])

  const chartData = rows.map((r) => ({
    district: r.district,
    temp: r.current.temp,
    rainChance: r.rainChance,
    nextDayTemp: r.nextDayTemp,
    rainfall: r.current.rainfall,
  }))

  function toggle(name) {
    setPicked((prev) => {
      if (prev.includes(name)) return prev.filter((d) => d !== name)
      if (prev.length >= MAX_COMPARE) return prev
      return [...prev, name]
    })
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="District Comparison"
        description={`Compare weather and predictions across up to ${MAX_COMPARE} of Tamil Nadu's 38 districts.`}
        badge={<DataBadge source={source} />}
      />

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
          <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800">
            <GitCompareArrows size={16} className="text-sky-600" /> Select districts
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">{picked.length} of {MAX_COMPARE} selected</p>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {picked.map((name) => (
              <span key={name} className="inline-flex items-center gap-1 rounded-full bg-sky-100 py-1 pl-2.5 pr-1.5 text-[11px] font-medium text-sky-800">
                {formatDistrictLabel(name)}
                <button type="button" onClick={() => toggle(name)} className="rounded-full p-0.5 hover:bg-sky-200" aria-label={`Remove ${name}`}>
                  <X size={11} />
                </button>
              </span>
            ))}
            {picked.length === 0 && <span className="text-xs text-slate-400">Pick at least one district</span>}
          </div>

          <div className="relative mt-4">
            <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search 38 districts..."
              className="w-full rounded-lg border border-sky-100 bg-sky-50/60 py-1.5 pl-8 pr-2 text-sm text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-sky-300 focus:bg-white focus:ring-2 focus:ring-sky-100"
            />
          </div>

          <ul className="mt-2 max-h-[420px] overflow-y-auto pr-1">
            {filtered.map((d) => {
              const isPicked = picked.includes(d.name)
              const disabled = !isPicked && picked.length >= MAX_COMPARE
              return (
                <li key={d.name}>
                  <button
                    type="button"
                    onClick={() => toggle(d.name)}
                    disabled={disabled}
                    className={`mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm transition ${
                      isPicked
                        ? 'bg-sky-50 text-sky-800'
                        : disabled
                          ? 'cursor-not-allowed text-slate-300'
                          : 'text-slate-600 hover:bg-sky-50 hover:text-sky-700'
                    }`}
                  >
                    <span className={`flex h-4 w-4 items-center justify-center rounded border ${isPicked ? 'border-sky-500 bg-sky-500 text-white' : 'border-slate-300'}`}>
                      {isPicked ? <Check size={11} /> : <Plus size={10} className="text-slate-300" />}
                    </span>
                    <span className="flex-1 truncate">{formatDistrictLabel(d.name)}</span>
                    <span className="text-[10px] text-slate-400">{d.region}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>

        <div className="space-y-6 xl:col-span-2">
          <div className="overflow-hidden rounded-2xl border border-sky-100 bg-white shadow-sm">
            <div className="border-b border-sky-50 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-800">Side-by-side weather</h3>
              <p className="text-xs text-slate-500">Current conditions and next-day predictions</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="border-b border-sky-50 text-[11px] uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-3 font-semibold">District</th>
                    <th className="px-3 py-3 font-semibold">Temp</th>
                    <th className="px-3 py-3 font-semibold">Humidity</th>
                    <th className="px-3 py-3 font-semibold">Wind</th>
                    <th className="px-3 py-3 font-semibold">Rain chance</th>
                    <th className="px-3 py-3 font-semibold">Next-day temp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sky-50">
                  {rows.map((r) => (
                    <tr key={r.district} className="text-slate-700">
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-800">{formatDistrictLabel(r.district)}</p>
                        <p className="text-[10px] uppercase tracking-wide text-sky-600">{r.region}</p>
                      </td>
                      <td className="px-3 py-3 font-semibold">{r.current.temp}°C</td>
                      <td className="px-3 py-3">{r.current.humidity}%</td>
                      <td className="px-3 py-3">{r.current.wind} km/h</td>
                      <td className="px-3 py-3">
                        <span className="inline-flex rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700">{r.rainChance}%</span>
                      </td>
                      <td className="px-3 py-3 font-semibold text-amber-700">{r.nextDayTemp}°C</td>
                    </tr>
                  ))}
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-xs text-slate-400">
                        Select one or more districts to start comparing.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-800">Temperature Comparison</h3>
              <p className="mb-3 text-xs text-slate-500">Current vs next-day (°C)</p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e8f1f8" vertical={false} />
                    <XAxis dataKey="district" tick={{ fontSize: 9, fill: '#64748b' }} axisLine={false} tickLine={false} interval={0} angle={-18} textAnchor="end" height={44} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ borderRadius: '10px', border: '1px solid #e0f2fe', fontSize: '12px' }} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="temp" name="Current" fill="#0ea5e9" radius={[5, 5, 0, 0]} barSize={18} />
                    <Bar dataKey="nextDayTemp" name="Next day" fill="#fbbf24" radius={[5, 5, 0, 0]} barSize={18} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-800">Rain Comparison</h3>
              <p className="mb-3 text-xs text-slate-500">Rain probability (%)</p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e8f1f8" vertical={false} />
                    <XAxis dataKey="district" tick={{ fontSize: 9, fill: '#64748b' }} axisLine={false} tickLine={false} interval={0} angle={-18} textAnchor="end" height={44} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ borderRadius: '10px', border: '1px solid #e0f2fe', fontSize: '12px' }} />
                    <Bar dataKey="rainChance" name="Rain chance (%)" fill="#38bdf8" radius={[5, 5, 0, 0]} barSize={22} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
