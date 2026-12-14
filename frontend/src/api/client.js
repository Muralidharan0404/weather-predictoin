// Thin API client for the optional TN Weather AI backend.
// Uses relative `/api` so the Vite dev proxy (or same-origin deployment) works.
// Every call rejects on failure so callers can fall back to demo data.

const BASE = import.meta.env.VITE_API_URL || '/api'

let backendState = 'unknown'

async function request(path, timeoutMs = 2500) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(`${BASE}${path}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    })
    const text = await res.text()
    if (!res.ok) {
      let payload = null
      try {
        payload = JSON.parse(text)
      } catch {
        payload = null
      }
      const payloadMessage = payload && payload.error && payload.error.message
      const fallbackMessage =
        res.status === 502
          ? 'Backend API unavailable (502). Start the Node backend on port 4000 and retry.'
          : `API ${res.status}`
      const error = new Error(payloadMessage || fallbackMessage)
      error.status = res.status
      error.code = payload && payload.error && payload.error.code
      error.payload = payload
      throw error
    }
    const json = JSON.parse(text)
    backendState = 'up'
    return json
  } catch (err) {
    if (backendState === 'unknown') backendState = 'down'
    throw err
  } finally {
    clearTimeout(timer)
  }
}

const q = (value) => encodeURIComponent(value)

export function isBackendReachable() {
  return backendState === 'up'
}

export async function fetchCurrentWeather(district) {
  return request(`/weather/current?district=${q(district)}`)
}

export async function fetchRainPrediction(district) {
  return request(`/predictions/rainfall?district=${q(district)}`)
}

export async function fetchTemperaturePrediction(district) {
  return request(`/predictions/temperature?district=${q(district)}`)
}

export async function fetchHistory(district, metric = 'rainfall') {
  return request(`/history?district=${q(district)}&metric=${q(metric)}`)
}

export async function fetchSummary(district) {
  return request(`/summary?district=${q(district)}`)
}

export async function fetchCompare(districts) {
  return request(`/compare?districts=${q(districts.join(','))}`)
}

export async function fetchOverview() {
  return request('/overview', 4000)
}

export async function fetchMetrics() {
  return request('/metrics')
}

export async function fetchHealth() {
  return request('/health', 1500)
}

export async function fetchLivePredictions({ refresh = false } = {}) {
  return request(`/predictions/live${refresh ? '?refresh=1' : ''}`, 120000)
}

export async function fetchLivePrediction(district, { refresh = false } = {}) {
  return request(
    `/predictions/live/${q(district)}${refresh ? '?refresh=1' : ''}`,
    60000,
  )
}

export async function fetchPredictionHistory({ district, limit = 100 } = {}) {
  const params = new URLSearchParams()
  if (district) params.set('district', district)
  if (limit) params.set('limit', String(limit))
  const query = params.toString()
  return request(`/predictions/history${query ? `?${query}` : ''}`, 10000)
}

export async function fetchModelInfo() {
  return request('/predictions/model-info', 5000)
}
