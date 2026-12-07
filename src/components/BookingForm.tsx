import { useEffect, useState, type FormEvent } from 'react'
import { buildRange, countDays, isIsoDate, validateBookingRequest, type EquipmentSelection } from '../lib/booking-rules'
import { formatEquipment, formatRange } from '../lib/format'
import type { Period } from '../lib/period'
import type { CreateBookingInput, EquipmentAvailability } from '../services/api'
import type { Equipment, Space } from '../types'
import { EquipmentPicker } from './EquipmentPicker'
import { PeriodPicker } from './PeriodPicker'

interface Props {
  space: Space
  equipment: Equipment[]
  initialPeriod: Period
  today: string
  getEquipmentAvailability(start: string, end: string): Promise<EquipmentAvailability>
  onSubmit(input: CreateBookingInput): Promise<void>
}

export function BookingForm({ space, equipment, initialPeriod, today, getEquipmentAvailability, onSubmit }: Props) {
  const [period, setPeriod] = useState<Period>(initialPeriod)
  const [notes, setNotes] = useState('')
  const [quantities, setQuantities] = useState<Record<string, number>>({})
  const [availability, setAvailability] = useState<EquipmentAvailability | undefined>(undefined)
  const [errors, setErrors] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)

  const range = buildRange(period.start, period.mode, period.count)
  const hasValidStart = isIsoDate(range.start)
  const days = hasValidStart ? countDays(range) : 0

  useEffect(() => {
    if (!hasValidStart || equipment.length === 0) return
    let cancelled = false
    getEquipmentAvailability(range.start, range.end).then(
      (a) => !cancelled && setAvailability(a),
      () => !cancelled && setAvailability(undefined),
    )
    return () => {
      cancelled = true
    }
  }, [getEquipmentAvailability, equipment.length, hasValidStart, range.start, range.end])

  const selection: EquipmentSelection[] = Object.entries(quantities)
    .filter(([, quantity]) => quantity > 0)
    .map(([equipmentId, quantity]) => ({ equipmentId, quantity }))
  const selectedItems = selection.map((s) => ({
    name: equipment.find((e) => e.id === s.equipmentId)?.name ?? '',
    quantity: s.quantity,
  }))

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const input: CreateBookingInput = {
      spaceId: space.id,
      startDate: range.start,
      endDate: range.end,
      notes: notes || undefined,
      equipment: selection.length > 0 ? selection : undefined,
    }
    // Clientseitige Prüfung nur für schnelles Feedback – die verbindliche Prüfung erfolgt serverseitig.
    const validation = validateBookingRequest(input, today)
    if (availability) {
      for (const s of selection) {
        if (s.quantity > (availability[s.equipmentId] ?? 0)) {
          validation.push('Das gewählte Equipment ist im Zeitraum nicht ausreichend verfügbar.')
          break
        }
      }
    }
    setErrors(validation)
    if (validation.length > 0) return

    setSubmitting(true)
    try {
      await onSubmit(input)
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Buchung fehlgeschlagen.'])
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit} noValidate aria-label="Buchungsformular">
      <PeriodPicker value={period} onChange={setPeriod} minDate={today} />
      <EquipmentPicker equipment={equipment} availability={availability} value={quantities} onChange={setQuantities} />
      <label>
        Notiz (optional)
        <textarea value={notes} maxLength={500} rows={3} onChange={(e) => setNotes(e.target.value)} />
      </label>

      <div className="summary" aria-live="polite">
        {hasValidStart ? (
          <p>
            Zeitraum: <strong>{formatRange(range.start, range.end)}</strong> ({days} {days === 1 ? 'Tag' : 'Tage'})
          </p>
        ) : (
          <p>Bitte ein Startdatum wählen.</p>
        )}
        {selectedItems.length > 0 && (
          <p>
            Equipment: <strong>{formatEquipment(selectedItems)}</strong>
          </p>
        )}
      </div>

      {errors.length > 0 && (
        <ul className="errors" role="alert">
          {errors.map((msg) => (
            <li key={msg}>{msg}</li>
          ))}
        </ul>
      )}

      <button type="submit" className="button" disabled={submitting}>
        {submitting ? 'Wird gebucht …' : 'Verbindlich buchen'}
      </button>
    </form>
  )
}
