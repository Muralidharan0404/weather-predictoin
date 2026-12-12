// TN Weather AI backend API.
//
// Run with: npm run backend   (from repo root)
// Optional live weather: set OPENWEATHER_API_KEY and the /api/weather/current
// endpoint will return real OpenWeather observations. Without a key it falls
// back to demo values and labels the response source as "demo".

const http = require('http')
const fs = require('fs')
const path = require('path')
const readline = require('readline')
const { execFile, spawn } = require('child_process')
const model = require('./ml/model')
const { COLUMNS, DATASET_PATH } = require('./ml/dataset')
const { REGIONS, DISTRICTS, findDistrict } = require('./data/districts')

const PORT = Number(process.env.PORT || 4000)
const HOST = process.env.HOST || '0.0.0.0'
const PROJECT_ROOT = path.resolve(__dirname, '..')
const LIVE_PREDICTIONS_TTL_MS = Number(process.env.LIVE_PREDICTIONS_TTL_MS || 10 * 60 * 1000)
const LIVE_PREDICTIONS_TIMEOUT_MS = Number(process.env.LIVE_PREDICTIONS_TIMEOUT_MS || 180000)
const PREDICTION_HISTORY_PATH =
  process.env.PREDICTION_HISTORY_PATH || path.join(PROJECT_ROOT, 'data', 'predictions', 'live_history.json')
const MODEL_MANIFEST_PATH = path.join(PROJECT_ROOT, 'ml', 'models', 'model_manifest.json')
const PREDICT_LIVE_SCRIPT = path.join(PROJECT_ROOT, 'scripts', 'predict_live.py')
const LIVE_MODEL_WORKER_SCRIPT = path.join(PROJECT_ROOT, 'scripts', 'live_model_worker.py')
const LIVE_WEATHER_SCRIPT = path.join(PROJECT_ROOT, 'scripts', 'live_weather_bridge.py')
const MAX_PREDICTION_HISTORY = Number(process.env.MAX_PREDICTION_HISTORY || 200)

function resolvePython() {
  const candidates = [
    process.env.PYTHON_BIN,
    path.join(PROJECT_ROOT, '.venv', 'Scripts', 'python.exe'),
    path.join(PROJECT_ROOT, '.venv', 'bin', 'python'),
    'python',
  ].filter(Boolean)
  return candidates.find((candidate) => !candidate.includes(path.sep) || fs.existsSync(candidate)) || 'python'
}

const PYTHON_BIN = resolvePython()

function send(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  })
  res.end(body)
}

