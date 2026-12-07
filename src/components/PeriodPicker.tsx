import type { BookingMode } from '../lib/booking-rules'
import type { Period } from '../lib/period'

interface Props {
  value: Period
  onChange(value: Period): void
  minDate: string
}

/** Auswahl des Buchungszeitraums: Startdatum + Anzahl Tage oder Wochen. */
export function PeriodPicker({ value, onChange, minDate }: Props) {
  return (
    <fieldset className="period">
      <legend className="sr-only">Zeitraum</legend>
      <label>
        Ab
        <input
          type="date"
          value={value.start}
          min={minDate}
          required
          onChange={(e) => onChange({ ...value, start: e.target.value })}
        />
      </label>
      <label>
        Dauer
        <input
          type="number"
          min={1}
          max={value.mode === 'week' ? 13 : 91}
          value={value.count}
          required
          onChange={(e) => onChange({ ...value, count: Math.max(1, Number(e.target.value) || 1) })}
        />
      </label>
      <label>
        Einheit
        <select value={value.mode} onChange={(e) => onChange({ ...value, mode: e.target.value as BookingMode })}>
          <option value="day">Tag(e)</option>
          <option value="week">Woche(n)</option>
        </select>
      </label>
    </fieldset>
  )
}
