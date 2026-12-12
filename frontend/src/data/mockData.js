// Demo/sample data for UI development.
// The backend API is optional: whenever it is unavailable the app falls back
// to these deterministic values and labels them as demo data.

import { DISTRICT_NAMES, DISTRICTS } from './districts'
import {
  getAllCurrentWeather,
  getCurrentWeather,
  getMonthlyRainfall,
  getMonthlyTemperature,
  getRainPrediction,
  getTemperaturePrediction,
  getWeeklyForecast,
} from './weatherEngine'

export const LOCATIONS = DISTRICT_NAMES
export { DISTRICTS }

export const CURRENT_WEATHER = getAllCurrentWeather()

export const getDemoWeather = (district) => getCurrentWeather(district)

export const getDemoWeeklyForecast = (district) => getWeeklyForecast(district)

export const getDemoRainfallTrend = (district) => getMonthlyRainfall(district)

export const getDemoTemperatureTrend = (district) => getMonthlyTemperature(district)

export const getDemoRainPrediction = (district) => getRainPrediction(district)

export const getDemoTemperaturePrediction = (district) => getTemperaturePrediction(district)

export const WEEKLY_FORECAST = getWeeklyForecast('Chennai')

export const RAINFALL_TREND = getMonthlyRainfall('Chennai')

export const TEMP_TREND = getMonthlyTemperature('Chennai')

export const RECENT_PREDICTIONS = [
  { id: 1, city: 'Chennai', date: '2026-04-10', type: 'Rainfall', value: '12 mm', confidence: '92%', status: 'On track' },
  { id: 2, city: 'Coimbatore', date: '2026-04-10', type: 'Temperature', value: '29°C', confidence: '95%', status: 'On track' },
  { id: 3, city: 'Madurai', date: '2026-04-09', type: 'Rainfall', value: '2 mm', confidence: '88%', status: 'Verified' },
  { id: 4, city: 'Thanjavur', date: '2026-04-09', type: 'Temperature', value: '34°C', confidence: '91%', status: 'Verified' },
  { id: 5, city: 'Tirunelveli', date: '2026-04-08', type: 'Rainfall', value: '0 mm', confidence: '97%', status: 'Verified' },
]

export const MODEL_SUMMARY = {
  name: 'TN-RAINNET v2.1',
  accuracy: 94.2,
  mae: 1.8,
  rmse: 2.6,
  lastTrained: '2026-04-05',
}
