// Synthetic-but-reproducible historical weather dataset for all 38 districts.
// The CSV is generated once on first run and then reused, so the ML model has a
// stable training set. Replace this file with real IMD/TN Agricultural
// Department observations for production use – the pipeline expects the same
// columns.

const fs = require('fs')
const path = require('path')
const { DISTRICTS } = require('../data/districts')

const DATA_DIR = path.join(__dirname, '..', 'data')
const DATASET_PATH = path.join(DATA_DIR, 'tn_weather_history.csv')

const START_YEAR = 2015
const END_YEAR = 2025

const COLUMNS = [
  'district',
  'region',
  'year',
  'month',
  'rainfall_mm',
  'rain_days',
  'temp_avg_c',
  'temp_max_c',
  'temp_min_c',
  'humidity_pct',
  'wind_kmph',
]

const MONTH_TEMP_ANOMALY = [-3.2, -1.8, 0.4, 2.2, 3.0, 2.4, 1.6, 1.4, 1.2, 0.2, -1.8, -3.0]
const RAIN_FACTOR = [0.45, 0.35, 0.4, 0.75, 1.0, 1.15, 1.3, 1.4, 1.5, 2.3, 2.6, 1.5]

const REGION_PROFILE = {
  North: { meanTemp: 29.5, humidity: 72, wind: 13, rainBase: 62 },
  West: { meanTemp: 27.0, humidity: 68, wind: 10, rainBase: 66 },
  Central: { meanTemp: 29.8, humidity: 63, wind: 11, rainBase: 56 },
  Delta: { meanTemp: 29.0, humidity: 77, wind: 14, rainBase: 74 },
  South: { meanTemp: 29.2, humidity: 60, wind: 15, rainBase: 50 },
}

const DISTRICT_TWEAK = {
  Nilgiris: { temp: -7.5, humidity: 12, rain: 18 },
  Kanyakumari: { temp: -1.8, humidity: 8, rain: 10 },
  Chennai: { temp: 0.8, humidity: 4, rain: 4 },
  Thoothukudi: { temp: 1.2, humidity: -4, rain: -6 },
  Ramanathapuram: { temp: 1.0, humidity: -5, rain: -8 },
  Coimbatore: { temp: -0.6, humidity: 3, rain: 4 },
}

const clamp = (v, min, max) => Math.min(max, Math.max(min, v))
const round = (v, d = 1) => {
  const f = 10 ** d
  return Math.round(v * f) / f
}

const daysInMonth = (year, month) => new Date(year, month, 0).getDate()

function hashString(value) {
  let h = 2166136261
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function seededRandom(seed) {
  let a = seed >>> 0
  return function next() {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function generateRows() {
  const rows = []
  for (const district of DISTRICTS) {
    const profile = REGION_PROFILE[district.region] || REGION_PROFILE.Central
    const tweak = DISTRICT_TWEAK[district.name] || {}
    const meanTemp = profile.meanTemp + (tweak.temp || 0)
    const humidityBase = profile.humidity + (tweak.humidity || 0)
    const rainBase = profile.rainBase + (tweak.rain || 0)
    const rand = seededRandom(hashString(`${district.name}|dataset`))
    const warming = 0.035 * (END_YEAR - START_YEAR)

    for (let year = START_YEAR; year <= END_YEAR; year += 1) {
      const yearTrend = ((year - START_YEAR) / Math.max(1, END_YEAR - START_YEAR)) * warming
      for (let month = 0; month < 12; month += 1) {
        const anomaly = MONTH_TEMP_ANOMALY[month]
        const tempAvg = round(meanTemp + anomaly + yearTrend + (rand() - 0.5) * 1.6)
        const tempMax = round(tempAvg + 4.5 + rand() * 2.2)
        const tempMin = round(tempAvg - 5.2 - rand() * 2.2)
        const rainfall = round(
          Math.max(0, rainBase * RAIN_FACTOR[month] * (0.65 + rand() * 0.7) - rand() * 4),
        )
        const monthDays = daysInMonth(year, month + 1)
        const rainDays = clamp(
          Math.round(RAIN_FACTOR[month] * (5 + rand() * 11) + (rainBase - 60) * 0.12),
          0,
          monthDays,
        )
        const humidity = clamp(
          Math.round(humidityBase + (rainfall > 60 ? 6 : -2) + (rand() - 0.5) * 12),
          30,
          97,
        )
        const wind = Math.max(3, Math.round(profile.wind + (rand() - 0.5) * 10))

        rows.push({
          district: district.name,
          region: district.region,
          year,
          month: month + 1,
          rainfall_mm: rainfall,
          rain_days: rainDays,
          temp_avg_c: tempAvg,
          temp_max_c: tempMax,
          temp_min_c: tempMin,
          humidity_pct: humidity,
          wind_kmph: wind,
        })
      }
    }
  }
  return rows
}

function writeDataset(rows) {
  const header = COLUMNS.join(',')
  const lines = rows.map((r) => COLUMNS.map((c) => r[c]).join(','))
  fs.writeFileSync(DATASET_PATH, `${header}\n${lines.join('\n')}\n`, 'utf8')
}

function parseDataset(text) {
  const [headerLine, ...lines] = text.trim().split(/\r?\n/)
  const header = headerLine.split(',')
  return lines.map((line) => {
    const cells = line.split(',')
    const row = {}
    header.forEach((key, i) => {
      const raw = cells[i]
      row[key] = key === 'district' || key === 'region' ? raw : Number(raw)
    })
    return row
  })
}

function loadDataset() {
  if (fs.existsSync(DATASET_PATH)) {
    const cached = parseDataset(fs.readFileSync(DATASET_PATH, 'utf8'))
    if (cached.length > 0) return cached
  }
  const rows = generateRows()
  writeDataset(rows)
  return rows
}

module.exports = { DATASET_PATH, COLUMNS, loadDataset, generateRows }
