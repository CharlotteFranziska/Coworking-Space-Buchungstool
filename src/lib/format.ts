import { isIsoDate } from './booking-rules'

const dateFormat = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' })

export function formatDate(iso: string): string {
  if (!isIsoDate(iso)) return '–'
  return dateFormat.format(new Date(`${iso}T00:00:00Z`))
}

export function formatRange(start: string, end: string): string {
  return start === end ? formatDate(start) : `${formatDate(start)} – ${formatDate(end)}`
}

export function formatEquipment(items: { name: string; quantity: number }[]): string {
  return items.map((e) => (e.quantity > 1 ? `${e.quantity}× ${e.name}` : e.name)).join(', ')
}
