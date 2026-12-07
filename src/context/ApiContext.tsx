import { createContext, useContext, type ReactNode } from 'react'
import type { BookingApi } from '../services/api'

const ApiContext = createContext<BookingApi | null>(null)

export function ApiProvider({ api, children }: { api: BookingApi; children: ReactNode }) {
  return <ApiContext.Provider value={api}>{children}</ApiContext.Provider>
}

export function useApi(): BookingApi {
  const api = useContext(ApiContext)
  if (!api) throw new Error('useApi muss innerhalb von <ApiProvider> verwendet werden.')
  return api
}
