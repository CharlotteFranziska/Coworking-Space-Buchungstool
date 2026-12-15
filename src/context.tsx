// Provider und zugehörige Hooks stehen bewusst in einer Datei (nur ein Hinweis für Hot Reload im Dev-Server).
/* eslint-disable react/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type DependencyList, type ReactNode } from 'react'
import { errorMessage } from './lib/format'
import type { BookingApi } from './services/api'
import type { AppUser } from './types'

// ----- Datenquelle (Supabase oder Mock) -----

const ApiContext = createContext<BookingApi | null>(null)

export function ApiProvider({ api, children }: { api: BookingApi; children: ReactNode }) {
  return <ApiContext.Provider value={api}>{children}</ApiContext.Provider>
}

export function useApi(): BookingApi {
  const api = useContext(ApiContext)
  if (!api) throw new Error('useApi muss innerhalb von <ApiProvider> verwendet werden.')
  return api
}

// ----- Login-Status -----

interface AuthState {
  user: AppUser | null
  loading: boolean
  signIn(email: string, password: string): Promise<void>
  signOut(): Promise<void>
  refresh(): Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const api = useApi()
  const [user, setUser] = useState<AppUser | null>(null)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    setUser(await api.getCurrentUser())
  }, [api])

  useEffect(() => {
    refresh().finally(() => setLoading(false))
  }, [refresh])

  const value = useMemo<AuthState>(
    () => ({
      user,
      loading,
      refresh,
      async signIn(email, password) {
        setUser(await api.signIn(email, password))
      },
      async signOut() {
        await api.signOut()
        setUser(null)
      },
    }),
    [api, user, loading, refresh],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth muss innerhalb von <AuthProvider> verwendet werden.')
  return ctx
}

// ----- Daten laden -----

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return value
}

/** Lädt Daten über die API beim Öffnen der Seite und erneut bei `reload()`. Fehler landen in `error`. */
export function useApiData<T>(load: (api: BookingApi) => Promise<T>, initial: T) {
  const api = useApi()
  const [data, setData] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  // load ist bei jedem Render neu, hängt aber nur von der API ab.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reload = useCallback(() => load(api).then(setData, (e) => setError(errorMessage(e))), [api])
  useEffect(() => {
    void reload()
  }, [reload])
  return { api, data, error, setError, reload }
}
