import { useOutletContext } from 'react-router-dom'
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend,
} from 'recharts'
import { CloudRain, Droplets, TrendingUp, CalendarX } from 'lucide-react'
import PageHeader from '../components/dashboard/PageHeader'
import StatCard from '../components/dashboard/StatCard'
import DataBadge from '../components/common/DataBadge'
import DistrictPicker from '../components/common/DistrictPicker'
import RainfallChart from '../components/dashboard/RainfallChart'
import { useRainPrediction, useRainfallHistory } from '../hooks/useWeatherData'
import { formatDistrictLabel } from '../data/districts'

export default function RainfallAnalytics() {
  const { selectedCity, onCityChange } = useOutletContext()
  const { data, source } = useRainPrediction(selectedCity)
  const history = useRainfallHistory(selectedCity)

  const monthly = data.monthly || []
  const historyMonthly = history.data.monthly || []
  const annual = monthly.reduce((a, m) => a + (m.actual || 0), 0)
  const wettest = monthly.reduce((a, b) => ((b.actual || 0) > (a.actual || 0) ? b : a), monthly[0] || {})
  const dryMonths = monthly.filter((m) => (m.actual || 0) < 40).length
  const avgProb = historyMonthly.reduce((a, m) => a + (m.probability || 0), 0) / Math.max(1, historyMonthly.length)

  const anomalies = monthly.map((m) => ({
    month: m.month,
    anomaly: Number(((m.actual || 0) - (m.predicted || 0)).toFixed(1)),
  }))

  return (
    <div className="space-y-6">
      <PageHeader
        title="Rainfall Analytics"
        description={`Deep-dive rainfall distribution and anomalies for ${formatDistrictLabel(selectedCity)}.`}
        badge={<DataBadge source={source} />}
      >
        <DistrictPicker value={selectedCity} onChange={onCityChange} className="w-48" />
      </PageHeader>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Annual Rainfall" value={Math.round(annual)} unit="mm" subtitle="Sum of monthly means" icon={CloudRain} accent="sky" />
        <StatCard title="Wettest Month" value={wettest.month || '—'} subtitle={`${wettest.actual ?? 0} mm`} icon={Droplets} accent="blue" />
        <StatCard title="Dry Months" value={dryMonths} unit="mo" subtitle="Below 40 mm" icon={CalendarX} accent="amber" />
        <StatCard title="Avg Probability" value={Math.round(avgProb)} unit="%" subtitle="Across the year" icon={TrendingUp} accent="emerald" />
      </div>

      <RainfallChart data={monthly} subtitle={`Actual vs predicted monthly rainfall · ${formatDistrictLabel(selectedCity)}`} />

      <div className="grid gap-6 xl:grid-cols-2">
        <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-800">Rain Probability by Month</h3>
            <p className="text-xs text-slate-500">Chance of a rainy day (%) from the historical dataset</p>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={historyMonthly} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e8f1f8" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: '10px', border: '1px solid #e0f2fe', fontSize: '12px' }} />
                <Bar dataKey="probability" name="Rain probability (%)" fill="#38bdf8" radius={[6, 6, 0, 0]} barSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-800">Prediction Anomaly</h3>
            <p className="text-xs text-slate-500">Actual minus predicted rainfall (mm) per month</p>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={anomalies} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e8f1f8" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: '10px', border: '1px solid #e0f2fe', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line type="monotone" dataKey="anomaly" name="Anomaly (mm)" stroke="#0284c7" strokeWidth={2.5} dot={{ r: 2 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  )
}
