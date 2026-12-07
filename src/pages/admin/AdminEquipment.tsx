import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useApi } from '../../context/ApiContext'
import type { Equipment } from '../../types'

const EMPTY = { name: '', description: '', totalQuantity: 1 }

/** Equipment anlegen, Bestand ändern und deaktivieren. */
export function AdminEquipment() {
  const api = useApi()
  const [items, setItems] = useState<Equipment[]>([])
  const [form, setForm] = useState(EMPTY)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => api.listAllEquipment().then(setItems, (e: Error) => setError(e.message)), [api])
  useEffect(() => {
    void load()
  }, [load])

  async function save(item: Omit<Equipment, 'id'> & { id?: string }) {
    setError(null)
    try {
      await api.saveEquipment(item)
      await load()
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fehler')
      return false
    }
  }

  async function create(e: FormEvent) {
    e.preventDefault()
    if (!form.name.trim()) return setError('Bitte einen Namen angeben.')
    const ok = await save({
      name: form.name.trim(),
      description: form.description.trim() || null,
      totalQuantity: Math.max(0, form.totalQuantity),
      isActive: true,
    })
    if (ok) setForm(EMPTY)
  }

  return (
    <div className="stack">
      <form className="form form-inline" onSubmit={create} aria-label="Neues Equipment anlegen">
        <label>
          Name
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </label>
        <label>
          Stückzahl
          <input
            type="number"
            min={0}
            value={form.totalQuantity}
            onChange={(e) => setForm({ ...form, totalQuantity: Number(e.target.value) })}
          />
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
        {items.map((item) => (
          <li key={item.id} className="list-item">
            <div>
              <strong>{item.name}</strong>
              <div className="muted">
                {item.totalQuantity} Stück{item.isActive ? '' : ' · deaktiviert'}
              </div>
            </div>
            <label>
              Bestand
              <input
                type="number"
                min={0}
                aria-label={`Bestand ${item.name}`}
                defaultValue={item.totalQuantity}
                onBlur={(e) => {
                  const total = Math.max(0, Number(e.target.value) || 0)
                  if (total !== item.totalQuantity) void save({ ...item, totalQuantity: total })
                }}
              />
            </label>
            <button type="button" className="button button-secondary" onClick={() => void save({ ...item, isActive: !item.isActive })}>
              {item.isActive ? 'Deaktivieren' : 'Aktivieren'}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
