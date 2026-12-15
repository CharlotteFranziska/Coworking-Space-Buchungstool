import { errorMessage, formatEquipment, formatRange, formatSpace } from '../../lib/format'
import { useApiData } from '../../lib/hooks'
import { BOOKING_STATUS_LABELS, type Booking } from '../../types'

// TODO: Buchungen ändern (Zeitraum/Platz verschieben), Filter nach Datum/Platz, Export.
export function AdminBookings() {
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
