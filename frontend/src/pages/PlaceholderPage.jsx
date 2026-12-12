import { Construction } from 'lucide-react'
import PageHeader from '../components/dashboard/PageHeader'

export default function PlaceholderPage({ title, description, icon: Icon = Construction }) {
  return (
    <div className="space-y-6">
      <PageHeader title={title} description={description} badge="Coming in next phase" />
      <div className="flex min-h-[320px] flex-col items-center justify-center rounded-2xl border border-dashed border-sky-200 bg-white/70 p-10 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-50 text-sky-500 ring-1 ring-sky-100">
          <Icon size={28} />
        </div>
        <h2 className="text-lg font-semibold text-slate-800">{title}</h2>
        <p className="mt-2 max-w-md text-sm text-slate-500">
          This module is planned and wired into navigation. The full UI for this page will be built in a later phase.
        </p>
        <p className="mt-4 inline-flex rounded-full bg-sky-50 px-3 py-1 text-[11px] font-medium text-sky-700">
          Demo placeholder — no live data connected
        </p>
      </div>
    </div>
  )
}
