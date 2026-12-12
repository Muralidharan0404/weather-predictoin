// Deterministic demo weather engine.
//
// Generates plausible, stable sample values for every district of Tamil Nadu.
// These values are used as the UI fallback whenever the backend / live weather
// API is unavailable, and are always labelled as demo data in the UI.

import { DISTRICTS, getDistrict } from './districts'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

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

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const round = (value, digits = 0) => {
  const f = 10 ** digits
  return Math.round(value * f) / f
}

function hashString(value) {
  let h = 2166136261
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

// Mulberry32 seeded PRNG – returns a 0..1 generator.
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

function profileFor(name) {
  const district = getDistrict(name)
  const base = REGION_PROFILE[district.region] || REGION_PROFILE.Central
  const tweak = DISTRICT_TWEAK[name] || {}
  return {
    ...base,
    meanTemp: base.meanTemp + (tweak.temp || 0),
    humidity: base.humidity + (tweak.humidity || 0),
    rainBase: base.rainBase + (tweak.rain || 0),
    region: district.region,
  }
}

function todaySeed(name, salt = '') {
  const now = new Date()
  return hashString(`${name}|${now.getFullYear()}-${now.getMonth()}-${now.getDate()}|${salt}`)
}

function toIsoDate(date) {
  return date.toISOString().slice(0, 10)
}

export function rainProbability(name, monthIndex = new Date().getMonth(), seed = todaySeed(name, 'rain')) {
  const profile = profileFor(name)
  const rand = seededRandom(seed)
  const seasonal = (profile.rainBase / 100) * RAIN_FACTOR[monthIndex] * 46
  return clamp(Math.round(seasonal + rand() * 18), 4, 94)
}

export function getCurrentWeather(name) {
  const profile = profileFor(name)
  const month = new Date().getMonth()
  const rand = seededRandom(todaySeed(name, 'current'))
  const rainChance = rainProbability(name, month)
  const temp = round(profile.meanTemp + MONTH_TEMP_ANOMALY[month] + (rand() - 0.5) * 3)
  const humidity = clamp(
    Math.round(profile.humidity + (rainChance - 40) * 0.22 + (rand() - 0.5) * 10),
    28,
    97,
  )
  const wind = Math.max(3, Math.round(profile.wind + (rand() - 0.5) * 9))

  let condition = 'Mostly Sunny'
  if (rainChance >= 68) condition = 'Rain Showers'
  else if (rainChance >= 48) condition = 'Partly Cloudy'
  else if (rainChance >= 30) condition = 'Cloudy'
  else if (temp >= 34) condition = 'Sunny & Hot'

  const rainfall = rainChance >= 55 ? round((rainChance / 13) * (0.5 + rand()), 1) : 0

  return {
    district: name,
    region: profile.region,
    temp,
    feelsLike: round(temp + (humidity > 72 ? 3.2 : 1.4), 1),
    condition,
    humidity,
    wind,
    rainChance,
    rainfall,
    uv: clamp(Math.round(10 - rainChance / 16 + rand()), 1, 11),
    visibility: rainChance >= 60 ? round(6 + rand() * 2, 1) : round(8.5 + rand() * 1.5, 1),
    pressure: Math.round(1006 + rand() * 8),
  }
}

export function getAllCurrentWeather() {
  return Object.fromEntries(DISTRICTS.map((d) => [d.name, getCurrentWeather(d.name)]))
}

export function getWeeklyForecast(name) {
  const current = getCurrentWeather(name)
  const rand = seededRandom(todaySeed(name, 'weekly'))
  const today = new Date()
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(today)
    date.setDate(today.getDate() + i)
    const swing = (rand() - 0.5) * 4
    const rain = clamp(Math.round(current.rainChance + (rand() - 0.5) * 34), 4, 95)
    return {
      day: DAYS[date.getDay()],
      date: date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
      isoDate: toIsoDate(date),
      temp: round(current.temp + swing),
      rain,
      humidity: clamp(Math.round(current.humidity + (rain - current.rainChance) * 0.2), 30, 96),
      rainfall: rain >= 55 ? round((rain / 14) * (0.5 + rand()), 1) : 0,
    }
  })
}

export function getMonthlyRainfall(name) {
  const profile = profileFor(name)
  const rand = seededRandom(hashString(`${name}|rainfall-history`))
  return MONTHS.map((month, i) => {
    const actual = round(profile.rainBase * RAIN_FACTOR[i] * (0.72 + rand() * 0.58), 1)
    const predicted = round(actual * (0.88 + rand() * 0.22), 1)
    const max = round(actual * (1.35 + rand() * 0.55), 1)
    const probability = clamp(
      Math.round((actual / (profile.rainBase * 2.6)) * 100 + rand() * 12),
      4,
      95,
    )
    return { month, actual, predicted, max, probability }
  })
}

export function getMonthlyTemperature(name) {
  const profile = profileFor(name)
  const rand = seededRandom(hashString(`${name}|temp-history`))
  return MONTHS.map((month, i) => {
    const avg = round(profile.meanTemp + MONTH_TEMP_ANOMALY[i] + (rand() - 0.5) * 1.2, 1)
    return {
      month,
      avg,
      max: round(avg + 4.5 + rand() * 2.2, 1),
      min: round(avg - 5.5 - rand() * 2.2, 1),
    }
  })
}

export function getRainPrediction(name) {
  const current = getCurrentWeather(name)
  const rand = seededRandom(todaySeed(name, 'rain-prediction'))
  const today = new Date()
  const outlook = Array.from({ length: 5 }, (_, i) => {
    const date = new Date(today)
    date.setDate(today.getDate() + i + 1)
    const probability = clamp(Math.round(current.rainChance + (rand() - 0.5) * 30), 4, 95)
    return {
      date: date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
      day: DAYS[date.getDay()],
      probability,
      expectedMm: probability >= 45 ? round((probability / 15) * (0.6 + rand()), 1) : 0,
    }
  })
  return {
    district: name,
    nextDayProbability: outlook[0].probability,
    expectedMm: outlook[0].expectedMm,
    confidence: 86 + Math.round(rand() * 8),
    model: 'TN-RAINNET v2.1',
    outlook,
    monthly: getMonthlyRainfall(name),
  }
}

export function getTemperaturePrediction(name) {
  const current = getCurrentWeather(name)
  const rand = seededRandom(todaySeed(name, 'temp-prediction'))
  const today = new Date()
  const days = Array.from({ length: 5 }, (_, i) => {
    const date = new Date(today)
    date.setDate(today.getDate() + i + 1)
    const avg = round(current.temp + (rand() - 0.5) * 3, 1)
    return {
      date: date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
      day: DAYS[date.getDay()],
      avg,
      max: round(avg + 4 + rand() * 1.5, 1),
      min: round(avg - 5 - rand() * 1.5, 1),
    }
  })
  return {
    district: name,
    nextDay: days[0].max,
    nextDayMin: days[0].min,
    current: current.temp,
    confidence: 88 + Math.round(rand() * 7),
    model: 'TN-TEMPREG v1.4',
    days,
    monthly: getMonthlyTemperature(name),
  }
}

export function getDistrictOverview(name) {
  const current = getCurrentWeather(name)
  const rain = getRainPrediction(name)
  const temp = getTemperaturePrediction(name)
  return {
    district: name,
    current,
    rainChance: rain.nextDayProbability,
    nextDayTemp: temp.nextDay,
  }
}

export { MONTHS, DAYS }
