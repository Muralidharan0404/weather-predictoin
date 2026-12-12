import { useCallback, useEffect, useRef, useState } from 'react'
import {
  fetchLivePrediction,
  fetchLivePredictions,
  fetchModelInfo,
  fetchPredictionHistory,
} from '../api/client'

const EMPTY_STATE = {
  data: null,
  error: null,
  loading: true,
  refreshing: false,
}

function useRequestState() {
  const [state, setState] = useState(EMPTY_STATE)
  const requestId = useRef(0)
  return { state, setState, requestId }
}

export function useLivePredictions() {
  const { state, setState, requestId } = useRequestState()

  const load = useCallback(
    async ({ refresh = false } = {}) => {
      const id = ++requestId.current
      setState((prev) => ({
        ...prev,
        loading: prev.data === null && !refresh,
        refreshing: refresh,
        error: null,
      }))
      try {
        const data = await fetchLivePredictions({ refresh })
        if (id === requestId.current) {
          setState({ data, error: null, loading: false, refreshing: false })
        }
      } catch (error) {
        if (id === requestId.current) {
          setState((prev) => ({
            ...prev,
            error,
            loading: false,
            refreshing: false,
          }))
        }
      }
    },
    [requestId, setState],
  )

  useEffect(() => {
    load()
    return () => {
      requestId.current += 1
    }
  }, [load, requestId])

  return { ...state, reload: load }
}

export function useLivePrediction(district) {
  const { state, setState, requestId } = useRequestState()

  const load = useCallback(
    async ({ refresh = false } = {}) => {
      if (!district) return
      const id = ++requestId.current
      setState((prev) => ({
        ...prev,
        loading: prev.data === null && !refresh,
        refreshing: refresh,
        error: null,
      }))
      try {
        const data = await fetchLivePrediction(district, { refresh })
        if (id === requestId.current) {
          setState({ data, error: null, loading: false, refreshing: false })
        }
      } catch (error) {
        if (id === requestId.current) {
          setState((prev) => ({
            ...prev,
            error,
            loading: false,
            refreshing: false,
          }))
        }
      }
    },
    [district, requestId, setState],
  )

  useEffect(() => {
    setState(EMPTY_STATE)
    load()
    return () => {
      requestId.current += 1
    }
  }, [district, load, requestId, setState])

  return { ...state, reload: load }
}

export function usePredictionHistory({ district = null, limit = 200 } = {}) {
  const { state, setState, requestId } = useRequestState()

  const load = useCallback(async () => {
    const id = ++requestId.current
    setState((prev) => ({ ...prev, loading: prev.data === null, error: null }))
    try {
      const data = await fetchPredictionHistory({ district, limit })
      if (id === requestId.current) {
        setState({ data, error: null, loading: false, refreshing: false })
      }
    } catch (error) {
      if (id === requestId.current) {
        setState((prev) => ({
          ...prev,
          error,
          loading: false,
          refreshing: false,
        }))
      }
    }
  }, [district, limit, requestId, setState])

  useEffect(() => {
    load()
    return () => {
      requestId.current += 1
    }
  }, [load, requestId])

  return { ...state, reload: load }
}

export function useModelInfo() {
  const { state, setState, requestId } = useRequestState()

  const load = useCallback(async () => {
    const id = ++requestId.current
    setState((prev) => ({ ...prev, loading: prev.data === null, error: null }))
    try {
      const data = await fetchModelInfo()
      if (id === requestId.current) {
        setState({ data, error: null, loading: false, refreshing: false })
      }
    } catch (error) {
      if (id === requestId.current) {
        setState((prev) => ({
          ...prev,
          error,
          loading: false,
          refreshing: false,
        }))
      }
    }
  }, [requestId, setState])

  useEffect(() => {
    load()
    return () => {
      requestId.current += 1
    }
  }, [load, requestId])

  return { ...state, reload: load }
}
