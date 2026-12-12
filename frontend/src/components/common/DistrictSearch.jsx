import { useEffect, useMemo, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { formatDistrictLabel, searchDistricts } from '../../data/districts'

export default function DistrictSearch({ onSelect, className = '' }) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const containerRef = useRef(null)

  useEffect(() => {
    function handleClick(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  const results = useMemo(() => {
    if (!query.trim()) return []
    return searchDistricts(query).slice(0, 7)
  }, [query])

  function choose(name) {
    onSelect(name)
    setQuery('')
    setOpen(false)
  }

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <Search
        size={16}
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
      />
      <input
        type="text"
        value={query}
        placeholder="Search all 38 districts..."
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && results.length > 0) choose(results[0].name)
          if (e.key === 'Escape') setOpen(false)
        }}
        className="w-full rounded-lg border border-sky-100 bg-sky-50/50 py-2 pl-9 pr-3 text-sm text-slate-700 placeholder:text-slate-400 outline-none transition focus:border-sky-300 focus:bg-white focus:ring-2 focus:ring-sky-100"
      />
      {open && query.trim() && (
        <div className="absolute left-0 right-0 z-40 mt-2 overflow-hidden rounded-xl border border-sky-100 bg-white shadow-lg shadow-sky-900/5">
          <ul className="max-h-64 overflow-y-auto p-1">
            {results.length === 0 && (
              <li className="px-3 py-4 text-center text-xs text-slate-500">No district found</li>
            )}
            {results.map((d) => (
              <li key={d.name}>
                <button
                  type="button"
                  onClick={() => choose(d.name)}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-slate-600 transition hover:bg-sky-50 hover:text-sky-700"
                >
                  <span className="flex-1 truncate">{formatDistrictLabel(d.name)}</span>
                  <span className="rounded-full bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                    {d.region}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
