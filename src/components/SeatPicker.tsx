import { cx } from '../lib/format'
import { Legend } from './Legend'

interface Props {
  capacity: number
  /** Im Zeitraum belegte Plätze. */
  busy: number[]
  /** Gewählter Platz; null = ganzer Raum. */
  seat: number | null
  onChange(seat: number | null): void
}

/** Auswahl „ganzer Raum“ oder „einzelner Platz“ mit Sitzplan (zwei Reihen um einen Tisch). */
export function SeatPicker({ capacity, busy, seat, onChange }: Props) {
  const seatNumbers = Array.from({ length: capacity }, (_, i) => i + 1)
  const half = Math.ceil(capacity / 2)
  const [front, back] = [seatNumbers.slice(0, half), seatNumbers.slice(half)]
  const freeSeats = capacity - busy.length

  function seatRow(row: number[]) {
    if (row.length === 0) return null
    return (
      <div className="seat-row">
        {row.map((n) => {
          const isBusy = busy.includes(n)
          return (
            <button
              key={n}
              type="button"
              className={cx('seat', isBusy ? 'busy' : seat === n ? 'selected' : seat === null && 'included')}
              disabled={isBusy}
              aria-pressed={seat === n}
              aria-label={`Platz ${n}${isBusy ? ' (belegt)' : ''}`}
              onClick={() => onChange(n)}
            >
              {n}
            </button>
          )
        })}
      </div>
    )
  }

  return (
    <fieldset className="booking-panel seat-choice">
      <legend className="panel-title">Was möchtest du buchen?</legend>
      <div className="option-cards">
        <label className={cx('option-card', seat === null && 'selected')}>
          <input type="radio" name="seat-mode" checked={seat === null} onChange={() => onChange(null)} />
          <span>
            <strong>Ganzen Raum</strong> <span className="muted">(bis {capacity} Personen)</span>
            {busy.length > 0 && <span className="option-note"> · im Zeitraum nicht komplett frei</span>}
          </span>
        </label>
        <label className={cx('option-card', seat !== null && 'selected')}>
          <input
            type="radio"
            name="seat-mode"
            checked={seat !== null}
            onChange={() => onChange(seatNumbers.find((n) => !busy.includes(n)) ?? 1)}
          />
          <span>
            <strong>Einzelnen Platz</strong>{' '}
            <span className="muted">
              · {freeSeats} von {capacity} frei
            </span>
          </span>
        </label>
      </div>
      <div className="seat-map" role="group" aria-label="Sitzplan">
        {seatRow(front)}
        {back.length > 0 && (
          <div className="seat-table" aria-hidden="true">
            Tisch
          </div>
        )}
        {seatRow(back)}
      </div>
      <Legend items={[['free', 'frei'], ['range', 'deine Wahl'], ['busy', 'belegt']]} />
    </fieldset>
  )
}