function parseDistrictsParam(value) {
  return String(value || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((name) => findDistrict(name))
    .filter(Boolean)
    .map((d) => d.name)
}

function nowInKolkata() {
  const local = new Date().toLocaleString('sv-SE', {
    timeZone: 'Asia/Kolkata',
    hour12: false,
  })
  return `${local.replace(' ', 'T')}+05:30`
}

const liveCache = new Map()
const liveInFlight = new Map()
const modelWorker = {
  child: null,
  ready: null,
  readyResolve: null,
  readyReject: null,
  state: 'stopped',
  info: null,
  startupError: null,
  pending: new Map(),
  nextId: 1,
  stderr: '',
}
let historyWriteQueue = Promise.resolve()

function predictorError(code, message, status, details = {}) {
  const err = new Error(message)
  err.code = code
  err.status = status
  err.details = details
  return err
}

function liveModelStatus() {
  const status = {
    python: PYTHON_BIN,
    script: fs.existsSync(PREDICT_LIVE_SCRIPT),
    worker_script: fs.existsSync(LIVE_MODEL_WORKER_SCRIPT),
    manifest: fs.existsSync(MODEL_MANIFEST_PATH),
    artifacts: {},
    worker: {
      state: modelWorker.state,
      pid: modelWorker.child ? modelWorker.child.pid : null,
      ready: modelWorker.state === 'ready',
      info: modelWorker.info,
      error: modelWorker.startupError ? modelWorker.startupError.error : null,
    },
    ready: false,
  }
  if (!status.manifest) return status
  try {
    const manifest = JSON.parse(fs.readFileSync(MODEL_MANIFEST_PATH, 'utf8'))
    for (const key of [
      'rainfall_classifier',
      'temperature_min_regressor',
      'temperature_max_regressor',
    ]) {
      const artifact = manifest.models && manifest.models[key] && manifest.models[key].artifact
      status.artifacts[key] = Boolean(artifact && fs.existsSync(path.join(PROJECT_ROOT, artifact)))
    }
  } catch (err) {
    status.manifestError = err.message
  }
  status.ready =
    status.script &&
    status.worker_script &&
    status.manifest &&
    Object.values(status.artifacts).every(Boolean)
  return status
}

function modelInfo() {
  if (!fs.existsSync(MODEL_MANIFEST_PATH)) {
    return {
      source: 'joblib',
      available: false,
      manifest_path: MODEL_MANIFEST_PATH,
      message: 'No trained Joblib model manifest is available.',
    }
  }
  const manifest = JSON.parse(fs.readFileSync(MODEL_MANIFEST_PATH, 'utf8'))
  const modelEntries = {}
  for (const [key, value] of Object.entries(manifest.models || {})) {
    modelEntries[key] = {
      name: value.name,
      type: value.type,
      artifact: value.artifact,
      target: value.target,
      architecture: value.architecture,
      metrics: value.metrics,
    }
  }
  return {
    source: 'joblib',
    available: true,
    model_name: manifest.model_name,
    model_family: manifest.model_family,
    format_version: manifest.format_version,
    created_at: manifest.created_at,
    features: manifest.features,
    targets: manifest.targets,
    rain_threshold_mm: manifest.rain_threshold_mm,
    classification_threshold: manifest.classification_threshold,
    training_data: {
      ...manifest.training_data,
      districts_present_list: (manifest.training_dataset && manifest.training_dataset.districts_present) || [],
      rows_used: manifest.training_dataset && manifest.training_dataset.rows_used,
      date_range: manifest.training_dataset && manifest.training_dataset.date_range,
    },
    split: manifest.split,
    class_balance: manifest.class_balance,
    models: modelEntries,
    reports: {
      evaluation_report: manifest.evaluation_report,
      district_performance_csv: manifest.district_performance_csv,
      model_comparison_csv: manifest.model_comparison_csv,
    },
    warnings: manifest.warnings || [],
  }
}

function workerStartupError() {
  const workerError =
    modelWorker.startupError && modelWorker.startupError.error
      ? modelWorker.startupError.error
      : {}
  return predictorError(
    workerError.code || 'MODEL_UNAVAILABLE',
    workerError.message || 'The live model worker is not available',
    503,
    {
      ...(workerError.details || {}),
      worker_state: modelWorker.state,
      worker_pid: modelWorker.child ? modelWorker.child.pid : null,
      stderr: modelWorker.stderr.slice(-2000),
    },
  )
}

function rejectPendingModelRequests(error) {
  for (const pending of modelWorker.pending.values()) {
    clearTimeout(pending.timer)
    pending.reject(error)
  }
  modelWorker.pending.clear()
}

function handleModelWorkerLine(line) {
  const text = String(line || '').trim()
  if (!text) return
  let message
  try {
    message = JSON.parse(text)
  } catch (err) {
    console.error(`[model-worker] invalid JSON: ${text.slice(0, 500)}`)
    return
  }
  if (message.type === 'ready') {
    modelWorker.state = 'ready'
    modelWorker.info = message
    modelWorker.startupError = null
    if (modelWorker.readyResolve) modelWorker.readyResolve(message)
    return
  }
  if (message.type === 'startup_error') {
    modelWorker.state = 'error'
    modelWorker.startupError = message
    const error = workerStartupError()
    if (modelWorker.readyReject) {
      const reject = modelWorker.readyReject
      modelWorker.readyReject = null
      reject(error)
    }
    rejectPendingModelRequests(error)
    return
  }
  if (message.type === 'result' || message.type === 'error') {
    const pending = modelWorker.pending.get(message.id)
    if (!pending) return
    modelWorker.pending.delete(message.id)
    clearTimeout(pending.timer)
    if (message.type === 'error') {
      const error = message.error || {}
      pending.reject(
        predictorError(
          error.code || 'PREDICTION_FAILED',
          error.message || 'Live prediction failed',
          error.status || 500,
          error.details || {},
        ),
      )
      return
    }
    const payload = message.payload
    if (payload && Array.isArray(payload.predictions) && payload.predictions.length > 0) {
      appendPredictionHistory(payload).catch((err) => {
        console.error('[api] failed to write prediction history:', err.message)
      })
    }
    pending.resolve(payload)
  }
}

function startModelWorker() {
  if (modelWorker.state === 'ready' && modelWorker.child && !modelWorker.child.killed) {
    return Promise.resolve(modelWorker.info)
  }
  if (modelWorker.state === 'error' && modelWorker.startupError) {
    return Promise.reject(workerStartupError())
  }
  if (modelWorker.ready) return modelWorker.ready
  if (!fs.existsSync(LIVE_MODEL_WORKER_SCRIPT)) {
    modelWorker.state = 'error'
    modelWorker.startupError = {
      error: {
        code: 'MODEL_WORKER_SCRIPT_MISSING',
        message: 'The live model worker script is missing',
        details: { script: LIVE_MODEL_WORKER_SCRIPT },
      },
    }
    return Promise.reject(workerStartupError())
  }

  modelWorker.state = 'starting'
  modelWorker.startupError = null
  modelWorker.info = null
  modelWorker.stderr = ''
  const child = spawn(PYTHON_BIN, [LIVE_MODEL_WORKER_SCRIPT], {
    cwd: PROJECT_ROOT,
    windowsHide: true,
    env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
  })
  modelWorker.child = child
  const lines = readline.createInterface({ input: child.stdout })
  lines.on('line', handleModelWorkerLine)
  child.stderr.on('data', (chunk) => {
    const text = chunk.toString()
    modelWorker.stderr = `${modelWorker.stderr}${text}`.slice(-4000)
    process.stderr.write(`[model-worker] ${text}`)
  })
  child.on('error', (err) => {
    modelWorker.state = 'error'
    modelWorker.startupError = {
      error: {
        code: 'MODEL_WORKER_START_FAILED',
        message: err.message,
        details: { python: PYTHON_BIN, script: LIVE_MODEL_WORKER_SCRIPT },
      },
    }
    const error = workerStartupError()
    if (modelWorker.readyReject) {
      const reject = modelWorker.readyReject
      modelWorker.readyReject = null
      reject(error)
    }
    rejectPendingModelRequests(error)
  })
  child.on('exit', (code, signal) => {
    if (modelWorker.child === child) modelWorker.child = null
    const message = `The live model worker exited (code=${code}, signal=${signal})`
    const error = predictorError('MODEL_WORKER_EXITED', message, 503, {
      stderr: modelWorker.stderr.slice(-2000),
    })
    if (modelWorker.state === 'starting') {
      modelWorker.state = 'error'
      if (!modelWorker.startupError) {
        modelWorker.startupError = {
          error: { code: error.code, message: error.message, details: error.details },
        }
      }
      if (modelWorker.readyReject) {
        const reject = modelWorker.readyReject
        modelWorker.readyReject = null
        reject(workerStartupError())
      }
    } else if (modelWorker.state === 'ready') {
      modelWorker.state = 'stopped'
      modelWorker.ready = null
      modelWorker.info = null
    }
    rejectPendingModelRequests(error)
  })

  modelWorker.ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (modelWorker.state !== 'starting') return
      modelWorker.state = 'error'
      modelWorker.startupError = {
        error: {
          code: 'MODEL_WORKER_TIMEOUT',
          message: 'The live model worker did not become ready in time',
          details: { python: PYTHON_BIN, script: LIVE_MODEL_WORKER_SCRIPT },
        },
      }
      modelWorker.readyReject = null
      child.kill()
      reject(workerStartupError())
    }, 30000)
    modelWorker.readyReject = (err) => {
      clearTimeout(timer)
      reject(err)
    }
    modelWorker.readyResolve = (info) => {
      clearTimeout(timer)
      modelWorker.readyReject = null
      modelWorker.readyResolve = null
      resolve(info)
    }
  })
  return modelWorker.ready
}

