import { addDays, parseIsoDate, type BookingMode } from './booking-rules'

// ----- Kalender (Monate und Tage als ISO-Strings) -----

/** "2027-03-17" → "2027-03-01" */
export function monthOf(day: string): string {
  return `${day.slice(0, 7)}-01`
}

/** Erster Tag des Monats, der `delta` Monate vor bzw. nach `firstDay` liegt. */
export function shiftMonth(firstDay: string, delta: number): string {
  const d = parseIsoDate(firstDay)
  d.setUTCMonth(d.getUTCMonth() + delta)
  return d.toISOString().slice(0, 10)
}

export function lastDayOfMonth(firstDay: string): string {
  return addDays(shiftMonth(firstDay, 1), -1)
}

/** Alle Tage von start bis end (inklusive). */
export function eachDay(start: string, end: string): string[] {
  const days: string[] = []
  for (let d = start; d <= end; d = addDays(d, 1)) days.push(d)
  return days
}

// ----- Buchungszeitraum (Startdatum + Anzahl Tage/Wochen), auch als URL-Parameter -----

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
