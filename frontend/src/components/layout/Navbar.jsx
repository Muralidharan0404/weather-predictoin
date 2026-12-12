import { Menu, Bell, User } from 'lucide-react'
import DistrictPicker from '../common/DistrictPicker'
import DistrictSearch from '../common/DistrictSearch'

export default function Navbar({ onMenuClick, selectedCity, onCityChange }) {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-sky-100 bg-white/80 px-4 backdrop-blur-md sm:px-6">
      <div className="flex items-center gap-3">
        <button
          onClick={onMenuClick}
          className="rounded-lg p-2 text-slate-600 hover:bg-sky-50 lg:hidden"
          aria-label="Open menu"
        >
          <Menu size={22} />
        </button>
        <div className="hidden sm:block">
          <p className="text-sm font-semibold text-slate-800">Tamil Nadu Weather Intelligence</p>
          <p className="text-[11px] text-slate-500">
            All 38 districts · AI forecasting &amp; rainfall prediction
          </p>
        </div>
        <p className="text-sm font-semibold text-slate-800 sm:hidden">TN Weather AI</p>
      </div>

      <div className="flex flex-1 items-center justify-end gap-2 sm:gap-3">
        <DistrictSearch onSelect={onCityChange} className="hidden max-w-xs flex-1 md:block" />

        <DistrictPicker value={selectedCity} onChange={onCityChange} className="w-40 sm:w-48" />

        <button
          className="relative rounded-lg border border-sky-100 bg-white p-2 text-slate-500 hover:bg-sky-50 hover:text-sky-700"
          aria-label="Notifications"
        >
          <Bell size={18} />
          <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-sky-500 ring-2 ring-white" />
        </button>

        <div className="hidden items-center gap-2 rounded-lg border border-sky-100 bg-white py-1.5 pl-1.5 pr-3 sm:flex">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-sky-100 text-sky-700">
            <User size={15} />
          </div>
          <div className="leading-tight">
            <p className="text-xs font-semibold text-slate-700">Admin</p>
            <p className="text-[10px] text-slate-400">Researcher</p>
          </div>
        </div>
      </div>
    </header>
  )
}