function stopModelWorker() {
  if (modelWorker.child && !modelWorker.child.killed) {
    modelWorker.child.kill()
  }
}

async function runModelWorker(district) {
  await startModelWorker()
  if (modelWorker.state !== 'ready' || !modelWorker.child) {
    throw workerStartupError()
  }
  const id = modelWorker.nextId++
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      modelWorker.pending.delete(id)
      reject(
        predictorError(
          'PREDICTION_TIMEOUT',
          'The live prediction request timed out',
          504,
          { worker_pid: modelWorker.child ? modelWorker.child.pid : null },
        ),
      )
    }, LIVE_PREDICTIONS_TIMEOUT_MS)
    modelWorker.pending.set(id, { resolve, reject, timer })
    const request = {
      id,
      district: district || null,
      timeout: 15,
      retries: 2,
      workers: 6,
    }
    const fail = (err) => {
      const pending = modelWorker.pending.get(id)
      if (!pending) return
      modelWorker.pending.delete(id)
      clearTimeout(pending.timer)
      pending.reject(
        predictorError('MODEL_WORKER_WRITE_FAILED', err.message, 503, {
          worker_pid: modelWorker.child ? modelWorker.child.pid : null,
        }),
      )
    }
    try {
      modelWorker.child.stdin.write(`${JSON.stringify(request)}\n`, 'utf8', (err) => {
        if (err) fail(err)
      })
    } catch (err) {
      fail(err)
    }
  })
}

