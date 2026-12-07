import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useApi } from '../../context/ApiContext'
import { SPACE_TYPE_LABELS, type Space, type SpaceType } from '../../types'

const EMPTY = { name: '', type: 'DESK' as SpaceType, description: '', capacity: 1, location: '' }

export function AdminSpaces() {
  const api = useApi()
  const [spaces, setSpaces] = useState<Space[]>([])
  const [form, setForm] = useState(EMPTY)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => api.listAllSpaces().then(setSpaces, (e: Error) => setError(e.message)), [api])
  useEffect(() => {
    void load()
  }, [load])

  async function create(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!form.name.trim()) return setError('Bitte einen Namen angeben.')
    try {
      await api.saveSpace({
        name: form.name.trim(),
        type: form.type,
        description: form.description.trim() || null,
        capacity: form.capacity,
        location: form.location.trim() || null,
        isActive: true,
      })
      setForm(EMPTY)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fehler')
    }
  }

  async function toggleActive(space: Space) {
    await api.saveSpace({ ...space, isActive: !space.isActive })
    await load()
  }

  return (
    <div className="stack">
      <form className="form form-inline" onSubmit={create} aria-label="Neuen Platz anlegen">
        <label>
          Name
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </label>
        <label>
          Typ
          <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as SpaceType })}>
            {Object.entries(SPACE_TYPE_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label>
          Kapazität
          <input type="number" min={1} value={form.capacity} onChange={(e) => setForm({ ...form, capacity: Number(e.target.value) })} />
        </label>
        <label>
          Ort
          <input value={form.location} placeholder="z. B. 2. OG" onChange={(e) => setForm({ ...form, location: e.target.value })} />
        </label>
        <label className="grow">
          Beschreibung
          <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </label>
        <button type="submit" className="button">
          Anlegen
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      <ul className="list">
        {spaces.map((s) => (
          <li key={s.id} className="list-item">
            <div>
              <strong>{s.name}</strong>
              <div className="muted">
                {SPACE_TYPE_LABELS[s.type]} · bis {s.capacity} Pers.{s.location && ` · ${s.location}`}
              </div>
            </div>
            <button type="button" className="button button-secondary" onClick={() => void toggleActive(s)}>
              {s.isActive ? 'Deaktivieren' : 'Aktivieren'}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
