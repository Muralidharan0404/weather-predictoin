import { useOutletContext } from 'react-router-dom'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell,
} from 'recharts'
import { CloudRain, Droplets, Gauge, Target, CalendarDays } from 'lucide-react'
import PageHeader from '../components/dashboard/PageHeader'
import StatCard from '../components/dashboard/StatCard'
import DataBadge from '../components/common/DataBadge'
import DistrictPicker from '../components/common/DistrictPicker'
import RainfallChart from '../components/dashboard/RainfallChart'
import { useRainPrediction } from '../hooks/useWeatherData'
import { formatDistrictLabel } from '../data/districts'

function probabilityColor(p) {
  if (p >= 65) return '#0284c7'
  if (p >= 40) return '#38bdf8'
  return '#bae6fd'
}

export default function RainfallPrediction() {
  const { selectedCity, onCityChange } = useOutletContext()
  const { data, source } = useRainPrediction(selectedCity)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Rainfall Prediction"
        description={`AI-powered rainfall probability and expected volume for ${formatDistrictLabel(selectedCity)}.`}
        badge={<DataBadge source={source} />}
      >
        <DistrictPicker value={selectedCity} onChange={onCityChange} className="w-48" />
      </PageHeader>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Next-Day Rain Chance" value={data.nextDayProbability} unit="%" subtitle={`Tomorrow · ${formatDistrictLabel(selectedCity)}`} icon={CloudRain} accent="sky" />
        <StatCard title="Expected Rainfall" value={data.expectedMm} unit="mm" subtitle="Next 24 hours" icon={Droplets} accent="blue" />
        <StatCard title="Model Confidence" value={data.confidence} unit="%" subtitle={data.model} icon={Target} accent="emerald" />
        <StatCard title="Forecast Horizon" value={data.outlook.length} unit="days" subtitle="Daily outlook" icon={CalendarDays} accent="amber" />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-800">5-Day Rain Probability</h3>
              <p className="text-xs text-slate-500">Daily chance of rainfall (%) · model output</p>
            </div>
            <span className="rounded-md bg-sky-50 px-2 py-1 text-[10px] font-medium text-sky-700">AI</span>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.outlook} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e8f1f8" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: '10px', border: '1px solid #e0f2fe', fontSize: '12px' }} />
                <Bar dataKey="probability" name="Rain chance (%)" radius={[6, 6, 0, 0]} barSize={34}>
                  {data.outlook.map((entry) => (
                    <Cell key={entry.date} fill={probabilityColor(entry.probability)} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-800">Daily Outlook</h3>
            <p className="text-xs text-slate-500">Probability and expected rainfall volume</p>
          </div>
          <ul className="space-y-2">
            {data.outlook.map((d, i) => (
              <li key={d.date} className="flex items-center gap-3 rounded-xl border border-sky-50 bg-sky-50/40 px-3 py-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-xs font-bold text-sky-700 ring-1 ring-sky-100">
                  {i === 0 ? '1d' : `${i + 1}d`}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-800">{d.day} · {d.date}</p>
                  <p className="text-[11px] text-slate-500">{d.expectedMm} mm expected</p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-1.5 w-20 overflow-hidden rounded-full bg-sky-100">
                    <div className="h-full rounded-full bg-sky-500" style={{ width: `${d.probability}%` }} />
                  </div>
                  <span className="w-9 text-right text-sm font-semibold text-slate-800">{d.probability}%</span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <RainfallChart data={data.monthly} subtitle={`Monthly actual vs predicted rainfall · ${formatDistrictLabel(selectedCity)}`} />

      <div className="flex items-start gap-2 rounded-xl border border-sky-100 bg-white/70 px-4 py-3 text-[11px] text-slate-500">
        <Gauge size={14} className="mt-0.5 shrink-0 text-sky-500" />
        <p>
          Predictions are produced by <span className="font-medium text-slate-700">{data.model}</span> trained on the
          Tamil Nadu district weather dataset. {source === 'demo' && 'The backend API is not reachable, so these values are clearly-labelled demo output.'}
        </p>
      </div>
    </div>
  )
}