async function getLivePredictions(district, { force = false } = {}) {
  const key = district ? `district:${district}` : 'all'
  const now = Date.now()
  const cached = liveCache.get(key)
  if (!force && cached && now - cached.at < LIVE_PREDICTIONS_TTL_MS) {
    return { payload: cached.payload, cache: 'hit', age_ms: now - cached.at }
  }
  if (liveInFlight.has(key)) {
    return { payload: await liveInFlight.get(key), cache: 'coalesced', age_ms: 0 }
  }
  const promise = runModelWorker(district)
    .then((payload) => {
      if (payload && payload.status !== 'error' && payload.predictions) {
        liveCache.set(key, { at: Date.now(), payload })
      }
      return payload
    })
    .finally(() => {
      liveInFlight.delete(key)
    })
  liveInFlight.set(key, promise)
  return { payload: await promise, cache: 'miss', age_ms: 0 }
}

function runWeatherBridge(district) {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(LIVE_WEATHER_SCRIPT)) {
      reject(
        predictorError(
          'WEATHER_FETCHER_SCRIPT_MISSING',
          'The live weather bridge script is missing',
          503,
          { script: LIVE_WEATHER_SCRIPT },
        ),
      )
      return
    }
    const args = [LIVE_WEATHER_SCRIPT]
    if (district) args.push('--district', district)
    args.push('--timeout', '15', '--retries', '2', '--workers', '6')
    execFile(
      PYTHON_BIN,
      args,
      {
        cwd: PROJECT_ROOT,
        timeout: LIVE_PREDICTIONS_TIMEOUT_MS,
        maxBuffer: 20 * 1024 * 1024,
        windowsHide: true,
        env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
      },
      (error, stdout, stderr) => {
        const output = String(stdout || '').trim()
        if (!output) {
          const timeout = Boolean(error && (error.killed || error.signal))
          reject(
            predictorError(
              timeout ? 'WEATHER_FETCHER_TIMEOUT' : 'WEATHER_FETCHER_FAILED',
              timeout
                ? 'The live weather fetch timed out'
                : 'The live weather fetch returned no output',
              timeout ? 504 : 502,
              {
                python: PYTHON_BIN,
                script: LIVE_WEATHER_SCRIPT,
                stderr: String(stderr || '').slice(0, 2000),
                exit_code: error ? error.code : null,
              },
            ),
          )
          return
        }
        let payload
        try {
          payload = JSON.parse(output)
        } catch (err) {
          reject(
            predictorError(
              'WEATHER_FETCHER_INVALID_JSON',
              'The live weather fetch returned invalid JSON',
              502,
              {
                python: PYTHON_BIN,
                script: LIVE_WEATHER_SCRIPT,
                parse_error: err.message,
                stderr: String(stderr || '').slice(0, 2000),
                stdout_head: output.slice(0, 1000),
              },
            ),
          )
          return
        }
        resolve(payload)
      },
    )
  })
}

