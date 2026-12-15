import { useCallback, useEffect, useState, type DependencyList } from 'react'
import { useApi } from '../context/ApiContext'
import type { BookingApi } from '../services/api'
import { errorMessage } from './format'

/**
 * Lädt einen Wert, sobald sich `deps` ändern. Antworten einer veralteten Anfrage werden verworfen.
 * Ohne `load` (null) bleibt der bisherige Wert stehen; bei einem Fehler gilt wieder `initial`.
 */
export function useAsync<T>(load: (() => Promise<T>) | null, deps: DependencyList, initial: T): T {
  const [value, setValue] = useState(initial)
  useEffect(() => {
    if (!load) return
    let cancelled = false
    load().then(
      (result) => !cancelled && setValue(result),
      () => !cancelled && setValue(initial),
    )
    return () => {
      cancelled = true
    }
    // load und initial sind bei jedem Render neu; maßgeblich sind die übergebenen deps.
  }, deps)
  return value
}

/** Lädt Daten über die API beim Öffnen der Seite und erneut bei `reload()`. Fehler landen in `error`. */
export function useApiData<T>(load: (api: BookingApi) => Promise<T>, initial: T) {
  const api = useApi()
  const [data, setData] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  // load ist bei jedem Render neu, hängt aber nur von der API ab.
  const reload = useCallback(() => load(api).then(setData, (e) => setError(errorMessage(e))), [api])
  useEffect(() => {
    void reload()
  }, [reload])
  return { api, data, error, setError, reload }
}
