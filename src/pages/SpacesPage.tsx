import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { FloorPlanView } from '../components/floorplan/FloorPlanView'
import { SpaceCard } from '../components/SpaceCard'
import { useApi } from '../context'
import { buildRange, busySeats, isIsoDate, isSpaceAvailable, supportsSeatBooking, type BookingMode, type OccupiedRange } from '../lib/booking-rules'
import { formatRange } from '../lib/format'
import { periodToQuery, type Period } from '../lib/dates'
import { SPACE_TYPE_LABELS, type Space, type SpaceType } from '../types'

export function SpacesPage({ today }: { today: string }) {
  const api = useApi()
  const [period, setPeriod] = useState<Period>({ start: today, mode: 'day', count: 1 })
  const [typeFilter, setTypeFilter] = useState<SpaceType | 'ALL'>('ALL')
  const [spaces, setSpaces] = useState<Space[]>([])
  const [occupied, setOccupied] = useState<OccupiedRange[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [params, setParams] = useSearchParams()
  // Der 3D-Plan ist die Standardansicht, die Liste gibt es über ?ansicht=liste.
  const view = params.get('ansicht') === 'liste' ? 'liste' : '3d'

  const range = buildRange(period.start, period.mode, period.count)

  useEffect(() => {
    api.listSpaces().then(setSpaces, (e: Error) => setError(e.message))
  }, [api])

  useEffect(() => {
    if (!isIsoDate(range.start)) return
    let cancelled = false
    setLoading(true)
    api
      .getOccupiedRanges(range.start, range.end)
      .then((r) => !cancelled && setOccupied(r))
      .catch((e: Error) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [api, range.start, range.end])

  const isVisible = (s: Space) => typeFilter === 'ALL' || s.type === typeFilter
  const visible = spaces.filter(isVisible)
  const visibleIds = new Set(visible.map((s) => s.id))
  const available = (s: Space) => isSpaceAvailable(s.id, range, occupied)
  const busy = (s: Space) => (supportsSeatBooking(s) ? busySeats(s, range, occupied) : [])
  const bookingQuery = periodToQuery(period)

  function setView(next: 'liste' | '3d') {
    const p = new URLSearchParams(params)
    if (next === 'liste') p.set('ansicht', 'liste')
    else p.delete('ansicht')
    setParams(p, { replace: true })
  }

  return (
    <section>
      <h1>Arbeitsplätze &amp; Räume</h1>
      <div className="toolbar">
        <PeriodPicker value={period} onChange={setPeriod} minDate={today} />
        <label>
          Typ
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as SpaceType | 'ALL')}>
            <option value="ALL">Alle</option>
            {Object.entries(SPACE_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="view-switch">
        <p className="muted">Verfügbarkeit für {formatRange(range.start, range.end)}</p>
        <div className="tabs" role="group" aria-label="Ansicht">
          <button type="button" aria-pressed={view === '3d'} onClick={() => setView('3d')}>
            3D-Plan
          </button>
          <button type="button" aria-pressed={view === 'liste'} onClick={() => setView('liste')}>
            Liste
          </button>
        </div>
      </div>

      {error && <p role="alert">{error}</p>}
      {loading && spaces.length === 0 ? (
        <p>Lädt …</p>
      ) : view === '3d' ? (
        <FloorPlanView
          spaces={spaces}
          isVisible={(id) => visibleIds.has(id)}
          isAvailable={(id) => isSpaceAvailable(id, range, occupied)}
          busySeats={Object.fromEntries(spaces.map((s) => [s.id, busy(s)]))}
          bookingQuery={bookingQuery}
        />
      ) : (
        <div className="grid">
          {visible.map((space) => (
            <SpaceCard
              key={space.id}
              space={space}
              available={available(space)}
              busySeats={busy(space)}
              bookingQuery={bookingQuery}
            />
          ))}
        </div>
      )}
    </section>
  )
}

interface PeriodPickerProps {
  value: Period
  onChange(value: Period): void
  minDate: string
}

/** Auswahl des Buchungszeitraums: Startdatum + Anzahl Tage oder Wochen. */
function PeriodPicker({ value, onChange, minDate }: PeriodPickerProps) {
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