async function getLiveWeather(district, { force = false } = {}) {
  const key = district ? `weather:district:${district}` : 'weather:all'
  const now = Date.now()
  const cached = liveCache.get(key)
  if (!force && cached && now - cached.at < LIVE_PREDICTIONS_TTL_MS) {
    return { payload: cached.payload, cache: 'hit', age_ms: now - cached.at }
  }
  if (liveInFlight.has(key)) {
    return { payload: await liveInFlight.get(key), cache: 'coalesced', age_ms: 0 }
  }
  const promise = runWeatherBridge(district)
    .then((payload) => {
      if (payload && (payload.status === 'ok' || payload.status === 'partial') && payload.data) {
        liveCache.set(key, { at: Date.now(), payload })
      }
      return payload
    })
    .finally(() => {
      liveInFlight.delete(key)
    })
  liveInFlight.set(key, promise)
  return { payload: await promise, cache: 'miss', age_ms: 0 }
}

function mapLiveWeatherErrorStatus(payload) {
  const code = payload && payload.error && payload.error.code
  if (payload && payload.status === 'invalid_district') return 404
  if (payload && payload.status === 'error') return 502
  if (code === 'INVALID_DISTRICT') return 404
  return 200
}

async function handleLiveWeather(req, res, url, districtName) {
  let resolved = null
  if (districtName) {
    resolved = findDistrict(districtName)
    if (!resolved) {
      send(res, 404, {
        source: 'live',
        provider: 'Open-Meteo Forecast API',
        timezone: 'Asia/Kolkata',
        status: 'invalid_district',
        generated_at: nowInKolkata(),
        error: {
          code: 'INVALID_DISTRICT',
          message: `Unknown district: ${districtName}`,
          details: { district: districtName },
        },
      })
      return
    }
  }
  const force = url.searchParams.get('refresh') === '1'
  try {
    const { payload, cache, age_ms } = await getLiveWeather(
      resolved ? resolved.name : null,
      { force },
    )
    const status = mapLiveWeatherErrorStatus(payload)
    send(res, status, payload, {
      'X-Weather-Cache': cache,
      'X-Weather-Cache-Age-Ms': String(age_ms || 0),
      'X-Weather-Source': 'live',
      'X-Weather-Provider': 'Open-Meteo',
    })
  } catch (err) {
    send(res, err.status || 502, {
      source: 'live',
      provider: 'Open-Meteo Forecast API',
      timezone: 'Asia/Kolkata',
      status: 'error',
      generated_at: nowInKolkata(),
      error: {
        code: err.code || 'LIVE_WEATHER_FAILED',
        message: err.message || 'Live weather fetch failed',
        details: err.details || {},
      },
    })
  }
}

function readPredictionHistory() {
  if (!fs.existsSync(PREDICTION_HISTORY_PATH)) return []
  const raw = fs.readFileSync(PREDICTION_HISTORY_PATH, 'utf8')
  if (!raw.trim()) return []
  const parsed = JSON.parse(raw)
  return Array.isArray(parsed) ? parsed : []
}

