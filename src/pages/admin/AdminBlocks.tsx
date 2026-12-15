import { useState, type FormEvent } from 'react'
import { errorMessage, formatRange } from '../../lib/format'
import { useApiData } from '../../lib/hooks'
import type { AvailabilityBlock, Space } from '../../types'

const EMPTY = { spaceId: '', startDate: '', endDate: '', reason: '' }

/** Sperrzeiten pflegen (Wartung, Events …). Gesperrte Zeiträume sind nicht buchbar. */
export function AdminBlocks() {
  const { api, data, error, setError, reload } = useApiData(
    (api) => Promise.all([api.listAllSpaces(), api.listAvailabilityBlocks()]),
    [[], []] as [Space[], AvailabilityBlock[]],
  )
  const [spaces, blocks] = data
  const [form, setForm] = useState(EMPTY)

  async function create(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!form.spaceId || !form.startDate || !form.endDate) return setError('Bitte Platz und Zeitraum angeben.')
    try {
      await api.createAvailabilityBlock({ ...form, reason: form.reason || null })
      setForm(EMPTY)
      await reload()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const spaceName = (id: string) => spaces.find((s) => s.id === id)?.name ?? id

  return (
    <div className="stack">
      <form className="form form-inline" onSubmit={create} aria-label="Sperrzeit anlegen">
        <label>
          Platz
          <select value={form.spaceId} onChange={(e) => setForm({ ...form, spaceId: e.target.value })}>
            <option value="">Bitte wählen</option>
            {spaces.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Von
          <input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
        </label>
        <label>
          Bis
          <input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
        </label>
        <label className="grow">
          Grund
          <input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
        </label>
        <button type="submit" className="button">
          Sperren
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      <ul className="list">
        {blocks.map((b) => (
          <li key={b.id} className="list-item">
            <div>
              <strong>{spaceName(b.spaceId)}</strong>
              <div className="muted">
                {formatRange(b.startDate, b.endDate)}
                {b.reason && ` · ${b.reason}`}
              </div>
            </div>
            <button
              type="button"
              className="button button-secondary"
              onClick={() => void api.deleteAvailabilityBlock(b.id).then(reload)}
            >
              Aufheben
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
