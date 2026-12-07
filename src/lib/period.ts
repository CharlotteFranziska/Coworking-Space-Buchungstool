import type { BookingMode } from './booking-rules'

export interface Period {
  start: string
  mode: BookingMode
  count: number
}

export function periodToQuery(p: Period): string {
  return new URLSearchParams({ start: p.start, mode: p.mode, count: String(p.count) }).toString()
}

export function periodFromQuery(params: URLSearchParams, fallbackStart: string): Period {
  const mode = params.get('mode') === 'week' ? 'week' : 'day'
  const count = Math.max(1, Number(params.get('count')) || 1)
  const start = params.get('start') || fallbackStart
  return { start, mode, count }
}
