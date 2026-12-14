/**
 * Gemeinsame Buchungsregeln für Frontend (Vite/React) und Edge Functions (Deno).
 * Bewusst ohne Imports, damit beide Laufzeitumgebungen die Datei direkt nutzen können.
 * Alle Datumswerte sind ISO-Strings im Format YYYY-MM-DD; end ist inklusive.
 */

export type BookingMode = 'day' | 'week'

export interface DateRange {
  start: string
  end: string
}

export interface EquipmentSelection {
  equipmentId: string
  quantity: number
}

export interface BookingRequest {
  spaceId: string
  startDate: string
  endDate: string
  notes?: string
  equipment?: EquipmentSelection[]
  /** Einzelner Sitzplatz in einem Raum (1 … Kapazität). Fehlt er, wird der ganze Platz/Raum gebucht. */
  seatNumber?: number | null
}

export const MAX_BOOKING_DAYS = 91
export const MAX_ADVANCE_DAYS = 365
export const MAX_NOTES_LENGTH = 500
export const MAX_EQUIPMENT_ITEMS = 10
export const MAX_EQUIPMENT_QUANTITY = 10
export const MAX_SEATS = 50

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DAY_MS = 24 * 60 * 60 * 1000

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return false
  const d = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value
}

export function parseIsoDate(value: string): Date {
  return new Date(`${value}T00:00:00Z`)
}

export function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function addDays(iso: string, days: number): string {
  return toIsoDate(new Date(parseIsoDate(iso).getTime() + days * DAY_MS))
}

/** Anzahl Tage inklusive Start- und Endtag. */
export function countDays(range: DateRange): number {
  return Math.round((parseIsoDate(range.end).getTime() - parseIsoDate(range.start).getTime()) / DAY_MS) + 1
}

/** Berechnet den Zeitraum für eine tage- oder wochenweise Buchung. */
export function buildRange(start: string, mode: BookingMode, count: number): DateRange {
  // Ungültiges Startdatum (z. B. leeres Eingabefeld während der Eingabe) nicht hochrechnen.
  if (!isIsoDate(start)) return { start, end: start }
  const days = mode === 'week' ? count * 7 : count
  return { start, end: addDays(start, days - 1) }
}

export function rangesOverlap(a: DateRange, b: DateRange): boolean {
  return a.start <= b.end && b.start <= a.end
}

export interface OccupiedRange extends DateRange {
  spaceId: string
  /** Belegter Sitzplatz. null/fehlend = ganzer Platz belegt (Buchung des ganzen Raums oder Sperrzeit). */
  seatNumber?: number | null
}

/** Räume mit mehreren Plätzen lassen sich ganz oder platzweise buchen, Einzeltische nur ganz. */
export function supportsSeatBooking(space: { type: string; capacity: number }): boolean {
  return space.type !== 'DESK' && space.capacity > 1
}

/** Ganzer Platz/Raum frei: keine einzige überschneidende Belegung (auch kein einzelner Sitzplatz). */
export function isSpaceAvailable(spaceId: string, range: DateRange, occupied: OccupiedRange[]): boolean {
  return !occupied.some((o) => o.spaceId === spaceId && rangesOverlap(o, range))
}

/** Einzelner Sitzplatz frei: weder der ganze Raum noch genau dieser Platz ist belegt. */
export function isSeatAvailable(spaceId: string, seatNumber: number, range: DateRange, occupied: OccupiedRange[]): boolean {
  return !occupied.some(
    (o) => o.spaceId === spaceId && rangesOverlap(o, range) && (o.seatNumber == null || o.seatNumber === seatNumber),
  )
}

/** Nummern der belegten Sitzplätze (1 … capacity) eines Raums im Zeitraum. */
export function busySeats(space: { id: string; capacity: number }, range: DateRange, occupied: OccupiedRange[]): number[] {
  const seats: number[] = []
  for (let seat = 1; seat <= space.capacity; seat++) {
    if (!isSeatAvailable(space.id, seat, range, occupied)) seats.push(seat)
  }
  return seats
}

/**
 * Prüft eine Buchungsanfrage. Gibt eine Liste deutscher Fehlermeldungen zurück (leer = gültig).
 * `today` ist injizierbar, damit Tests deterministisch sind.
 */
export function validateBookingRequest(input: unknown, today: string = toIsoDate(new Date())): string[] {
  const errors: string[] = []
  if (typeof input !== 'object' || input === null) return ['Ungültige Anfrage.']
  const req = input as Record<string, unknown>

  if (typeof req.spaceId !== 'string' || !UUID.test(req.spaceId)) {
    errors.push('Bitte einen gültigen Arbeitsplatz wählen.')
  }
  if (!isIsoDate(req.startDate)) errors.push('Startdatum ist ungültig.')
  if (!isIsoDate(req.endDate)) errors.push('Enddatum ist ungültig.')

  if (isIsoDate(req.startDate) && isIsoDate(req.endDate)) {
    const range = { start: req.startDate, end: req.endDate }
    if (range.end < range.start) {
      errors.push('Das Enddatum darf nicht vor dem Startdatum liegen.')
    } else if (countDays(range) > MAX_BOOKING_DAYS) {
      errors.push(`Eine Buchung darf höchstens ${MAX_BOOKING_DAYS} Tage umfassen.`)
    }
    if (range.start < today) errors.push('Buchungen in der Vergangenheit sind nicht möglich.')
    if (range.start > addDays(today, MAX_ADVANCE_DAYS)) {
      errors.push(`Buchungen sind höchstens ${MAX_ADVANCE_DAYS} Tage im Voraus möglich.`)
    }
  }

  if (req.notes !== undefined && req.notes !== null) {
    if (typeof req.notes !== 'string') errors.push('Notiz ist ungültig.')
    else if (req.notes.length > MAX_NOTES_LENGTH) {
      errors.push(`Die Notiz darf höchstens ${MAX_NOTES_LENGTH} Zeichen lang sein.`)
    }
  }
  if (req.equipment !== undefined && req.equipment !== null) {
    errors.push(...validateEquipment(req.equipment))
  }
  if (req.seatNumber !== undefined && req.seatNumber !== null) {
    if (!Number.isInteger(req.seatNumber) || (req.seatNumber as number) < 1 || (req.seatNumber as number) > MAX_SEATS) {
      errors.push('Der gewählte Sitzplatz ist ungültig.')
    }
  }
  return errors
}

function validateEquipment(value: unknown): string[] {
  if (!Array.isArray(value)) return ['Equipment-Auswahl ist ungültig.']
  if (value.length > MAX_EQUIPMENT_ITEMS) return [`Höchstens ${MAX_EQUIPMENT_ITEMS} Equipment-Positionen möglich.`]
  const seen = new Set<string>()
  for (const item of value) {
    const e = item as Record<string, unknown> | null
    if (typeof e !== 'object' || e === null || typeof e.equipmentId !== 'string' || !UUID.test(e.equipmentId)) {
      return ['Equipment-Auswahl ist ungültig.']
    }
    if (!Number.isInteger(e.quantity) || (e.quantity as number) < 1 || (e.quantity as number) > MAX_EQUIPMENT_QUANTITY) {
      return [`Equipment-Menge muss zwischen 1 und ${MAX_EQUIPMENT_QUANTITY} liegen.`]
    }
    if (seen.has(e.equipmentId)) return ['Equipment wurde doppelt ausgewählt.']
    seen.add(e.equipmentId)
  }
  return []
}
