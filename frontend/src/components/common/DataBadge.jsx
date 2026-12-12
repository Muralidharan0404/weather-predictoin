const SOURCE_META = {
  live: {
    label: 'Live API',
    dot: 'bg-emerald-500',
    className: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
  },
  'live-ai': {
    label: 'Live AI',
    dot: 'bg-emerald-500',
    className: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
  },
  model: {
    label: 'Model Output',
    dot: 'bg-sky-500',
    className: 'bg-sky-50 text-sky-700 ring-sky-100',
  },
  demo: {
    label: 'Demo Data',
    dot: 'bg-amber-500',
    className: 'bg-amber-50 text-amber-700 ring-amber-100',
  },
}

export default function DataBadge({ source = 'demo', label, className = '' }) {
  const meta = SOURCE_META[source] || SOURCE_META.demo
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ${meta.className} ${className}`}
      title={
        source === 'demo'
          ? 'Sample values generated locally — connect the backend/live API for real data.'
          : source === 'model'
            ? 'Produced by the TN Weather AI model trained on the historical dataset.'
            : source === 'live-ai'
              ? 'Live Open-Meteo weather inputs with saved Joblib model outputs.'
              : 'Observation from the live OpenWeather API.'
      }
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
      {label || meta.label}
    </span>
  )
}
