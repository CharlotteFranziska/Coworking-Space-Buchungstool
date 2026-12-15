import { useState, type FormEvent } from 'react'
import { SpaceTypeOptions } from '../../components/SpaceTypeOptions'
import { useApiData } from '../../lib/hooks'
import { errorMessage } from '../../lib/format'
import { SPACE_TYPE_LABELS, type Space, type SpaceType } from '../../types'

const EMPTY = { name: '', type: 'DESK' as SpaceType, description: '', capacity: 1, location: '' }

export function AdminSpaces() {
  const { api, data: spaces, error, setError, reload } = useApiData((api) => api.listAllSpaces(), [] as Space[])
  const [form, setForm] = useState(EMPTY)
  const field = <K extends keyof typeof EMPTY>(key: K, value: (typeof EMPTY)[K]) => setForm({ ...form, [key]: value })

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
      await reload()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  async function toggleActive(space: Space) {
    await api.saveSpace({ ...space, isActive: !space.isActive })
    await reload()
  }

  return (
    <div className="stack">
      <form className="form form-inline" onSubmit={create} aria-label="Neuen Platz anlegen">
        <label>
          Name
          <input value={form.name} onChange={(e) => field('name', e.target.value)} />
        </label>
        <label>
          Typ
          <select value={form.type} onChange={(e) => field('type', e.target.value as SpaceType)}>
            <SpaceTypeOptions />
          </select>
        </label>
        <label>
          Kapazität
          <input type="number" min={1} value={form.capacity} onChange={(e) => field('capacity', Number(e.target.value))} />
        </label>
        <label>
          Ort
          <input value={form.location} placeholder="z. B. 2. OG" onChange={(e) => field('location', e.target.value)} />
        </label>
        <label className="grow">
          Beschreibung
          <input value={form.description} onChange={(e) => field('description', e.target.value)} />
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
