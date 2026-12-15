import { useState, type FormEvent } from 'react'
import { useApiData } from '../context'
import { errorMessage, formatEquipment, formatRange, formatSpace } from '../lib/format'
import {
  BOOKING_STATUS_LABELS,
  SPACE_TYPE_LABELS,
  type AvailabilityBlock,
  type Booking,
  type Equipment,
  type Space,
  type SpaceType,
} from '../types'

const TABS = {
  bookings: 'Buchungen',
  spaces: 'Plätze & Räume',
  equipment: 'Equipment',
  blocks: 'Verfügbarkeiten',
} as const

type Tab = keyof typeof TABS

export function AdminPage() {
  const [tab, setTab] = useState<Tab>('bookings')
  return (
    <section>
      <h1>Admin-Bereich</h1>
      <div className="tabs" role="tablist">
        {(Object.keys(TABS) as Tab[]).map((key) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>
            {TABS[key]}
          </button>
        ))}
      </div>
      {tab === 'bookings' && <AdminBookings />}
      {tab === 'spaces' && <AdminSpaces />}
      {tab === 'equipment' && <AdminEquipment />}
      {tab === 'blocks' && <AdminBlocks />}
    </section>
  )
}

// ----- Buchungen -----

// TODO: Buchungen ändern (Zeitraum/Platz verschieben), Filter nach Datum/Platz, Export.
function AdminBookings() {
  const { api, data: bookings, error, setError, reload } = useApiData((api) => api.listAllBookings(), [] as Booking[])

  async function cancel(id: string) {
    try {
      await api.cancelBooking(id)
      await reload()
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  if (error) return <p role="alert">{error}</p>
  if (bookings.length === 0) return <p>Noch keine Buchungen vorhanden.</p>

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Platz</th>
            <th>Zeitraum</th>
            <th>Equipment</th>
            <th>Kunde</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {bookings.map((b) => (
            <tr key={b.id}>
              <td>{b.space && formatSpace(b.space.name, b.seatNumber)}</td>
              <td>{formatRange(b.startDate, b.endDate)}</td>
              <td>{formatEquipment(b.equipment) || '–'}</td>
              <td>{b.userEmail ?? b.userId}</td>
              <td>{BOOKING_STATUS_LABELS[b.status]}</td>
              <td>
                {b.status !== 'CANCELLED' && (
                  <button type="button" className="button button-secondary" onClick={() => void cancel(b.id)}>
                    Stornieren
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ----- Plätze & Räume -----

const EMPTY_SPACE = { name: '', type: 'DESK' as SpaceType, description: '', capacity: 1, location: '' }

function AdminSpaces() {
  const { api, data: spaces, error, setError, reload } = useApiData((api) => api.listAllSpaces(), [] as Space[])
  const [form, setForm] = useState(EMPTY_SPACE)
  const field = <K extends keyof typeof EMPTY_SPACE>(key: K, value: (typeof EMPTY_SPACE)[K]) => setForm({ ...form, [key]: value })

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
      setForm(EMPTY_SPACE)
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
            {Object.entries(SPACE_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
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

// ----- Equipment -----

const EMPTY_EQUIPMENT = { name: '', description: '', totalQuantity: 1 }

/** Equipment anlegen, Bestand ändern und deaktivieren. */
function AdminEquipment() {
  const { api, data: items, error, setError, reload } = useApiData((api) => api.listAllEquipment(), [] as Equipment[])
  const [form, setForm] = useState(EMPTY_EQUIPMENT)

  async function save(item: Omit<Equipment, 'id'> & { id?: string }) {
    setError(null)
    try {
      await api.saveEquipment(item)
      await reload()
      return true
    } catch (err) {
      setError(errorMessage(err))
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
    if (ok) setForm(EMPTY_EQUIPMENT)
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

// ----- Verfügbarkeiten (Sperrzeiten) -----

const EMPTY_BLOCK = { spaceId: '', startDate: '', endDate: '', reason: '' }

/** Sperrzeiten pflegen (Wartung, Events …). Gesperrte Zeiträume sind nicht buchbar. */
function AdminBlocks() {
  const { api, data, error, setError, reload } = useApiData(
    (api) => Promise.all([api.listAllSpaces(), api.listAvailabilityBlocks()]),
    [[], []] as [Space[], AvailabilityBlock[]],
  )
  const [spaces, blocks] = data
  const [form, setForm] = useState(EMPTY_BLOCK)

  async function create(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!form.spaceId || !form.startDate || !form.endDate) return setError('Bitte Platz und Zeitraum angeben.')
    try {
      await api.createAvailabilityBlock({ ...form, reason: form.reason || null })
      setForm(EMPTY_BLOCK)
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
