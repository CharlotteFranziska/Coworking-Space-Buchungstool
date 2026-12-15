import { useEffect, useState, type FormEvent } from 'react'
import {
  addDays,
  buildRange,
  busySeats,
  countDays,
  isIsoDate,
  MAX_ADVANCE_DAYS,
  supportsSeatBooking,
  validateBookingRequest,
  type BookingMode,
  type EquipmentSelection,
  type OccupiedRange,
} from '../lib/booking-rules'
import { eachDay, lastDayOfMonth } from '../lib/calendar'
import { formatDate, formatEquipment, formatWeekday } from '../lib/format'
import type { Period } from '../lib/period'
import type { CreateBookingInput, EquipmentAvailability } from '../services/api'
import type { Equipment, Space } from '../types'
import { BookingCalendar, type DayStatus } from './BookingCalendar'
import { EquipmentPicker } from './EquipmentPicker'

const PRESETS: { label: string; mode: BookingMode; count: number }[] = [
  { label: '1 Tag', mode: 'day', count: 1 },
  { label: '3 Tage', mode: 'day', count: 3 },
  { label: '1 Woche', mode: 'week', count: 1 },
  { label: '2 Wochen', mode: 'week', count: 2 },
]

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
    if (!hasValidStart || !getOccupiedRanges) return
    let cancelled = false
    getOccupiedRanges(range.start, range.end).then(
      (o) => !cancelled && setOccupied(o),
      () => !cancelled && setOccupied([]),
    )
    return () => {
      cancelled = true
    }
  }, [getOccupiedRanges, hasValidStart, range.start, range.end])

  // Belegung des im Kalender angezeigten Monats
  const [calendarMonth, setCalendarMonth] = useState<string | null>(null)
  const [monthOccupied, setMonthOccupied] = useState<OccupiedRange[]>([])
  useEffect(() => {
    if (!calendarMonth || !getOccupiedRanges) return
    let cancelled = false
    getOccupiedRanges(calendarMonth, lastDayOfMonth(calendarMonth)).then(
      (o) => !cancelled && setMonthOccupied(o),
      () => !cancelled && setMonthOccupied([]),
    )
    return () => {
      cancelled = true
    }
  }, [getOccupiedRanges, calendarMonth])

  const dayStatus: Record<string, DayStatus> = {}
  if (calendarMonth) {
    for (const day of eachDay(calendarMonth, lastDayOfMonth(calendarMonth))) {
      const count = busySeats(space, { start: day, end: day }, monthOccupied).length
      if (count >= space.capacity) dayStatus[day] = 'busy'
      else if (count > 0) dayStatus[day] = 'partial'
    }
  }

  const busy = hasValidStart ? busySeats(space, range, occupied) : []
  const freeSeats = space.capacity - busy.length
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

  function choosePreset(mode: BookingMode, count: number) {
    setPeriod({ ...period, mode, count })
  }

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
    if (seatBooking && seat === null && busy.length > 0) {
      validation.push('Der Raum ist im Zeitraum teilweise belegt. Bitte einen einzelnen Platz wählen.')
    }
    if (!seatBooking && busy.length > 0) validation.push('Der Platz ist im Zeitraum bereits belegt.')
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

  const half = Math.ceil(seatNumbers.length / 2)
  const seatRows = [seatNumbers.slice(0, half), seatNumbers.slice(half)]
  const maxDate = addDays(today, MAX_ADVANCE_DAYS)

  function renderSeatRow(row: number[]) {
    if (row.length === 0) return null
    return (
      <div className="seat-row">
        {row.map((n) => {
          const isBusy = busy.includes(n)
          const classes = ['seat']
          if (isBusy) classes.push('busy')
          else if (seat === n) classes.push('selected')
          else if (seat === null) classes.push('included')
          return (
            <button
              key={n}
              type="button"
              className={classes.join(' ')}
              disabled={isBusy}
              aria-pressed={seat === n}
              aria-label={`Platz ${n}${isBusy ? ' (belegt)' : ''}`}
              onClick={() => setSeat(n)}
            >
              {n}
            </button>
          )
        })}
      </div>
    )
  }

  return (
    <form className="booking-form" onSubmit={handleSubmit} noValidate aria-label="Buchungsformular">
      <fieldset className="booking-bar">
        <legend className="sr-only">Zeitraum</legend>
        <label className="bar-field">
          <span className="bar-label">Ab</span>
          <input
            type="date"
            value={period.start}
            min={today}
            max={maxDate}
            required
            onChange={(e) => setPeriod({ ...period, start: e.target.value })}
          />
        </label>
        <div className="bar-field">
          <span className="bar-label" aria-hidden="true">
            Dauer
          </span>
          <div className="bar-duration">
            <input
              type="number"
              aria-label="Dauer"
              min={1}
              max={period.mode === 'week' ? 13 : 91}
              value={period.count}
              required
              onChange={(e) => setPeriod({ ...period, count: Math.max(1, Number(e.target.value) || 1) })}
            />
            <select
              aria-label="Einheit"
              value={period.mode}
              onChange={(e) => setPeriod({ ...period, mode: e.target.value as BookingMode })}
            >
              <option value="day">{period.count === 1 ? 'Tag' : 'Tage'}</option>
              <option value="week">{period.count === 1 ? 'Woche' : 'Wochen'}</option>
            </select>
          </div>
        </div>
        <div className="bar-field" aria-live="polite">
          <span className="bar-label">Verfügbar</span>
          {!hasValidStart ? (
            <span className="bar-value muted">Startdatum wählen</span>
          ) : seatBooking ? (
            <span className={`bar-value ${freeSeats > 0 ? 'is-free' : 'is-busy'}`}>
              {freeSeats} von {space.capacity} Plätzen frei
            </span>
          ) : (
            <span className={`bar-value ${busy.length === 0 ? 'is-free' : 'is-busy'}`}>
              {busy.length === 0 ? 'Im Zeitraum frei' : 'Im Zeitraum belegt'}
            </span>
          )}
        </div>
      </fieldset>

      <div className="booking-layout">
        <div className="booking-main">
          <section className="booking-panel" aria-labelledby="when-title">
            <div>
              <h2 id="when-title" className="panel-title">
                Wann brauchst du den Platz?
              </h2>
              <p className="muted panel-hint">Wähle den ersten Tag im Kalender und dann die Dauer.</p>
            </div>
            <div className="chips" role="group" aria-label="Schnellauswahl Dauer">
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className="chip"
                  aria-pressed={period.mode === p.mode && period.count === p.count}
                  onClick={() => choosePreset(p.mode, p.count)}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <BookingCalendar
              start={range.start}
              end={range.end}
              minDate={today}
              maxDate={maxDate}
              dayStatus={dayStatus}
              onSelect={(day) => setPeriod({ ...period, start: day })}
              onMonthChange={getOccupiedRanges ? setCalendarMonth : undefined}
            />
          </section>

          {seatBooking && (
            <fieldset className="booking-panel seat-choice">
              <legend className="panel-title">Was möchtest du buchen?</legend>
              <div className="option-cards">
                <label className={`option-card${seat === null ? ' selected' : ''}`}>
                  <input type="radio" name="seat-mode" checked={seat === null} onChange={() => chooseMode('room')} />
                  <span>
                    <strong>Ganzen Raum</strong> <span className="muted">(bis {space.capacity} Personen)</span>
                    {busy.length > 0 && <span className="option-note"> · im Zeitraum nicht komplett frei</span>}
                  </span>
                </label>
                <label className={`option-card${seat !== null ? ' selected' : ''}`}>
                  <input type="radio" name="seat-mode" checked={seat !== null} onChange={() => chooseMode('seat')} />
                  <span>
                    <strong>Einzelnen Platz</strong>{' '}
                    <span className="muted">
                      · {freeSeats} von {space.capacity} frei
                    </span>
                  </span>
                </label>
              </div>
              <div className="seat-map" role="group" aria-label="Sitzplan">
                {renderSeatRow(seatRows[0])}
                {seatRows[1].length > 0 && (
                  <div className="seat-table" aria-hidden="true">
                    Tisch
                  </div>
                )}
                {renderSeatRow(seatRows[1])}
              </div>
              <div className="calendar-legend">
                <span>
                  <span className="legend-swatch swatch-free" />
                  frei
                </span>
                <span>
                  <span className="legend-swatch swatch-range" />
                  deine Wahl
                </span>
                <span>
                  <span className="legend-swatch swatch-busy" />
                  belegt
                </span>
              </div>
            </fieldset>
          )}

          <EquipmentPicker equipment={equipment} availability={availability} value={quantities} onChange={setQuantities} />
        </div>

        <aside className="ticket" aria-label="Deine Buchung">
          <div className="ticket-top" aria-live="polite">
            <span className="ticket-kicker">Dein Ticket</span>
            <strong className="ticket-title">{space.name}</strong>
            {seatBooking && <span className="ticket-sub">{seat === null ? 'Ganzer Raum' : `Platz ${seat}`}</span>}
            {hasValidStart ? (
              <>
                <div className="ticket-dates">
                  {days === 1 ? (
                    <div>
                      <span className="ticket-label">Datum</span>
                      <strong>{formatDate(range.start)}</strong>
                      <span className="muted">{formatWeekday(range.start)}</span>
                    </div>
                  ) : (
                    <>
                      <div>
                        <span className="ticket-label">Check-in</span>
                        <strong>{formatDate(range.start)}</strong>
                        <span className="muted">{formatWeekday(range.start)}</span>
                      </div>
                      <div>
                        <span className="ticket-label">Check-out</span>
                        <strong>{formatDate(range.end)}</strong>
                        <span className="muted">{formatWeekday(range.end)}</span>
                      </div>
                    </>
                  )}
                </div>
                <p className="ticket-line">
                  Dauer: <strong>{days} {days === 1 ? 'Tag' : 'Tage'}</strong>
                </p>
              </>
            ) : (
              <p className="ticket-line">Bitte ein Startdatum wählen.</p>
            )}
            {selectedItems.length > 0 && (
              <p className="ticket-line">
                Equipment: <strong>{formatEquipment(selectedItems)}</strong>
              </p>
            )}
          </div>
          <div className="ticket-perforation" aria-hidden="true" />
          <div className="ticket-bottom">
            <label>
              Notiz (optional)
              <textarea
                value={notes}
                maxLength={500}
                rows={2}
                placeholder="z. B. Ankunft gegen 10 Uhr"
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
            {errors.length > 0 && (
              <ul className="errors" role="alert">
                {errors.map((msg) => (
                  <li key={msg}>{msg}</li>
                ))}
              </ul>
            )}
            <button type="submit" className="button ticket-submit" disabled={submitting}>
              {submitting ? 'Wird gebucht …' : 'Verbindlich buchen'}
            </button>
            <p className="muted ticket-hint">Die Bestätigung kommt zusätzlich per E-Mail.</p>
          </div>
        </aside>
      </div>
    </form>
  )
}
