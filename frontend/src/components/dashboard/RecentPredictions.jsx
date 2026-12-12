import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'

export default function RecentPredictions({ rows }) {
  return (
    <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-800">Recent Predictions</h3>
          <p className="text-xs text-slate-500">Latest model outputs (demo data)</p>
        </div>
        <Link to="/prediction-history" className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:text-sky-700">
          View all <ArrowUpRight size={14} />
        </Link>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead>
            <tr className="border-b border-sky-100 text-[11px] uppercase tracking-wide text-slate-500">
              <th className="pb-3 pr-3 font-semibold">City</th>
              <th className="pb-3 pr-3 font-semibold">Date</th>
              <th className="pb-3 pr-3 font-semibold">Type</th>
              <th className="pb-3 pr-3 font-semibold">Value</th>
              <th className="pb-3 pr-3 font-semibold">Confidence</th>
              <th className="pb-3 font-semibold">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-sky-50">
            {rows.map((r) => (
              <tr key={r.id} className="text-slate-700">
                <td className="py-3 pr-3 font-medium text-slate-800">{r.city}</td>
                <td className="py-3 pr-3 text-slate-500">{r.date}</td>
                <td className="py-3 pr-3">
                  <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${r.type === 'Rainfall' ? 'bg-sky-50 text-sky-700' : 'bg-amber-50 text-amber-700'}`}>
                    {r.type}
                  </span>
                </td>
                <td className="py-3 pr-3 font-semibold">{r.value}</td>
                <td className="py-3 pr-3 text-slate-600">{r.confidence}</td>
                <td className="py-3">
                  <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${r.status === 'Verified' ? 'text-emerald-600' : 'text-sky-600'}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${r.status === 'Verified' ? 'bg-emerald-500' : 'bg-sky-500'}`} />
                    {r.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