function appendPredictionHistory(payload) {
  const entry = {
    generated_at: payload.generated_at,
    target_date: payload.predictions && payload.predictions[0] && payload.predictions[0].target_date,
    status: payload.status,
    model: payload.model
      ? {
          name: payload.model.name,
          version: payload.model.version,
          trained_at: payload.model.trained_at,
        }
      : null,
    weather_source: payload.weather_source
      ? {
          provider: payload.weather_source.provider,
          input_data_timestamp: payload.weather_source.input_data_timestamp,
        }
      : null,
    predictions: payload.predictions.map((item) => ({
      district: item.district,
      region: item.region,
      target_date: item.target_date,
      prediction_generated_at: item.prediction_generated_at,
      rain_expected: item.rain_expected,
      rain_probability: item.rain_probability,
      rain_probability_pct: item.rain_probability_pct,
      decision_threshold: item.decision_threshold,
      temperature_min_c: item.temperature_min_c,
      temperature_max_c: item.temperature_max_c,
      provider_forecast: item.provider_forecast,
      input_data_timestamp: item.input_data_timestamp,
      warnings: item.warnings || [],
    })),
    warnings: payload.warnings || [],
  }
  historyWriteQueue = historyWriteQueue.catch(() => {}).then(async () => {
    const history = readPredictionHistory()
    const duplicate =
      history[0] &&
      history[0].generated_at === entry.generated_at &&
      (history[0].predictions || []).length === entry.predictions.length &&
      history[0].predictions[0] &&
      entry.predictions[0] &&
      history[0].predictions[0].district === entry.predictions[0].district
    if (duplicate) return
    history.unshift(entry)
    const limited = history.slice(0, MAX_PREDICTION_HISTORY)
    await fs.promises.mkdir(path.dirname(PREDICTION_HISTORY_PATH), { recursive: true })
    const tempPath = `${PREDICTION_HISTORY_PATH}.tmp`
    await fs.promises.writeFile(tempPath, JSON.stringify(limited, null, 2), 'utf8')
    await fs.promises.rename(tempPath, PREDICTION_HISTORY_PATH)
  })
  return historyWriteQueue
}

async function getPredictionHistory(district, limit) {
  const history = readPredictionHistory()
  const rows = []
  for (const snapshot of history) {
    for (const prediction of snapshot.predictions || []) {
      if (district && prediction.district.toLowerCase() !== district.toLowerCase()) continue
      rows.push({
        ...prediction,
        history_generated_at: snapshot.generated_at,
        model: snapshot.model,
        weather_source: snapshot.weather_source,
      })
    }
  }
  rows.sort((a, b) =>
    String(b.prediction_generated_at || b.history_generated_at || '').localeCompare(
      String(a.prediction_generated_at || a.history_generated_at || ''),
    ),
  )
  return {
    source: 'file',
    data: rows.slice(0, limit),
    snapshots: history.length,
    total_rows: rows.length,
    ...(history.length === 0
      ? { message: 'No live predictions have been recorded yet.' }
      : {}),
  }
}

function mapLiveErrorStatus(payload) {
  const code = payload && payload.error && payload.error.code
  if (payload && payload.status === 'model_unavailable') return 503
  if (payload && payload.status === 'invalid_district') return 404
  if (payload && payload.status === 'live_weather_unavailable') return 502
  if (code === 'MODEL_UNAVAILABLE' || code === 'MODEL_FEATURE_MISMATCH') return 503
  if (code === 'INVALID_DISTRICT') return 404
  return 200
}

async function handleLivePredictions(req, res, url, districtName) {
  let resolved = null
  if (districtName) {
    resolved = findDistrict(districtName)
    if (!resolved) {
      send(res, 404, {
        source: 'live',
        status: 'invalid_district',
        error: {
          code: 'INVALID_DISTRICT',
          message: `Unknown district: ${districtName}`,
          details: { district: districtName },
        },
      })
      return
    }
  }
  const force = url.searchParams.get('refresh') === '1'
  try {
    const { payload, cache, age_ms } = await getLivePredictions(
      resolved ? resolved.name : null,
      { force },
    )
    const status = mapLiveErrorStatus(payload)
    send(res, status, payload, {
      'X-Prediction-Cache': cache,
      'X-Prediction-Cache-Age-Ms': String(age_ms || 0),
      'X-Prediction-Source': 'live',
      'X-Weather-Provider': 'Open-Meteo',
    })
  } catch (err) {
    send(res, err.status || 502, {
      source: 'live',
      status: 'error',
      generated_at: new Date().toISOString(),
      error: {
        code: err.code || 'LIVE_PREDICTION_FAILED',
        message: err.message || 'Live prediction failed',
        details: err.details || {},
      },
    })
  }
}

