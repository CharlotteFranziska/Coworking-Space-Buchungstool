import { useEffect, useState, type FormEvent } from 'react'
import {
  buildRange,
  busySeats,
  countDays,
  isIsoDate,
  supportsSeatBooking,
  validateBookingRequest,
  type EquipmentSelection,
  type OccupiedRange,
} from '../lib/booking-rules'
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
  /** Vorausgewählter Sitzplatz (z. B. aus dem 3D-Plan). */
  initialSeat?: number | null
  today: string
  getEquipmentAvailability(start: string, end: string): Promise<EquipmentAvailability>
  /** Für die Sitzplatzauswahl in Räumen; ohne diese Funktion wird keine Belegung angezeigt. */
  getOccupiedRanges?(start: string, end: string): Promise<OccupiedRange[]>
  onSubmit(input: CreateBookingInput): Promise<void>
}

export function BookingForm({
  space,
  equipment,
  initialPeriod,
  initialSeat = null,
  today,
  getEquipmentAvailability,
  getOccupiedRanges,
  onSubmit,
}: Props) {
  const seatBooking = supportsSeatBooking(space)
  const validInitialSeat = seatBooking && initialSeat !== null && initialSeat <= space.capacity ? initialSeat : null
  const [period, setPeriod] = useState<Period>(initialPeriod)
  // null = ganzer Raum
  const [seat, setSeat] = useState<number | null>(validInitialSeat)
  const [occupied, setOccupied] = useState<OccupiedRange[]>([])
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

  useEffect(() => {
    if (!seatBooking || !hasValidStart || !getOccupiedRanges) return
    let cancelled = false
    getOccupiedRanges(range.start, range.end).then(
      (o) => !cancelled && setOccupied(o),
      () => !cancelled && setOccupied([]),
    )
    return () => {
      cancelled = true
    }
  }, [getOccupiedRanges, seatBooking, hasValidStart, range.start, range.end])

  const busy = seatBooking && hasValidStart ? busySeats(space, range, occupied) : []
  const seatNumbers = Array.from({ length: seatBooking ? space.capacity : 0 }, (_, i) => i + 1)

  function chooseMode(mode: 'room' | 'seat') {
    if (mode === 'room') setSeat(null)
    else setSeat(seatNumbers.find((n) => !busy.includes(n)) ?? 1)
  }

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
      seatNumber: seat ?? undefined,
    }
    // Clientseitige Prüfung nur für schnelles Feedback – die verbindliche Prüfung erfolgt serverseitig.
    const validation = validateBookingRequest(input, today)
    if (seat !== null && busy.includes(seat)) validation.push('Dieser Sitzplatz ist im Zeitraum bereits belegt.')
    if (seat === null && busy.length > 0) {
      validation.push('Der Raum ist im Zeitraum teilweise belegt. Bitte einen einzelnen Platz wählen.')
    }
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
      {seatBooking && (
        <fieldset className="seat-choice">
          <legend>Was möchtest du buchen?</legend>
          <label className="radio">
            <input type="radio" name="seat-mode" checked={seat === null} onChange={() => chooseMode('room')} />
            Ganzen Raum (bis {space.capacity} Personen)
            {busy.length > 0 && <span className="muted"> · im Zeitraum nicht komplett frei</span>}
          </label>
          <label className="radio">
            <input type="radio" name="seat-mode" checked={seat !== null} onChange={() => chooseMode('seat')} />
            Einzelnen Platz
            <span className="muted">
              {' '}
              · {space.capacity - busy.length} von {space.capacity} frei
            </span>
          </label>
          {seat !== null && (
            <label>
              Platz
              <select value={seat} onChange={(e) => setSeat(Number(e.target.value))}>
                {seatNumbers.map((n) => (
                  <option key={n} value={n} disabled={busy.includes(n)}>
                    Platz {n}
                    {busy.includes(n) ? ' (belegt)' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
        </fieldset>
      )}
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
        {seatBooking && (
          <p>
            Gebucht wird: <strong>{seat === null ? 'der ganze Raum' : `Platz ${seat}`}</strong>
          </p>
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
