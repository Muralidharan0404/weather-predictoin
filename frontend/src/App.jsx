import { useState } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import DashboardLayout from './components/layout/DashboardLayout'
import Dashboard from './pages/Dashboard'
import CurrentWeather from './pages/CurrentWeather'
import WeatherMap from './pages/WeatherMap'
import RainfallPrediction from './pages/RainfallPrediction'
import TemperaturePrediction from './pages/TemperaturePrediction'
import ForecastPage from './pages/ForecastPage'
import CompareDistricts from './pages/CompareDistricts'
import HistoricalAnalysis from './pages/HistoricalAnalysis'
import RainfallAnalytics from './pages/RainfallAnalytics'
import TemperatureTrends from './pages/TemperatureTrends'
import LivePredictions from './pages/LivePredictions'
import PredictionHistory from './pages/PredictionHistory'
import ModelPerformance from './pages/ModelPerformance'
import PlaceholderPage from './pages/PlaceholderPage'
import NotFound from './pages/NotFound'
import {
  Leaf, Sparkles, GitBranch, Database, Info, Settings,
} from 'lucide-react'

const placeholderRoutes = [
  { path: '/seasonal-analysis', title: 'Seasonal Analysis', description: 'Seasonal patterns: monsoon, summer, and winter insights.', icon: Leaf },
  { path: '/feature-importance', title: 'Feature Importance', description: 'See which features drive the prediction model.', icon: Sparkles },
  { path: '/model-comparison', title: 'Model Comparison', description: 'Compare candidate ML models side by side.', icon: GitBranch },
  { path: '/data-sources', title: 'Data Sources', description: 'Datasets and sources used to train and evaluate models.', icon: Database },
  { path: '/about', title: 'About Project', description: 'About TN Weather AI — goals, scope, and team.', icon: Info },
  { path: '/settings', title: 'Settings', description: 'Configure preferences, units, and display options.', icon: Settings },
]

export default function App() {
  const [selectedCity, setSelectedCity] = useState('Chennai')

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<DashboardLayout selectedCity={selectedCity} onCityChange={setSelectedCity} />}>
          <Route index element={<Dashboard selectedCity={selectedCity} />} />
          <Route path="/current-weather" element={<CurrentWeather />} />
          <Route path="/map" element={<WeatherMap />} />
          <Route path="/live-predictions" element={<LivePredictions />} />
          <Route path="/rainfall-prediction" element={<RainfallPrediction />} />
          <Route path="/temperature-prediction" element={<TemperaturePrediction />} />
          <Route path="/forecast" element={<ForecastPage />} />
          <Route path="/prediction-history" element={<PredictionHistory />} />
          <Route path="/model-performance" element={<ModelPerformance />} />
          <Route path="/compare" element={<CompareDistricts />} />
          <Route path="/historical-analysis" element={<HistoricalAnalysis />} />
          <Route path="/rainfall-analytics" element={<RainfallAnalytics />} />
          <Route path="/temperature-trends" element={<TemperatureTrends />} />
          {placeholderRoutes.map((r) => (
            <Route
              key={r.path}
              path={r.path}
              element={<PlaceholderPage title={r.title} description={r.description} icon={r.icon} />}
            />
          ))}
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
