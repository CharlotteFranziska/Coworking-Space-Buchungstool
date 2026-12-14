import { Link } from 'react-router-dom'
import { supportsSeatBooking } from '../lib/booking-rules'
import { SPACE_TYPE_LABELS, type Space } from '../types'

interface Props {
  space: Space
  /** Ganzer Platz/Raum im Zeitraum frei. */
  available: boolean
  /** Belegte Sitzplätze im Zeitraum (nur Räume mit mehreren Plätzen). */
  busySeats?: number[]
  /** Im 3D-Plan angeklickter Sitzplatz. */
  selectedSeat?: number | null
  bookingQuery: string
}

export function SpaceCard({ space, available, busySeats = [], selectedSeat = null, bookingQuery }: Props) {
  const seats = supportsSeatBooking(space)
  const freeSeats = seats ? space.capacity - busySeats.length : 0
  const partial = !available && freeSeats > 0
  const bookUrl = (seat?: number) => `/buchen/${space.id}?${bookingQuery}${seat ? `&platz=${seat}` : ''}`
  const seatFree = selectedSeat !== null && !busySeats.includes(selectedSeat)

  return (
    <article className="card" aria-labelledby={`space-${space.id}`}>
      <div className="card-head">
        <h3 id={`space-${space.id}`}>{space.name}</h3>
        <span className={`badge ${available ? 'badge-free' : partial ? 'badge-pending' : 'badge-busy'}`}>
          {available ? 'Verfügbar' : partial ? `${freeSeats} von ${space.capacity} Plätzen frei` : 'Belegt'}
        </span>
      </div>
      <p className="muted">
        {SPACE_TYPE_LABELS[space.type]} · bis {space.capacity} {space.capacity === 1 ? 'Person' : 'Personen'}
        {space.location && ` · ${space.location}`}
      </p>
      {space.description && <p>{space.description}</p>}
      {seats && selectedSeat !== null && (
        <p>
          <strong>Platz {selectedSeat}</strong> {seatFree ? 'ist frei.' : 'ist im Zeitraum belegt.'}
        </p>
      )}
      <div className="card-foot">
        {seats && selectedSeat !== null && seatFree && (
          <Link className={available ? 'button button-secondary' : 'button'} to={bookUrl(selectedSeat)}>
            Platz {selectedSeat} buchen
          </Link>
        )}
        {available ? (
          <Link className="button" to={bookUrl()}>
            {seats ? 'Ganzen Raum buchen' : 'Buchen'}
          </Link>
        ) : partial ? (
          selectedSeat === null && (
            <Link className="button" to={bookUrl()}>
              Platz buchen
            </Link>
          )
        ) : (
          <span className="button button-disabled" aria-disabled="true">
            Nicht verfügbar
          </span>
        )}
      </div>
    </article>
  )
}
