import {
  CloudSun, CloudRain, Thermometer, Droplets, Wind, Activity, MapPin, Layers,
} from 'lucide-react'
import PageHeader from '../components/dashboard/PageHeader'
import StatCard from '../components/dashboard/StatCard'
import RainfallChart from '../components/dashboard/RainfallChart'
import TemperatureChart from '../components/dashboard/TemperatureChart'
import RecentPredictions from '../components/dashboard/RecentPredictions'
import QuickActions from '../components/dashboard/QuickActions'
import DataBadge from '../components/common/DataBadge'
import { useCurrentWeather, useWeeklyForecast } from '../hooks/useWeatherData'
import { useModelInfo } from '../hooks/useLivePredictions'
import { getMonthlyRainfall, getMonthlyTemperature } from '../data/weatherEngine'
import { getDistrict } from '../data/districts'
import { RECENT_PREDICTIONS } from '../data/mockData'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'

export default function Dashboard({ selectedCity }) {
  const { data: weather, source } = useCurrentWeather(selectedCity)
  const { data: modelInfo } = useModelInfo()
  const weekly = useWeeklyForecast(selectedCity)
  const rainfallTrend = getMonthlyRainfall(selectedCity)
  const tempTrend = getMonthlyTemperature(selectedCity)
  const district = getDistrict(selectedCity)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description={`Live overview and AI forecast summary for ${selectedCity}, Tamil Nadu.`}
        badge={<DataBadge source={source} />}
      >
        <div className="inline-flex items-center gap-2 rounded-lg border border-sky-100 bg-white px-3 py-2 text-sm text-slate-600 shadow-sm">
          <MapPin size={15} className="text-sky-600" />
          <span className="font-medium text-slate-800">{selectedCity}</span>
          <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-medium text-sky-700">
            {district.region}
          </span>
        </div>
      </PageHeader>

      {/* Stat cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Current Temperature" value={weather.temp} unit="°C" subtitle={weather.condition} icon={Thermometer} accent="amber" />
        <StatCard title="Rain Probability" value={weather.rainChance} unit="%" subtitle="Next 24 hours" icon={CloudRain} accent="sky" trend={weather.rainfall > 0 ? `Expected ${weather.rainfall} mm` : 'Low rainfall expected'} />
        <StatCard title="Humidity" value={weather.humidity} unit="%" subtitle={`Wind ${weather.wind} km/h`} icon={Droplets} accent="blue" />
        <StatCard
          title="Rain Model ROC-AUC"
          value={
            modelInfo?.models?.rainfall_classifier?.metrics?.test?.roc_auc
              ? (modelInfo.models.rainfall_classifier.metrics.test.roc_auc * 100).toFixed(1)
              : '—'
          }
          unit="%"
          subtitle={modelInfo?.model_name || 'Model metrics unavailable'}
          icon={Activity}
          accent="emerald"
        />
      </div>

      {/* Charts row */}
      <div className="grid gap-6 xl:grid-cols-2">
        <RainfallChart data={rainfallTrend} subtitle={`Actual vs predicted · ${selectedCity}`} />
        <TemperatureChart data={tempTrend} subtitle={`Monthly avg / max / min · ${selectedCity}`} />
      </div>

      {/* Forecast + quick actions */}
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm xl:col-span-2">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-800">7-Day Forecast Snapshot</h3>
              <p className="text-xs text-slate-500">
                Temperature &amp; rain chance for {selectedCity} (demo)
              </p>
            </div>
            <span className="rounded-md bg-sky-50 px-2 py-1 text-[10px] font-medium text-sky-700">This week</span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weekly} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e8f1f8" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="left" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: '10px', border: '1px solid #e0f2fe', fontSize: '12px' }} />
                <Bar yAxisId="left" dataKey="temp" name="Temp (°C)" fill="#0ea5e9" radius={[6, 6, 0, 0]} barSize={28} />
                <Bar yAxisId="right" dataKey="rain" name="Rain (%)" fill="#bae6fd" radius={[6, 6, 0, 0]} barSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-4 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-sky-500" />Temperature (°C)</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-sky-200" />Rain probability (%)</span>
          </div>
        </div>

        <div className="space-y-6">
          <QuickActions />
          <div className="rounded-2xl border border-sky-100 bg-gradient-to-br from-sky-600 to-sky-700 p-5 text-white shadow-sm">
            <div className="flex items-center justify-between gap-2 text-sky-100">
              <span className="flex items-center gap-2">
                <CloudSun size={18} />
                <span className="text-xs font-medium uppercase tracking-wide">Today's Highlight</span>
              </span>
              <Layers size={15} className="opacity-70" />
            </div>
            <p className="mt-3 text-2xl font-bold">{weather.condition}</p>
            <p className="mt-1 text-sm text-sky-100">
              Feels like {weather.feelsLike}°C in {selectedCity}. UV index {weather.uv ?? '—'} · Visibility{' '}
              {weather.visibility ?? '—'} km.
            </p>
            <div className="mt-4 flex items-center gap-4 text-xs text-sky-100">
              <span className="inline-flex items-center gap-1"><Wind size={14} /> {weather.wind} km/h</span>
              <span className="inline-flex items-center gap-1"><Droplets size={14} /> {weather.humidity}% humidity</span>
            </div>
          </div>
        </div>
      </div>

      <RecentPredictions rows={RECENT_PREDICTIONS} />
    </div>
  )
}
