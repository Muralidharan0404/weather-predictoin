export default function StatCard({ title, value, unit, subtitle, icon: Icon, accent = 'sky', trend }) {
  const accents = {
    sky: 'bg-sky-50 text-sky-600 ring-sky-100',
    blue: 'bg-blue-50 text-blue-600 ring-blue-100',
    amber: 'bg-amber-50 text-amber-600 ring-amber-100',
    emerald: 'bg-emerald-50 text-emerald-600 ring-emerald-100',
    rose: 'bg-rose-50 text-rose-500 ring-rose-100',
  }
  const accentClass = accents[accent] || accents.sky

  return (
    <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm transition hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{title}</p>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold text-slate-800">{value}</span>
            {unit && <span className="text-sm font-medium text-slate-400">{unit}</span>}
          </div>
          {subtitle && <p className="mt-1.5 text-xs text-slate-500">{subtitle}</p>}
          {trend && <p className="mt-1.5 text-xs font-medium text-emerald-600">{trend}</p>}
        </div>
        {Icon && (
          <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1 ${accentClass}`}>
            <Icon size={22} />
          </div>
        )}
      </div>
    </div>
  )
}
