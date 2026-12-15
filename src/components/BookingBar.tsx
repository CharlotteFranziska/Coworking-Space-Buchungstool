import type { BookingMode } from '../lib/booking-rules'
import type { Period } from '../lib/period'

interface Props {
  period: Period
  onChange(period: Period): void
  today: string
  maxDate: string
  /** Freie Plätze im Zeitraum; null = Startdatum noch ungültig. */
  freeSeats: number | null
  capacity: number
  /** Raum mit einzeln buchbaren Plätzen (sonst nur frei/belegt). */
  seatBooking: boolean
}

/** Leiste oben im Buchungsformular: Startdatum, Dauer und Verfügbarkeit auf einen Blick. */
export function BookingBar({ period, onChange, today, maxDate, freeSeats, capacity, seatBooking }: Props) {
  const one = period.count === 1
  return (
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
          onChange={(e) => onChange({ ...period, start: e.target.value })}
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
            onChange={(e) => onChange({ ...period, count: Math.max(1, Number(e.target.value) || 1) })}
          />
          <select
            aria-label="Einheit"
            value={period.mode}
            onChange={(e) => onChange({ ...period, mode: e.target.value as BookingMode })}
          >
            <option value="day">{one ? 'Tag' : 'Tage'}</option>
            <option value="week">{one ? 'Woche' : 'Wochen'}</option>
          </select>
        </div>
      </div>
      <div className="bar-field" aria-live="polite">
        <span className="bar-label">Verfügbar</span>
        {freeSeats === null ? (
          <span className="bar-value muted">Startdatum wählen</span>
        ) : seatBooking ? (
          <span className={`bar-value ${freeSeats > 0 ? 'is-free' : 'is-busy'}`}>
            {freeSeats} von {capacity} Plätzen frei
          </span>
        ) : (
          <span className={`bar-value ${freeSeats === capacity ? 'is-free' : 'is-busy'}`}>
            {freeSeats === capacity ? 'Im Zeitraum frei' : 'Im Zeitraum belegt'}
          </span>
        )}
      </div>
    </fieldset>
  )
}
