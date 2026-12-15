import { isIsoDate } from './booking-rules'

const dateFormat = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' })

export function formatDate(iso: string): string {
  if (!isIsoDate(iso)) return '–'
  return dateFormat.format(new Date(`${iso}T00:00:00Z`))
}

const weekdayFormat = new Intl.DateTimeFormat('de-DE', { weekday: 'long', timeZone: 'UTC' })

/** "2027-03-02" → "Dienstag" */
export function formatWeekday(iso: string): string {
  if (!isIsoDate(iso)) return ''
  return weekdayFormat.format(new Date(`${iso}T00:00:00Z`))
}

export function formatRange(start: string, end: string): string {
  return start === end ? formatDate(start) : `${formatDate(start)} – ${formatDate(end)}`
}

/** "Meetingraum Alster, Platz 3" bzw. nur der Name, wenn der ganze Raum gebucht ist. */
export function formatSpace(name: string, seatNumber: number | null | undefined): string {
  return seatNumber ? `${name}, Platz ${seatNumber}` : name
}

export function formatEquipment(items: { name: string; quantity: number }[]): string {
  return items.map((e) => (e.quantity > 1 ? `${e.quantity}× ${e.name}` : e.name)).join(', ')
}

/** Meldung eines abgefangenen Fehlers für die Anzeige. */
export function errorMessage(err: unknown, fallback = 'Fehler'): string {
  return err instanceof Error ? err.message : fallback
}

/** Verbindet CSS-Klassen und lässt leere Werte weg: cx('a', ok && 'b') → "a b". */
export function cx(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ')
}
