import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'

export default function TemperatureChart({ data, subtitle }) {
  return (
    <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-800">Temperature Overview (°C)</h3>
          <p className="text-xs text-slate-500">{subtitle || 'Monthly avg / max / min (demo data)'}</p>
        </div>
        <span className="rounded-md bg-amber-50 px-2 py-1 text-[10px] font-medium text-amber-700">Tamil Nadu</span>
      </div>
      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e8f1f8" vertical={false} />
            <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} domain={[15, 45]} />
            <Tooltip
              contentStyle={{ borderRadius: '10px', border: '1px solid #e0f2fe', fontSize: '12px', boxShadow: '0 4px 12px rgba(0,0,0,0.06)' }}
            />
            <Legend wrapperStyle={{ fontSize: '12px' }} />
            <Line type="monotone" dataKey="max" name="Max" stroke="#f59e0b" strokeWidth={2} dot={false} />
            <Line type="monotone" dataKey="avg" name="Avg" stroke="#0284c7" strokeWidth={2.5} dot={{ r: 2 }} activeDot={{ r: 4 }} />
            <Line type="monotone" dataKey="min" name="Min" stroke="#38bdf8" strokeWidth={2} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
