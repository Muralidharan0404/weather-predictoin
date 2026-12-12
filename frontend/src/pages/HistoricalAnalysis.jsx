import { useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import {
  AreaChart, Area, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend,
} from 'recharts'
import { CloudRain, Thermometer, Droplets, CalendarDays, TrendingUp, TrendingDown } from 'lucide-react'
import PageHeader from '../components/dashboard/PageHeader'
import StatCard from '../components/dashboard/StatCard'
import DataBadge from '../components/common/DataBadge'
import DistrictPicker from '../components/common/DistrictPicker'
import {
  useRainfallHistory,
  useTemperatureHistory,
} from '../hooks/useWeatherData'
import { formatDistrictLabel } from '../data/districts'

const TABS = [
  { id: 'rainfall', label: 'Rainfall', icon: CloudRain },
  { id: 'temperature', label: 'Temperature', icon: Thermometer },
]

export default function HistoricalAnalysis() {
  const { selectedCity, onCityChange } = useOutletContext()
  const [metric, setMetric] = useState('rainfall')

  const rain = useRainfallHistory(selectedCity)
  const temp = useTemperatureHistory(selectedCity)

  const rainMonthly = rain.data.monthly || []
  const tempMonthly = temp.data.monthly || []

  const totalRain = rainMonthly.reduce((a, m) => a + (m.actual || 0), 0)
  const wettest = rainMonthly.reduce((a, b) => ((b.actual || 0) > (a.actual || 0) ? b : a), rainMonthly[0] || {})
  const monsoon = rainMonthly.filter((m) => ['Oct', 'Nov', 'Dec'].includes(m.month))
  const monsoonTotal = monsoon.reduce((a, m) => a + (m.actual || 0), 0)

  const avgTemp = tempMonthly.length
    ? tempMonthly.reduce((a, m) => a + (m.avg || 0), 0) / tempMonthly.length
    : 0
  const hottest = tempMonthly.reduce((a, b) => ((b.avg || 0) > (a.avg || 0) ? b : a), tempMonthly[0] || {})
  const coolest = tempMonthly.reduce((a, b) => ((b.avg || 0) < (a.avg || 0) ? b : a), tempMonthly[0] || {})

  const source = metric === 'rainfall' ? rain.source : temp.source

  return (
    <div className="space-y-6">
      <PageHeader
        title="Historical Analysis"
        description={`District-wise historical rainfall and temperature analytics for ${formatDistrictLabel(selectedCity)}.`}
        badge={<DataBadge source={source} />}
      >
        <DistrictPicker value={selectedCity} onChange={onCityChange} className="w-48" />
      </PageHeader>

      <div className="inline-flex rounded-xl border border-sky-100 bg-white p-1 shadow-sm">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setMetric(id)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              metric === id ? 'bg-sky-600 text-white shadow-sm' : 'text-slate-600 hover:bg-sky-50'
            }`}
          >
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      {metric === 'rainfall' ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard title="Annual Rainfall" value={Math.round(totalRain)} unit="mm" subtitle="Climatological total" icon={CloudRain} accent="sky" />
            <StatCard title="Wettest Month" value={wettest.month || '—'} subtitle={`${wettest.actual ?? 0} mm`} icon={Droplets} accent="blue" />
            <StatCard title="NE Monsoon" value={Math.round(monsoonTotal)} unit="mm" subtitle="Oct–Dec total" icon={CalendarDays} accent="emerald" />
            <StatCard title="Avg Rain Chance" value={Math.round(rainMonthly.reduce((a, m) => a + (m.probability || 0), 0) / Math.max(1, rainMonthly.length))} unit="%" subtitle="Monthly mean" icon={TrendingUp} accent="amber" />
          </div>

          <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-800">Monthly Rainfall History</h3>
                <p className="text-xs text-slate-500">Mean actual vs observed maximum by month (mm)</p>
              </div>
              <span className="rounded-md bg-sky-50 px-2 py-1 text-[10px] font-medium text-sky-700">Climatology</span>
            </div>
            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={rainMonthly} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                  <defs>
                    <linearGradient id="histRain" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0284c7" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#0284c7" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e8f1f8" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: '10px', border: '1px solid #e0f2fe', fontSize: '12px' }} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Area type="monotone" dataKey="actual" name="Actual mean" stroke="#0284c7" strokeWidth={2.5} fill="url(#histRain)" />
                  <Area type="monotone" dataKey="max" name="Observed max" stroke="#7dd3fc" strokeWidth={2} strokeDasharray="5 4" fillOpacity={0} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard title="Annual Avg Temp" value={avgTemp.toFixed(1)} unit="°C" subtitle="Climatological mean" icon={Thermometer} accent="amber" />
            <StatCard title="Hottest Month" value={hottest.month || '—'} subtitle={`${hottest.avg ?? 0}°C average`} icon={TrendingUp} accent="rose" />
            <StatCard title="Coolest Month" value={coolest.month || '—'} subtitle={`${coolest.avg ?? 0}°C average`} icon={TrendingDown} accent="sky" />
            <StatCard title="Monthly Range" value={((hottest.max ?? 0) - (coolest.min ?? 0)).toFixed(1)} unit="°C" subtitle="Max minus min" icon={CalendarDays} accent="blue" />
          </div>

          <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-800">Monthly Temperature History</h3>
                <p className="text-xs text-slate-500">Climatological avg / max / min by month (°C)</p>
              </div>
              <span className="rounded-md bg-amber-50 px-2 py-1 text-[10px] font-medium text-amber-700">Climatology</span>
            </div>
            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={tempMonthly} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e8f1f8" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: '10px', border: '1px solid #e0f2fe', fontSize: '12px' }} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Line type="monotone" dataKey="max" name="Max" stroke="#f59e0b" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="avg" name="Avg" stroke="#0284c7" strokeWidth={2.5} dot={{ r: 2 }} />
                  <Line type="monotone" dataKey="min" name="Min" stroke="#38bdf8" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}

      <div className="overflow-hidden rounded-2xl border border-sky-100 bg-white shadow-sm">
        <div className="border-b border-sky-50 px-5 py-4">
          <h3 className="text-sm font-semibold text-slate-800">Monthly breakdown</h3>
          <p className="text-xs text-slate-500">{formatDistrictLabel(selectedCity)} · {metric}</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead>
              <tr className="border-b border-sky-50 text-[11px] uppercase tracking-wide text-slate-500">
                <th className="px-4 py-3 font-semibold">Month</th>
                {metric === 'rainfall' ? (
                  <>
                    <th className="px-3 py-3 font-semibold">Mean rain</th>
                    <th className="px-3 py-3 font-semibold">Observed max</th>
                    <th className="px-3 py-3 font-semibold">Rain probability</th>
                  </>
                ) : (
                  <>
                    <th className="px-3 py-3 font-semibold">Avg</th>
                    <th className="px-3 py-3 font-semibold">Max</th>
                    <th className="px-3 py-3 font-semibold">Min</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-sky-50">
              {(metric === 'rainfall' ? rainMonthly : tempMonthly).map((m) => (
                <tr key={m.month} className="text-slate-700">
                  <td className="px-4 py-2.5 font-medium text-slate-800">{m.month}</td>
                  {metric === 'rainfall' ? (
                    <>
                      <td className="px-3 py-2.5">{m.actual} mm</td>
                      <td className="px-3 py-2.5">{m.max ?? '—'} mm</td>
                      <td className="px-3 py-2.5">{m.probability ?? '—'}%</td>
                    </>
                  ) : (
                    <>
                      <td className="px-3 py-2.5">{m.avg}°C</td>
                      <td className="px-3 py-2.5">{m.max}°C</td>
                      <td className="px-3 py-2.5">{m.min}°C</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
