import { AlertTriangle, BarChart3, Database, Gauge, RefreshCw, Target, Thermometer } from 'lucide-react'
import PageHeader from '../components/dashboard/PageHeader'
import StatCard from '../components/dashboard/StatCard'
import DataBadge from '../components/common/DataBadge'
import { useModelInfo } from '../hooks/useLivePredictions'

function formatNumber(value, digits = 2) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—'
  return Number(value).toFixed(digits)
}

function formatPercent(value, digits = 1) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—'
  return `${(Number(value) * 100).toFixed(digits)}%`
}

function formatDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

function MetricRow({ label, children }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-slate-50 py-1.5 text-xs">
      <span className="text-slate-500">{label}</span>
      <span className="font-semibold text-slate-700">{children}</span>
    </div>
  )
}

export default function ModelPerformance() {
  const { data, error, loading, reload } = useModelInfo()

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Model Performance" description="Loading saved Joblib model metrics." />
        <div className="rounded-2xl border border-sky-100 bg-white p-10 text-center shadow-sm">
          <RefreshCw size={24} className="mx-auto animate-spin text-sky-500" />
          <p className="mt-3 text-sm text-slate-500">Reading model manifest...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="space-y-6">
        <PageHeader title="Model Performance" description="Metrics from the saved Joblib models." />
        <div className="rounded-2xl border border-rose-100 bg-rose-50/50 p-8 text-center">
          <AlertTriangle size={28} className="mx-auto text-rose-500" />
          <p className="mt-3 text-sm font-semibold text-slate-800">Model metrics unavailable</p>
          <p className="mt-1 text-xs text-slate-600">{error.message}</p>
          <p className="mt-3 text-xs text-slate-500">
            No accuracy values are invented. Train and save the offline models, then reload.
          </p>
          <button
            type="button"
            onClick={() => reload()}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
          >
            <RefreshCw size={13} /> Retry
          </button>
        </div>
      </div>
    )
  }

  if (!data) return null
  const models = data.models || {}
  const rainfall = models.rainfall_classifier || {}
  const tempMin = models.temperature_min_regressor || {}
  const tempMax = models.temperature_max_regressor || {}
  const rainTest = rainfall.metrics?.test
  const rainValidation = rainfall.metrics?.validation
  const minTest = tempMin.metrics?.test
  const maxTest = tempMax.metrics?.test
  const present = data.training_data?.districts_present || 0
  const expected = data.training_data?.districts_expected || 38
  const missing = data.training_data?.districts_missing || []

  return (
    <div className="space-y-6">
      <PageHeader
        title="Model Performance"
        description="Actual holdout metrics from the saved NumPy neural-network artifacts used by live predictions."
        badge={<DataBadge source="model" label="Joblib model" />}
      >
        <button
          type="button"
          onClick={() => reload()}
          className="inline-flex items-center gap-2 rounded-lg border border-sky-100 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:border-sky-200 hover:text-sky-700"
        >
          <RefreshCw size={15} /> Refresh
        </button>
      </PageHeader>

      <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <Gauge size={14} className="text-sky-600" />
            Model <span className="font-semibold text-slate-800">{data.model_name}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Database size={14} className="text-sky-600" />
            Family <span className="font-semibold text-slate-800">{data.model_family}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Target size={14} className="text-sky-600" />
            Rain threshold <span className="font-semibold text-slate-800">{formatNumber(data.rain_threshold_mm, 1)} mm</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <BarChart3 size={14} className="text-sky-600" />
            Decision threshold <span className="font-semibold text-slate-800">{formatPercent(data.classification_threshold, 0)}</span>
          </span>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
          Created {formatDate(data.created_at)} · Holdout test period {formatDate(data.split?.test_start)} to{' '}
          {formatDate(data.split?.dates?.test?.[1])} · {data.split?.rows?.test ?? '—'} test rows.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Rain ROC-AUC"
          value={formatPercent(rainTest?.roc_auc)}
          subtitle={rainTest ? `Accuracy ${formatPercent(rainTest.accuracy)} · n=${rainTest.n}` : 'No test metrics'}
          icon={Target}
          accent="emerald"
        />
        <StatCard
          title="Rain F1"
          value={formatPercent(rainTest?.f1)}
          subtitle={rainTest ? `Precision ${formatPercent(rainTest.precision)} · Recall ${formatPercent(rainTest.recall)}` : 'No test metrics'}
          icon={Gauge}
          accent="sky"
        />
        <StatCard
          title="Temp Min MAE"
          value={formatNumber(minTest?.mae, 2)}
          unit="°C"
          subtitle={minTest ? `RMSE ${formatNumber(minTest.rmse, 2)}°C · R² ${formatNumber(minTest.r2, 3)}` : 'No test metrics'}
          icon={Thermometer}
          accent="blue"
        />
        <StatCard
          title="Temp Max MAE"
          value={formatNumber(maxTest?.mae, 2)}
          unit="°C"
          subtitle={maxTest ? `RMSE ${formatNumber(maxTest.rmse, 2)}°C · R² ${formatNumber(maxTest.r2, 3)}` : 'No test metrics'}
          icon={Thermometer}
          accent="amber"
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-800">Rainfall classifier</h2>
          <p className="text-xs text-slate-500">Next-day binary rain class at {formatNumber(data.rain_threshold_mm, 1)} mm</p>
          <div className="mt-3">
            <MetricRow label="Validation ROC-AUC">{formatPercent(rainValidation?.roc_auc)}</MetricRow>
            <MetricRow label="Validation F1">{formatPercent(rainValidation?.f1)}</MetricRow>
            <MetricRow label="Test ROC-AUC">{formatPercent(rainTest?.roc_auc)}</MetricRow>
            <MetricRow label="Test PR-AUC">{formatPercent(rainTest?.pr_auc)}</MetricRow>
            <MetricRow label="Test accuracy">{formatPercent(rainTest?.accuracy)}</MetricRow>
            <MetricRow label="Test precision">{formatPercent(rainTest?.precision)}</MetricRow>
            <MetricRow label="Test recall">{formatPercent(rainTest?.recall)}</MetricRow>
            <MetricRow label="Test F1">{formatPercent(rainTest?.f1)}</MetricRow>
            <MetricRow label="Test rows">{rainTest?.n ?? '—'}</MetricRow>
            <MetricRow label="Hidden units">{rainfall.architecture?.hidden_size ?? '—'}</MetricRow>
            <MetricRow label="Best epoch">{rainfall.architecture?.best_epoch ?? '—'}</MetricRow>
          </div>
        </div>

        <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-800">Temperature regressors</h2>
          <p className="text-xs text-slate-500">Next-day minimum and maximum temperature</p>
          <div className="mt-3">
            <MetricRow label="Min validation MAE">{formatNumber(tempMin.metrics?.validation?.mae, 2)}°C</MetricRow>
            <MetricRow label="Min test MAE">{formatNumber(minTest?.mae, 2)}°C</MetricRow>
            <MetricRow label="Min test RMSE">{formatNumber(minTest?.rmse, 2)}°C</MetricRow>
            <MetricRow label="Min test R²">{formatNumber(minTest?.r2, 3)}</MetricRow>
            <MetricRow label="Max validation MAE">{formatNumber(tempMax.metrics?.validation?.mae, 2)}°C</MetricRow>
            <MetricRow label="Max test MAE">{formatNumber(maxTest?.mae, 2)}°C</MetricRow>
            <MetricRow label="Max test RMSE">{formatNumber(maxTest?.rmse, 2)}°C</MetricRow>
            <MetricRow label="Max test R²">{formatNumber(maxTest?.r2, 3)}</MetricRow>
          </div>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-800">Training data coverage</h2>
          <p className="mt-1 text-xs text-slate-500">
            {present} of {expected} districts have genuine daily observations. Live prediction supports all 38 districts via Open-Meteo.
          </p>
          <div className="mt-3 rounded-xl bg-sky-50/60 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Districts with observations</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(data.training_data?.districts_present_list || data.training_data?.districts_present_names || []).map((name) => (
                <span key={name} className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-sky-700 ring-1 ring-sky-100">
                  {name}
                </span>
              ))}
            </div>
          </div>
          <div className="mt-3 rounded-xl bg-amber-50/60 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Districts without daily observations ({missing.length})</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {missing.map((name) => (
                <span key={name} className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-amber-700 ring-1 ring-amber-100">
                  {name}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-800">Evaluation setup</h2>
          <div className="mt-3">
            <MetricRow label="Training rows">{data.split?.rows?.train ?? '—'}</MetricRow>
            <MetricRow label="Validation rows">{data.split?.rows?.validation ?? '—'}</MetricRow>
            <MetricRow label="Test rows">{data.split?.rows?.test ?? '—'}</MetricRow>
            <MetricRow label="Validation period">
              {formatDate(data.split?.validation?.[0])} – {formatDate(data.split?.validation?.[1])}
            </MetricRow>
            <MetricRow label="Test start">{formatDate(data.split?.test_start)}</MetricRow>
            <MetricRow label="Train rain share">{formatPercent(data.class_balance?.train?.rain_pct ? data.class_balance.train.rain_pct / 100 : null)}</MetricRow>
            <MetricRow label="Full feature count">{data.features?.length ?? '—'}</MetricRow>
            <MetricRow label="Evaluation report">{data.reports?.evaluation_report || '—'}</MetricRow>
            <MetricRow label="District CSV">{data.reports?.district_performance_csv || '—'}</MetricRow>
            <MetricRow label="Comparison CSV">{data.reports?.model_comparison_csv || '—'}</MetricRow>
          </div>
        </div>
      </div>

      {data.warnings?.length > 0 && (
        <div className="rounded-2xl border border-amber-100 bg-amber-50/60 p-5">
          <p className="flex items-center gap-2 text-sm font-semibold text-amber-800">
            <AlertTriangle size={16} /> Model warnings
          </p>
          <ul className="mt-2 space-y-1 text-[11px] leading-relaxed text-amber-800">
            {data.warnings.map((warning) => (
              <li key={warning}>• {warning}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
