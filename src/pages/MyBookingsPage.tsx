import { useCallback, useEffect, useState } from 'react'
import { useApi } from '../context/ApiContext'
import { formatEquipment, formatRange, formatSpace } from '../lib/format'
import { BOOKING_STATUS_LABELS, type Booking } from '../types'

export function MyBookingsPage({ today }: { today: string }) {
  const api = useApi()
  const [bookings, setBookings] = useState<Booking[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => api.listMyBookings().then(setBookings, (e: Error) => setError(e.message)), [api])
  useEffect(() => {
    void load()
  }, [load])

  async function cancel(id: string) {
    setError(null)
    try {
      await api.cancelBooking(id)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Stornierung fehlgeschlagen.')
    }
  }

  return (
    <section>
      <h1>Meine Buchungen</h1>
      {error && <p role="alert">{error}</p>}
      {bookings === null ? (
        <p>Lädt …</p>
      ) : bookings.length === 0 ? (
        <p>Du hast noch keine Buchungen.</p>
      ) : (
        <ul className="list">
          {bookings.map((b) => (
            <li key={b.id} className="list-item">
              <div>
                <strong>{formatSpace(b.space?.name ?? 'Arbeitsplatz', b.seatNumber)}</strong>
                <div className="muted">{formatRange(b.startDate, b.endDate)}</div>
                {b.equipment.length > 0 && <div className="muted">Equipment: {formatEquipment(b.equipment)}</div>}
              </div>
              <span className={`badge badge-${b.status.toLowerCase()}`}>{BOOKING_STATUS_LABELS[b.status]}</span>
              {b.status !== 'CANCELLED' && b.startDate > today && (
                <button type="button" className="button button-secondary" onClick={() => void cancel(b.id)}>
                  Stornieren
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