async function handlePredictionHistory(res, url) {
  const district = url.searchParams.get('district')
  if (district && !findDistrict(district)) {
    send(res, 404, {
      source: 'file',
      error: { code: 'INVALID_DISTRICT', message: `Unknown district: ${district}` },
    })
    return
  }
  const requestedLimit = Number(url.searchParams.get('limit') || 100)
  const limit = Math.max(1, Math.min(Number.isFinite(requestedLimit) ? requestedLimit : 100, 500))
  try {
    const result = await getPredictionHistory(district || null, limit)
    send(res, 200, result)
  } catch (err) {
    send(res, 500, {
      source: 'file',
      error: {
        code: 'PREDICTION_HISTORY_UNREADABLE',
        message: err.message || 'Prediction history could not be read',
        details: { path: PREDICTION_HISTORY_PATH },
      },
    })
  }
}

function handleModelInfo(res) {
  try {
    const info = modelInfo()
    send(res, info.available ? 200 : 503, info)
  } catch (err) {
    send(res, 500, {
      source: 'joblib',
      available: false,
      error: {
        code: 'MODEL_INFO_UNREADABLE',
        message: err.message || 'Model manifest could not be read',
        details: { manifest_path: MODEL_MANIFEST_PATH },
      },
    })
  }
}

function route(req, res, url) {
  const { pathname, searchParams } = url

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    })
    res.end()
    return Promise.resolve()
  }

  if (req.method !== 'GET') {
    send(res, 405, { error: 'Method not allowed' })
    return Promise.resolve()
  }

  if (pathname === '/api/weather/live') {
    return handleLiveWeather(req, res, url, null)
  }

  const liveWeatherMatch = pathname.match(/^\/api\/weather\/live\/([^/]+)$/)
  if (liveWeatherMatch) {
    let districtName
    try {
      districtName = decodeURIComponent(liveWeatherMatch[1])
    } catch (err) {
      send(res, 400, { error: 'Bad district path encoding' })
      return Promise.resolve()
    }
    return handleLiveWeather(req, res, url, districtName)
  }

  if (pathname === '/api/predictions/live') {
    return handleLivePredictions(req, res, url, null)
  }

  const liveMatch = pathname.match(/^\/api\/predictions\/live\/([^/]+)$/)
  if (liveMatch) {
    let districtName
    try {
      districtName = decodeURIComponent(liveMatch[1])
    } catch (err) {
      send(res, 400, { error: 'Bad district path encoding' })
      return Promise.resolve()
    }
    return handleLivePredictions(req, res, url, districtName)
  }

  if (pathname === '/api/predictions/history') {
    return handlePredictionHistory(res, url)
  }

  if (pathname === '/api/predictions/model-info') {
    handleModelInfo(res)
    return Promise.resolve()
  }

  const district = searchParams.get('district') || 'Chennai'
  const resolved = findDistrict(district)

  switch (pathname) {
    case '/':
    case '/api':
    case '/api/health':
      send(res, 200, {
        ok: true,
        service: 'TN Weather AI API',
        districts: DISTRICTS.length,
        regions: REGIONS,
        dataset: DATASET_PATH.split(/[\\/]/).pop(),
        datasetColumns: COLUMNS,
        liveWeather: Boolean(process.env.OPENWEATHER_API_KEY),
        livePredictions: liveModelStatus(),
        model: model.getMetrics(),
      })
      return Promise.resolve()

    case '/api/districts':
      send(res, 200, { source: 'model', data: DISTRICTS })
      return Promise.resolve()

    case '/api/weather/current': {
      if (!resolved) {
        send(res, 404, { error: `Unknown district: ${district}` })
        return Promise.resolve()
      }
      return model.getCurrentWeather(resolved.name).then((result) => {
        send(res, 200, result)
      })
    }

    case '/api/predictions/rainfall': {
      if (!resolved) {
        send(res, 404, { error: `Unknown district: ${district}` })
        return Promise.resolve()
      }
      send(res, 200, { source: 'model', data: model.getRainPrediction(resolved.name) })
      return Promise.resolve()
    }

    case '/api/predictions/temperature': {
      if (!resolved) {
        send(res, 404, { error: `Unknown district: ${district}` })
        return Promise.resolve()
      }
      send(res, 200, { source: 'model', data: model.getTemperaturePrediction(resolved.name) })
      return Promise.resolve()
    }

    case '/api/history': {
      if (!resolved) {
        send(res, 404, { error: `Unknown district: ${district}` })
        return Promise.resolve()
      }
      const metric = searchParams.get('metric') || 'rainfall'
      send(res, 200, { source: 'model', data: model.getHistory(resolved.name, metric) })
      return Promise.resolve()
    }

    case '/api/summary': {
      if (!resolved) {
        send(res, 404, { error: `Unknown district: ${district}` })
        return Promise.resolve()
      }
      send(res, 200, { source: 'model', data: model.getSummary(resolved.name) })
      return Promise.resolve()
    }

    case '/api/compare': {
      const names = parseDistrictsParam(searchParams.get('districts'))
      if (names.length === 0) {
        send(res, 400, { error: 'Pass ?districts=Chennai,Madurai,...' })
        return Promise.resolve()
      }
      send(res, 200, {
        source: 'model',
        data: names.map((name) => model.getSummary(name)),
      })
      return Promise.resolve()
    }

    case '/api/overview': {
      handleOverview(res)
      return Promise.resolve()
    }

    case '/api/metrics':
      send(res, 200, { source: 'model', data: model.getMetrics() })
      return Promise.resolve()

    default:
      send(res, 404, { error: 'Not found' })
      return Promise.resolve()
  }
}

