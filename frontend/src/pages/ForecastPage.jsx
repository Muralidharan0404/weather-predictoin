import { useOutletContext } from 'react-router-dom'
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts'
import { CalendarDays, CloudRain, Droplets, Thermometer } from 'lucide-react'
import PageHeader from '../components/dashboard/PageHeader'
import DataBadge from '../components/common/DataBadge'
import DistrictPicker from '../components/common/DistrictPicker'
import { useWeeklyForecast } from '../hooks/useWeatherData'
import { formatDistrictLabel } from '../data/districts'

export default function ForecastPage() {
  const { selectedCity, onCityChange } = useOutletContext()
  const weekly = useWeeklyForecast(selectedCity)
  const tomorrow = weekly[1] || weekly[0]

  return (
    <div className="space-y-6">
      <PageHeader
        title="7-Day Forecast"
        description={`Week-ahead weather outlook for ${formatDistrictLabel(selectedCity)}, Tamil Nadu.`}
        badge={<DataBadge source="demo" />}
      >
        <DistrictPicker value={selectedCity} onChange={onCityChange} className="w-48" />
      </PageHeader>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Tomorrow Temp</p>
          <p className="mt-2 text-2xl font-bold text-slate-800">{tomorrow.temp}°C</p>
          <p className="mt-1 text-xs text-slate-500">High of {tomorrow.temp + 3}°C</p>
        </div>
        <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Tomorrow Rain</p>
          <p className="mt-2 text-2xl font-bold text-slate-800">{tomorrow.rain}%</p>
          <p className="mt-1 text-xs text-slate-500">{tomorrow.rainfall} mm expected</p>
        </div>
        <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Avg Humidity</p>
          <p className="mt-2 text-2xl font-bold text-slate-800">
            {Math.round(weekly.reduce((a, d) => a + d.humidity, 0) / weekly.length)}%
          </p>
          <p className="mt-1 text-xs text-slate-500">Across the week</p>
        </div>
        <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Wettest Day</p>
          <p className="mt-2 text-2xl font-bold text-slate-800">
            {weekly.reduce((a, b) => (b.rain > a.rain ? b : a)).day}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {weekly.reduce((a, b) => (b.rain > a.rain ? b : a)).rain}% rain chance
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800">
              <CalendarDays size={16} className="text-sky-600" /> Weekly Temperature &amp; Rain
            </h3>
            <p className="text-xs text-slate-500">{formatDistrictLabel(selectedCity)} · next 7 days (demo)</p>
          </div>
          <span className="rounded-md bg-sky-50 px-2 py-1 text-[10px] font-medium text-sky-700">Demo</span>
        </div>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={weekly} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
              <defs>
                <linearGradient id="forecastTemp" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#e8f1f8" vertical={false} />
              <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={{ borderRadius: '10px', border: '1px solid #e0f2fe', fontSize: '12px' }} />
              <Area type="monotone" dataKey="temp" name="Temp (°C)" stroke="#0284c7" strokeWidth={2.5} fill="url(#forecastTemp)" />
              <Area type="monotone" dataKey="rain" name="Rain (%)" stroke="#7dd3fc" strokeWidth={2} strokeDasharray="5 4" fillOpacity={0} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        {weekly.map((d) => (
          <div key={d.isoDate} className="rounded-2xl border border-sky-100 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold text-slate-800">{d.day}</p>
            <p className="text-[10px] text-slate-400">{d.date}</p>
            <p className="mt-3 inline-flex items-center gap-1 text-lg font-bold text-slate-800">
              <Thermometer size={15} className="text-amber-500" /> {d.temp}°
            </p>
            <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-sky-700">
              <CloudRain size={12} /> {d.rain}%
            </p>
            <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-slate-500">
              <Droplets size={12} /> {d.humidity}%
            </p>
          </div>
        ))}
      </div>
    </div>
  )
}
