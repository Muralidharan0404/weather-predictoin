import { useEffect, useMemo, useState } from 'react'
import { DISTRICTS } from '../data/districts'
import {
  getCurrentWeather,
  getMonthlyRainfall,
  getMonthlyTemperature,
  getRainPrediction,
  getTemperaturePrediction,
  getWeeklyForecast,
} from '../data/weatherEngine'
import {
  fetchCompare,
  fetchCurrentWeather,
  fetchHistory,
  fetchOverview,
  fetchRainPrediction,
  fetchTemperaturePrediction,
} from '../api/client'

function demoSummary(district) {
  const current = getCurrentWeather(district)
  const rain = getRainPrediction(district)
  const temp = getTemperaturePrediction(district)
  return {
    district,
    region: current.region,
    current,
    rainChance: rain.nextDayProbability,
    expectedMm: rain.expectedMm,
    nextDayTemp: temp.nextDay,
  }
}

function normalize(result) {
  if (result && Object.prototype.hasOwnProperty.call(result, 'data')) {
    return { data: result.data, source: result.source || 'model' }
  }
  return { data: result, source: 'model' }
}

// Fallback-first loader: demo data is visible immediately, then it upgrades to
// the backend response (source "live" or "model") when the API is reachable.
export function useCurrentWeather(district) {
  const demo = useMemo(() => getCurrentWeather(district), [district])
  const [state, setState] = useState({ key: district, data: demo, source: 'demo', loading: true })

  useEffect(() => {
    let active = true
    fetchCurrentWeather(district)
      .then((result) => {
        if (!active) return
        const next = normalize(result)
        setState({ key: district, data: next.data, source: next.source, loading: false })
      })
      .catch(() => {
        if (active) setState({ key: district, data: demo, source: 'demo', loading: false })
      })
    return () => {
      active = false
    }
  }, [district, demo])

  if (state.key !== district) return { data: demo, source: 'demo', loading: true }
  return state
}

export function useWeeklyForecast(district) {
  return useMemo(() => getWeeklyForecast(district), [district])
}

export function useRainPrediction(district) {
  const demo = useMemo(() => getRainPrediction(district), [district])
  const [state, setState] = useState({ key: district, data: demo, source: 'demo', loading: true })

  useEffect(() => {
    let active = true
    fetchRainPrediction(district)
      .then((result) => {
        if (!active) return
        const next = normalize(result)
        setState({ key: district, data: next.data, source: next.source, loading: false })
      })
      .catch(() => {
        if (active) setState({ key: district, data: demo, source: 'demo', loading: false })
      })
    return () => {
      active = false
    }
  }, [district, demo])

  if (state.key !== district) return { data: demo, source: 'demo', loading: true }
  return state
}

export function useTemperaturePrediction(district) {
  const demo = useMemo(() => getTemperaturePrediction(district), [district])
  const [state, setState] = useState({ key: district, data: demo, source: 'demo', loading: true })

  useEffect(() => {
    let active = true
    fetchTemperaturePrediction(district)
      .then((result) => {
        if (!active) return
        const next = normalize(result)
        setState({ key: district, data: next.data, source: next.source, loading: false })
      })
      .catch(() => {
        if (active) setState({ key: district, data: demo, source: 'demo', loading: false })
      })
    return () => {
      active = false
    }
  }, [district, demo])

  if (state.key !== district) return { data: demo, source: 'demo', loading: true }
  return state
}

export function useRainfallHistory(district) {
  const demo = useMemo(() => ({ monthly: getMonthlyRainfall(district) }), [district])
  const [state, setState] = useState({ key: district, data: demo, source: 'demo', loading: true })

  useEffect(() => {
    let active = true
    fetchHistory(district, 'rainfall')
      .then((result) => {
        if (!active) return
        const next = normalize(result)
        setState({ key: district, data: next.data, source: next.source, loading: false })
      })
      .catch(() => {
        if (active) setState({ key: district, data: demo, source: 'demo', loading: false })
      })
    return () => {
      active = false
    }
  }, [district, demo])

  if (state.key !== district) return { data: demo, source: 'demo', loading: true }
  return state
}

export function useTemperatureHistory(district) {
  const demo = useMemo(() => ({ monthly: getMonthlyTemperature(district) }), [district])
  const [state, setState] = useState({ key: district, data: demo, source: 'demo', loading: true })

  useEffect(() => {
    let active = true
    fetchHistory(district, 'temperature')
      .then((result) => {
        if (!active) return
        const next = normalize(result)
        setState({ key: district, data: next.data, source: next.source, loading: false })
      })
      .catch(() => {
        if (active) setState({ key: district, data: demo, source: 'demo', loading: false })
      })
    return () => {
      active = false
    }
  }, [district, demo])

  if (state.key !== district) return { data: demo, source: 'demo', loading: true }
  return state
}

export function useDistrictCompare(districts) {
  const key = districts.join(',')
  const demo = useMemo(() => (key ? key.split(',').map(demoSummary) : []), [key])
  const [state, setState] = useState({ key, data: demo, source: 'demo', loading: true })

  useEffect(() => {
    let active = true
    fetchCompare(key ? key.split(',') : [])
      .then((result) => {
        if (!active) return
        const next = normalize(result)
        setState({ key, data: next.data, source: next.source, loading: false })
      })
      .catch(() => {
        if (active) setState({ key, data: demo, source: 'demo', loading: false })
      })
    return () => {
      active = false
    }
  }, [key, demo])

  if (state.key !== key) return { data: demo, source: 'demo', loading: true }
  return state
}

export function useDistrictOverview() {
  const demo = useMemo(() => DISTRICTS.map((d) => demoSummary(d.name)), [])
  const [state, setState] = useState({ key: 'overview', data: demo, source: 'demo', loading: true })

  useEffect(() => {
    let active = true
    fetchOverview()
      .then((result) => {
        if (!active) return
        const next = normalize(result)
        setState({ key: 'overview', data: next.data, source: next.source, loading: false })
      })
      .catch(() => {
        if (active) setState({ key: 'overview', data: demo, source: 'demo', loading: false })
      })
    return () => {
      active = false
    }
  }, [demo])

  return state
}

export { demoSummary }
