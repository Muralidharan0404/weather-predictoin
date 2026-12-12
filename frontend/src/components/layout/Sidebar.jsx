import { NavLink } from 'react-router-dom'
import {
  LayoutDashboard, CloudSun, Map, CloudRain, Thermometer, CalendarDays,
  History, GitCompareArrows, LineChart, BarChart3, TrendingUp, Leaf,
  Gauge, Sparkles, GitBranch, Database, Info, Settings, X, Cloud,
} from 'lucide-react'

const groups = [
  {
    label: 'Overview',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/current-weather', label: 'Current Weather', icon: CloudSun },
      { to: '/map', label: 'TN District Map', icon: Map },
    ],
  },
  {
    label: 'Predictions',
    items: [
      { to: '/live-predictions', label: 'Live AI Predictions', icon: Sparkles },
      { to: '/rainfall-prediction', label: 'Rainfall Prediction', icon: CloudRain },
      { to: '/temperature-prediction', label: 'Temperature Prediction', icon: Thermometer },
      { to: '/forecast', label: '7-Day Forecast', icon: CalendarDays },
      { to: '/prediction-history', label: 'Prediction History', icon: History },
      { to: '/compare', label: 'District Comparison', icon: GitCompareArrows },
    ],
  },
  {
    label: 'Analytics',
    items: [
      { to: '/historical-analysis', label: 'Historical Analysis', icon: LineChart },
      { to: '/rainfall-analytics', label: 'Rainfall Analytics', icon: BarChart3 },
      { to: '/temperature-trends', label: 'Temperature Trends', icon: TrendingUp },
      { to: '/seasonal-analysis', label: 'Seasonal Analysis', icon: Leaf },
    ],
  },
  {
    label: 'Model & System',
    items: [
      { to: '/model-performance', label: 'Model Performance', icon: Gauge },
      { to: '/feature-importance', label: 'Feature Importance', icon: Sparkles },
      { to: '/model-comparison', label: 'Model Comparison', icon: GitBranch },
      { to: '/data-sources', label: 'Data Sources', icon: Database },
      { to: '/about', label: 'About Project', icon: Info },
      { to: '/settings', label: 'Settings', icon: Settings },
    ],
  },
]

export default function Sidebar({ open, onClose }) {
  return (
    <>
      {/* mobile overlay */}
      <div
        className={`fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-[2px] transition-opacity lg:hidden ${open ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
        onClick={onClose}
      />
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-sky-100 bg-white/95 backdrop-blur transition-transform duration-300 lg:static lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className="flex h-16 items-center justify-between border-b border-sky-100 px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-sky-700 text-white shadow-sm">
              <Cloud size={20} />
            </div>
            <div className="leading-tight">
              <p className="text-[15px] font-bold tracking-tight text-sky-900">TN Weather AI</p>
              <p className="text-[10px] font-medium uppercase tracking-wider text-sky-500">Forecast & Rainfall</p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-500 hover:bg-sky-50 lg:hidden" aria-label="Close menu">
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4">
          {groups.map((group) => (
            <div key={group.label} className="mb-5">
              <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                {group.label}
              </p>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon
                  return (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        end={item.to === '/'}
                        onClick={onClose}
                        className={({ isActive }) =>
                          `group flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors ${
                            isActive
                              ? 'bg-sky-100 text-sky-800 shadow-sm'
                              : 'text-slate-600 hover:bg-sky-50 hover:text-sky-700'
                          }`
                        }
                      >
                        {({ isActive }) => (
                          <>
                            <Icon size={18} className={isActive ? 'text-sky-600' : 'text-slate-400 group-hover:text-sky-500'} />
                            <span>{item.label}</span>
                          </>
                        )}
                      </NavLink>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="border-t border-sky-100 px-4 py-4">
          <div className="rounded-xl bg-gradient-to-br from-sky-50 to-white border border-sky-100 p-3">
            <p className="text-[11px] font-semibold text-sky-800">All 38 Districts</p>
            <p className="mt-0.5 text-[10px] leading-relaxed text-slate-500">Live values appear when the backend API is connected; otherwise clearly-labelled demo data is shown.</p>
          </div>
        </div>
      </aside>
    </>
  )
}
