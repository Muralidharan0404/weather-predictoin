import { useOutletContext } from 'react-router-dom'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts'
import { Thermometer, TrendingUp, TrendingDown, Flame, Snowflake } from 'lucide-react'
import PageHeader from '../components/dashboard/PageHeader'
import StatCard from '../components/dashboard/StatCard'
import DataBadge from '../components/common/DataBadge'
import DistrictPicker from '../components/common/DistrictPicker'
import TemperatureChart from '../components/dashboard/TemperatureChart'
import { useTemperaturePrediction } from '../hooks/useWeatherData'
import { formatDistrictLabel } from '../data/districts'

export default function TemperatureTrends() {
  const { selectedCity, onCityChange } = useOutletContext()
  const { data, source } = useTemperaturePrediction(selectedCity)
  const monthly = data.monthly || []

  const avg = monthly.length ? monthly.reduce((a, m) => a + (m.avg || 0), 0) / monthly.length : 0
  const hottest = monthly.reduce((a, b) => ((b.avg || 0) > (a.avg || 0) ? b : a), monthly[0] || {})
  const coolest = monthly.reduce((a, b) => ((b.avg || 0) < (a.avg || 0) ? b : a), monthly[0] || {})
  const amplitude = ((hottest.avg ?? 0) - (coolest.avg ?? 0)).toFixed(1)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Temperature Trends"
        description={`Long-term temperature trends for ${formatDistrictLabel(selectedCity)}, Tamil Nadu.`}
        badge={<DataBadge source={source} />}
      >
        <DistrictPicker value={selectedCity} onChange={onCityChange} className="w-48" />
      </PageHeader>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Annual Average" value={avg.toFixed(1)} unit="°C" subtitle="Climatological mean" icon={Thermometer} accent="amber" />
        <StatCard title="Hottest Month" value={hottest.month || '—'} subtitle={`${hottest.avg ?? 0}°C avg · ${hottest.max ?? 0}°C max`} icon={Flame} accent="rose" />
        <StatCard title="Coolest Month" value={coolest.month || '—'} subtitle={`${coolest.avg ?? 0}°C avg · ${coolest.min ?? 0}°C min`} icon={Snowflake} accent="sky" />
        <StatCard title="Seasonal Amplitude" value={amplitude} unit="°C" subtitle="Hottest − coolest" icon={TrendingUp} accent="emerald" />
      </div>

      <TemperatureChart data={monthly} subtitle={`Monthly avg / max / min · ${formatDistrictLabel(selectedCity)}`} />

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm xl:col-span-2">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-800">Monthly Maximum Temperature</h3>
            <p className="text-xs text-slate-500">Peak temperature by month (°C)</p>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthly} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e8f1f8" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: '10px', border: '1px solid #e0f2fe', fontSize: '12px' }} />
                <Bar dataKey="max" name="Max temp (°C)" fill="#f59e0b" radius={[6, 6, 0, 0]} barSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-amber-100 bg-gradient-to-br from-amber-50 to-white p-5 shadow-sm">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-700">
              <Flame size={14} /> Peak heat
            </p>
            <p className="mt-2 text-2xl font-bold text-slate-800">{hottest.month} · {hottest.max ?? 0}°C</p>
            <p className="mt-1 text-xs text-slate-500">Highest maximum temperature of the year.</p>
          </div>
          <div className="rounded-2xl border border-sky-100 bg-gradient-to-br from-sky-50 to-white p-5 shadow-sm">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-sky-700">
              <TrendingDown size={14} /> Coolest period
            </p>
            <p className="mt-2 text-2xl font-bold text-slate-800">{coolest.month} · {coolest.min ?? 0}°C</p>
            <p className="mt-1 text-xs text-slate-500">Lowest minimum temperature of the year.</p>
          </div>
        </div>
      </div>
    </div>
  )
}
