import { useMemo, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import {
  MapPin, Droplets, Wind, Thermometer, CloudRain, ArrowRight, Layers,
} from 'lucide-react'
import PageHeader from '../components/dashboard/PageHeader'
import DataBadge from '../components/common/DataBadge'
import DistrictPicker from '../components/common/DistrictPicker'
import TamilNaduMap from '../components/map/TamilNaduMap'
import { REGIONS, formatDistrictLabel } from '../data/districts'
import { useDistrictOverview } from '../hooks/useWeatherData'

export default function WeatherMap() {
  const { selectedCity, onCityChange } = useOutletContext()
  const { data: overview, source } = useDistrictOverview()
  const [region, setRegion] = useState('All')

  const selected = overview.find((d) => d.district === selectedCity) || overview[0]

  const wettest = useMemo(
    () => [...overview].sort((a, b) => b.rainChance - a.rainChance).slice(0, 5),
    [overview],
  )
  const hottest = useMemo(
    () => [...overview].sort((a, b) => b.current.temp - a.current.temp).slice(0, 5),
    [overview],
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tamil Nadu Weather Map"
        description="Interactive district map — click a marker to explore live conditions and forecasts."
        badge={<DataBadge source={source} />}
      >
        <DistrictPicker value={selectedCity} onChange={onCityChange} className="w-48" />
      </PageHeader>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="rounded-2xl border border-sky-100 bg-white p-3 shadow-sm xl:col-span-2">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-2 pt-1">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <Layers size={14} className="text-sky-600" /> 38 district markers
            </span>
            <div className="flex flex-wrap gap-1.5">
              {['All', ...REGIONS].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRegion(r)}
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium transition ${
                    region === r ? 'bg-sky-600 text-white' : 'bg-sky-50 text-sky-700 hover:bg-sky-100'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
          <TamilNaduMap
            overview={overview}
            selected={selectedCity}
            onSelect={onCityChange}
            region={region}
            className="h-[560px] w-full"
          />
        </div>

        <div className="space-y-6">
          <div className="rounded-2xl border border-sky-100 bg-gradient-to-br from-sky-600 to-sky-700 p-5 text-white shadow-sm">
            <p className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-sky-100">
              <MapPin size={14} /> {formatDistrictLabel(selected.district)} · {selected.region}
            </p>
            <p className="mt-3 text-4xl font-bold leading-none">
              {selected.current.temp}<span className="text-xl font-medium text-sky-200">°C</span>
            </p>
            <p className="mt-1 text-sm font-medium text-sky-50">{selected.current.condition}</p>
            <div className="mt-4 grid grid-cols-2 gap-2 text-xs text-sky-50">
              <span className="inline-flex items-center gap-1.5"><Droplets size={13} /> {selected.current.humidity}% humidity</span>
              <span className="inline-flex items-center gap-1.5"><Wind size={13} /> {selected.current.wind} km/h</span>
              <span className="inline-flex items-center gap-1.5"><CloudRain size={13} /> {selected.current.rainfall} mm rain</span>
              <span className="inline-flex items-center gap-1.5"><Thermometer size={13} /> {selected.nextDayTemp}°C next day</span>
            </div>
          </div>

          <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
            <h3 className="mb-3 text-sm font-semibold text-slate-800">Highest Rain Chance</h3>
            <ul className="space-y-2">
              {wettest.map((d, i) => (
                <li key={d.district}>
                  <button
                    type="button"
                    onClick={() => onCityChange(d.district)}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition hover:bg-sky-50"
                  >
                    <span className="flex h-6 w-6 items-center justify-center rounded-md bg-sky-50 text-[10px] font-bold text-sky-700">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-700">{formatDistrictLabel(d.district)}</span>
                    <span className="text-xs font-semibold text-sky-700">{d.rainChance}%</span>
                    <ArrowRight size={12} className="text-slate-300" />
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
            <h3 className="mb-3 text-sm font-semibold text-slate-800">Hottest Districts</h3>
            <ul className="space-y-2">
              {hottest.map((d, i) => (
                <li key={d.district}>
                  <button
                    type="button"
                    onClick={() => onCityChange(d.district)}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition hover:bg-amber-50"
                  >
                    <span className="flex h-6 w-6 items-center justify-center rounded-md bg-amber-50 text-[10px] font-bold text-amber-700">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-700">{formatDistrictLabel(d.district)}</span>
                    <span className="text-xs font-semibold text-amber-700">{d.current.temp}°C</span>
                    <ArrowRight size={12} className="text-slate-300" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  )
}