function handleOverview(res) {
  const data = DISTRICTS.map((d) => model.getSummary(d.name))
  send(res, 200, { source: 'model', data })
}

const server = http.createServer((req, res) => {
  let url
  try {
    url = new URL(req.url, `http://${req.headers.host || 'localhost'}`)
  } catch (err) {
    send(res, 400, { error: 'Bad request' })
    return
  }

  route(req, res, url).catch((err) => {
    console.error('[api] error:', err)
    if (!res.headersSent) send(res, 500, { error: err.message || 'Internal error' })
    else res.end()
  })
})

// Warm the model so the first request is fast.
model.getModel()
console.log(`[api] dataset ready - ${model.getMetrics().samples} training rows`)

startModelWorker()
  .then((info) => {
    console.log(
      `[api] live model worker READY pid=${modelWorker.child ? modelWorker.child.pid : 'n/a'} ` +
        `model=${info && info.model ? info.model.name : 'unknown'}`,
    )
  })
  .catch((err) => {
    console.error(`[api] live model worker NOT READY: ${err.message}`)
  })

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    stopModelWorker()
    process.exit(0)
  })
}
process.on('exit', stopModelWorker)

server.listen(PORT, HOST, () => {
  const live = liveModelStatus()
  console.log(`[api] TN Weather AI API listening on http://localhost:${PORT}`)
  console.log(
    `[api] ${DISTRICTS.length} districts | live weather ${
      process.env.OPENWEATHER_API_KEY ? 'ON' : 'OFF (demo fallback)'
    }`,
  )
  console.log(
    `[api] live prediction models ${live.ready ? 'READY' : 'NOT READY'} | ` +
      `worker ${live.worker ? live.worker.state : 'unknown'} | python ${live.python}`,
  )
})
