import { useMemo, useState } from 'react'
import { getDistrict, projectToMap, TN_OUTLINE } from '../../data/districts'

const MAP_WIDTH = 560
const MAP_HEIGHT = 720

function rainColor(probability) {
  if (probability >= 65) return '#0369a1'
  if (probability >= 45) return '#0ea5e9'
  if (probability >= 25) return '#38bdf8'
  return '#7dd3fc'
}

export default function TamilNaduMap({
  overview = [],
  selected,
  onSelect,
  region = 'All',
  className = '',
}) {
  const [hovered, setHovered] = useState(null)

  const boundary = useMemo(
    () =>
      TN_OUTLINE.map(([lng, lat]) => {
        const { x, y } = projectToMap(lat, lng, MAP_WIDTH, MAP_HEIGHT)
        return `${x.toFixed(1)},${y.toFixed(1)}`
      }).join(' '),
    [],
  )

  const markers = useMemo(
    () =>
      overview.map((item) => {
        const d = getDistrict(item.district)
        const { x, y } = projectToMap(d.lat, d.lng, MAP_WIDTH, MAP_HEIGHT)
        return { ...item, x, y, districtMeta: d }
      }),
    [overview],
  )

  const active = markers.find((m) => m.district === (hovered || selected))

  return (
    <div className={`relative ${className}`}>
      <svg
        viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
        className="h-full w-full"
        role="img"
        aria-label="Interactive map of Tamil Nadu districts"
      >
        <defs>
          <linearGradient id="tnLand" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#f0f9ff" />
            <stop offset="55%" stopColor="#e0f2fe" />
            <stop offset="100%" stopColor="#f8fdff" />
          </linearGradient>
          <filter id="markerShadow" x="-50%" y="-50%" width="200%" height="200%">
            <feDropShadow dx="0" dy="1.5" stdDeviation="1.6" floodColor="#0369a1" floodOpacity="0.35" />
          </filter>
        </defs>

        <rect x="0" y="0" width={MAP_WIDTH} height={MAP_HEIGHT} rx="24" fill="#eaf6ff" />
        <circle cx="470" cy="120" r="70" fill="#dbeefe" opacity="0.6" />
        <circle cx="90" cy="600" r="90" fill="#dbeefe" opacity="0.5" />

        <polygon
          points={boundary}
          fill="url(#tnLand)"
          stroke="#7dd3fc"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />

        {markers.map((m) => {
          const dimmed = region !== 'All' && m.districtMeta.region !== region
          const isSelected = m.district === selected
          const isHovered = m.district === hovered
          const r = isSelected ? 9 : isHovered ? 7.5 : 6
          return (
            <g
              key={m.district}
              onClick={() => onSelect(m.district)}
              onMouseEnter={() => setHovered(m.district)}
              onMouseLeave={() => setHovered((h) => (h === m.district ? null : h))}
              className="cursor-pointer"
              opacity={dimmed ? 0.28 : 1}
            >
              {isSelected && (
                <circle cx={m.x} cy={m.y} r={15} fill="#0ea5e9" opacity="0.18">
                  <animate attributeName="r" values="12;17;12" dur="2.4s" repeatCount="indefinite" />
                </circle>
              )}
              <circle
                cx={m.x}
                cy={m.y}
                r={r}
                fill={rainColor(m.rainChance)}
                stroke="#ffffff"
                strokeWidth="2"
                filter="url(#markerShadow)"
              />
              <circle cx={m.x} cy={m.y} r={1.6} fill="#ffffff" opacity="0.9" />
              <title>{`${m.district} · ${m.current.temp}°C · ${m.rainChance}% rain`}</title>
            </g>
          )
        })}

        {active && (
          <g pointerEvents="none">
            <rect
              x={Math.min(Math.max(active.x - (active.district.length * 3.6 + 14), 8), MAP_WIDTH - (active.district.length * 7.2 + 28))}
              y={Math.max(active.y - 44, 8)}
              width={active.district.length * 7.2 + 28}
              height="30"
              rx="8"
              fill="#0c4a6e"
              opacity="0.94"
            />
            <text
              x={Math.min(Math.max(active.x, active.district.length * 3.6 + 22), MAP_WIDTH - (active.district.length * 3.6 + 22))}
              y={Math.max(active.y - 24, 28)}
              textAnchor="middle"
              fontSize="11"
              fontWeight="600"
              fill="#ffffff"
            >
              {active.district} · {active.current.temp}°C · {active.rainChance}%
            </text>
          </g>
        )}
      </svg>

      <div className="absolute bottom-4 left-4 rounded-xl border border-sky-100 bg-white/90 px-3 py-2 shadow-sm backdrop-blur">
        <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Rain probability</p>
        <div className="flex items-center gap-1.5">
          {[
            ['#7dd3fc', '<25%'],
            ['#38bdf8', '25–45%'],
            ['#0ea5e9', '45–65%'],
            ['#0369a1', '65%+'],
          ].map(([color, label]) => (
            <span key={label} className="inline-flex items-center gap-1 text-[10px] text-slate-500">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />
              {label}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}
