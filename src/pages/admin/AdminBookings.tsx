import { useCallback, useEffect, useState } from 'react'
import { useApi } from '../../context/ApiContext'
import { formatEquipment, formatRange, formatSpace } from '../../lib/format'
import { BOOKING_STATUS_LABELS, type Booking } from '../../types'

// TODO: Buchungen ändern (Zeitraum/Platz verschieben), Filter nach Datum/Platz, Export.
export function AdminBookings() {
  const api = useApi()
  const [bookings, setBookings] = useState<Booking[]>([])
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => api.listAllBookings().then(setBookings, (e: Error) => setError(e.message)), [api])
  useEffect(() => {
    void load()
  }, [load])

  async function cancel(id: string) {
    try {
      await api.cancelBooking(id)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fehler')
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
