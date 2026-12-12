import { Link } from 'react-router-dom'
import { CloudRain, Thermometer, CalendarDays, Map, ArrowRight, Sparkles } from 'lucide-react'

const actions = [
  { to: '/live-predictions', label: 'Live AI Predictions', desc: 'All 38 districts', icon: Sparkles, color: 'from-emerald-500 to-sky-600' },
  { to: '/rainfall-prediction', label: 'Rainfall Prediction', desc: 'Run rainfall forecast', icon: CloudRain, color: 'from-sky-500 to-sky-600' },
  { to: '/temperature-prediction', label: 'Temperature Prediction', desc: 'Check heat outlook', icon: Thermometer, color: 'from-amber-400 to-orange-500' },
  { to: '/forecast', label: '7-Day Forecast', desc: 'Week-ahead view', icon: CalendarDays, color: 'from-blue-500 to-sky-500' },
  { to: '/map', label: 'TN District Map', desc: 'Explore all 38 districts', icon: Map, color: 'from-teal-500 to-sky-600' },
]

export default function QuickActions() {
  return (
    <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
      <div className="mb-4">
        <h3 className="text-sm font-semibold text-slate-800">Quick Actions</h3>
        <p className="text-xs text-slate-500">Jump to key forecasting tools</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {actions.map((a) => {
          const Icon = a.icon
          return (
            <Link
              key={a.to}
              to={a.to}
              className="group flex items-center gap-3 rounded-xl border border-sky-100 bg-sky-50/40 p-3 transition hover:border-sky-200 hover:bg-sky-50"
            >
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br ${a.color} text-white shadow-sm`}>
                <Icon size={18} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-800">{a.label}</p>
                <p className="text-[11px] text-slate-500">{a.desc}</p>
              </div>
              <ArrowRight size={16} className="text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-sky-500" />
            </Link>
          )
        })}
      </div>
    </div>
  )
}
