import { useEffect, useState } from 'react'
import { PeriodPicker } from '../components/PeriodPicker'
import { periodToQuery, type Period } from '../lib/period'
import { SpaceCard } from '../components/SpaceCard'
import { useApi } from '../context/ApiContext'
import { buildRange, isIsoDate, isSpaceAvailable, type OccupiedRange } from '../lib/booking-rules'
import { formatRange } from '../lib/format'
import { SPACE_TYPE_LABELS, type Space, type SpaceType } from '../types'

export function SpacesPage({ today }: { today: string }) {
  const api = useApi()
  const [period, setPeriod] = useState<Period>({ start: today, mode: 'day', count: 1 })
  const [typeFilter, setTypeFilter] = useState<SpaceType | 'ALL'>('ALL')
  const [spaces, setSpaces] = useState<Space[]>([])
  const [occupied, setOccupied] = useState<OccupiedRange[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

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

  const visible = spaces.filter((s) => typeFilter === 'ALL' || s.type === typeFilter)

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
      <p className="muted">Verfügbarkeit für {formatRange(range.start, range.end)}</p>

      {error && <p role="alert">{error}</p>}
      {loading && spaces.length === 0 ? (
        <p>Lädt …</p>
      ) : (
        <div className="grid">
          {visible.map((space) => (
            <SpaceCard
              key={space.id}
              space={space}
              available={isSpaceAvailable(space.id, range, occupied)}
              bookingQuery={periodToQuery(period)}
            />
          ))}
        </div>
      )}
    </section>
  )
}
