import { useMemo, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import {
  CloudRain, Droplets, Thermometer, Wind, MapPin, Gauge, Eye, Sun, Layers,
} from 'lucide-react'
import PageHeader from '../components/dashboard/PageHeader'
import StatCard from '../components/dashboard/StatCard'
import DataBadge from '../components/common/DataBadge'
import DistrictPicker from '../components/common/DistrictPicker'
import { REGIONS, formatDistrictLabel } from '../data/districts'
import { useCurrentWeather, useDistrictOverview } from '../hooks/useWeatherData'

function DistrictCard({ item, active, onClick }) {
  const { current } = item
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group rounded-2xl border p-4 text-left shadow-sm transition hover:shadow-md ${
        active
          ? 'border-sky-300 bg-sky-50/70 ring-2 ring-sky-100'
          : 'border-sky-100 bg-white hover:border-sky-200'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-slate-800">
            {formatDistrictLabel(item.district)}
          </p>
          <p className="text-[10px] font-medium uppercase tracking-wide text-sky-600">
            {item.region}
          </p>
        </div>
        <span className="flex items-baseline gap-0.5 text-slate-800">
          <span className="text-lg font-bold">{current.temp}</span>
          <span className="text-[10px] text-slate-400">°C</span>
        </span>
      </div>
      <p className="mt-1.5 truncate text-[11px] text-slate-500">{current.condition}</p>
      <div className="mt-3 grid grid-cols-2 gap-1.5 text-[11px] text-slate-600">
        <span className="inline-flex items-center gap-1"><Droplets size={12} className="text-sky-500" />{current.humidity}%</span>
        <span className="inline-flex items-center gap-1"><Wind size={12} className="text-sky-500" />{current.wind} km/h</span>
        <span className="inline-flex items-center gap-1"><CloudRain size={12} className="text-sky-500" />{current.rainfall} mm</span>
        <span className="inline-flex items-center gap-1"><MapPin size={12} className="text-sky-500" />{item.rainChance}% rain</span>
      </div>
    </button>
  )
}

export default function CurrentWeather() {
  const { selectedCity, onCityChange } = useOutletContext()
  const { data: overview } = useDistrictOverview()
  const { data: weather, source: currentSource } = useCurrentWeather(selectedCity)
  const [region, setRegion] = useState('All')

  const filtered = useMemo(() => {
    const list = region === 'All' ? overview : overview.filter((d) => d.region === region)
    return [...list].sort((a, b) => a.district.localeCompare(b.district))
  }, [overview, region])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Current Weather"
        description="Live temperature, humidity, wind and rainfall across all 38 districts of Tamil Nadu."
        badge={<DataBadge source={currentSource} />}
      >
        <DistrictPicker value={selectedCity} onChange={onCityChange} className="w-48" />
      </PageHeader>

      {/* Selected district hero */}
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="rounded-2xl border border-sky-100 bg-gradient-to-br from-sky-600 to-sky-700 p-6 text-white shadow-sm xl:col-span-2">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-sky-100">
                <MapPin size={14} /> {formatDistrictLabel(selectedCity)} · {weather.region} region
              </p>
              <p className="mt-3 text-5xl font-bold leading-none">{weather.temp}<span className="text-2xl font-medium text-sky-200">°C</span></p>
              <p className="mt-2 text-lg font-semibold">{weather.condition}</p>
              <p className="mt-1 text-sm text-sky-100">
                Feels like {weather.feelsLike}°C · Visibility {weather.visibility} km · Pressure {weather.pressure} hPa
              </p>
            </div>
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-white/15">
              <Thermometer size={30} />
            </div>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { icon: Droplets, label: 'Humidity', value: `${weather.humidity}%` },
              { icon: Wind, label: 'Wind', value: `${weather.wind} km/h` },
              { icon: CloudRain, label: 'Rainfall', value: `${weather.rainfall} mm` },
              { icon: Sun, label: 'UV index', value: weather.uv ?? '—' },
            ].map(({ icon: Icon, label, value }) => (
              <div key={label} className="rounded-xl bg-white/10 px-3 py-2">
                <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wide text-sky-100">
                  <Icon size={12} /> {label}
                </span>
                <p className="mt-0.5 text-sm font-semibold">{value}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="grid gap-4">
          <StatCard title="Rain Probability" value={weather.rainChance} unit="%" subtitle="Next 24 hours" icon={CloudRain} accent="sky" />
          <StatCard title="Humidity" value={weather.humidity} unit="%" subtitle={`${weather.condition}`} icon={Droplets} accent="blue" />
          <StatCard title="Wind Speed" value={weather.wind} unit="km/h" subtitle="Surface wind" icon={Wind} accent="emerald" />
        </div>
      </div>

      {/* All districts */}
      <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800">
              <Layers size={16} className="text-sky-600" /> All 38 Districts
            </h3>
            <p className="text-xs text-slate-500">Tap any district to focus the dashboard and forecasts.</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {['All', ...REGIONS].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRegion(r)}
                className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${
                  region === r
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'bg-sky-50 text-sky-700 hover:bg-sky-100'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((item) => (
            <DistrictCard
              key={item.district}
              item={item}
              active={item.district === selectedCity}
              onClick={() => onCityChange(item.district)}
            />
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-sky-50 pt-3 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1"><Gauge size={12} className="text-sky-500" />{filtered.length} districts shown</span>
          <span className="inline-flex items-center gap-1"><Eye size={12} className="text-sky-500" />Values refresh with the selected data source</span>
        </div>
      </div>
    </div>
  )
}
