import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, MapPin, Search } from 'lucide-react'
import { DISTRICTS, formatDistrictLabel, getDistrict, searchDistricts } from '../../data/districts'

export default function DistrictPicker({
  value,
  onChange,
  className = '',
  buttonClassName = '',
  placeholder = 'Search district...',
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const containerRef = useRef(null)

  useEffect(() => {
    function handleClick(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false)
      }
    }
    function handleKey(event) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleClick)
      document.removeEventListener('keydown', handleKey)
    }
  }, [])

  const results = useMemo(() => searchDistricts(query), [query])
  const selected = getDistrict(value)

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => {
          if (!open) setQuery('')
          setOpen(!open)
        }}
        className={`flex w-full items-center gap-2 rounded-lg border border-sky-100 bg-white px-2.5 py-2 text-sm font-medium text-slate-700 outline-none transition hover:border-sky-200 focus:border-sky-300 focus:ring-2 focus:ring-sky-100 ${buttonClassName}`}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <MapPin size={15} className="shrink-0 text-sky-600" />
        <span className="min-w-0 flex-1 truncate text-left">
          {formatDistrictLabel(selected.name)}
        </span>
        <ChevronDown
          size={14}
          className={`shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="absolute right-0 z-40 mt-2 w-72 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-sky-100 bg-white shadow-lg shadow-sky-900/5">
          <div className="border-b border-sky-50 p-2">
            <div className="relative">
              <Search
                size={15}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={placeholder}
                className="w-full rounded-lg border border-sky-100 bg-sky-50/60 py-1.5 pl-8 pr-2 text-sm text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-sky-300 focus:bg-white focus:ring-2 focus:ring-sky-100"
              />
            </div>
          </div>

          <ul role="listbox" className="max-h-72 overflow-y-auto p-1">
            {results.length === 0 && (
              <li className="px-3 py-6 text-center text-xs text-slate-500">No districts found</li>
            )}
            {results.map((d) => (
              <li key={d.name}>
                <button
                  type="button"
                  role="option"
                  aria-selected={d.name === value}
                  onClick={() => {
                    onChange(d.name)
                    setQuery('')
                    setOpen(false)
                  }}
                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition ${
                    d.name === value
                      ? 'bg-sky-100 text-sky-800'
                      : 'text-slate-600 hover:bg-sky-50 hover:text-sky-700'
                  }`}
                >
                  <span className="min-w-0 flex-1 truncate">{formatDistrictLabel(d.name)}</span>
                  <span className="rounded-full bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                    {d.region}
                  </span>
                  {d.name === value && <Check size={14} className="shrink-0 text-sky-600" />}
                </button>
              </li>
            ))}
          </ul>

          <div className="border-t border-sky-50 px-3 py-2 text-[10px] text-slate-400">
            {results.length} of {DISTRICTS.length} districts · Tamil Nadu
          </div>
        </div>
      )}
    </div>
  )
}
