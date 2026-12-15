import { errorMessage, formatEquipment, formatRange, formatSpace } from '../lib/format'
import { useApiData } from '../context'
import { BOOKING_STATUS_LABELS, type Booking } from '../types'

export function MyBookingsPage({ today }: { today: string }) {
  const { api, data: bookings, error, setError, reload } = useApiData<Booking[] | null>((api) => api.listMyBookings(), null)

  async function cancel(id: string) {
    setError(null)
    try {
      await api.cancelBooking(id)
      await reload()
    } catch (e) {
      setError(errorMessage(e, 'Stornierung fehlgeschlagen.'))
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
