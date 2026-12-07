import { Link } from 'react-router-dom'
import { SPACE_TYPE_LABELS, type Space } from '../types'

interface Props {
  space: Space
  available: boolean
  bookingQuery: string
}

export function SpaceCard({ space, available, bookingQuery }: Props) {
  return (
    <article className="card" aria-labelledby={`space-${space.id}`}>
      <div className="card-head">
        <h3 id={`space-${space.id}`}>{space.name}</h3>
        <span className={`badge ${available ? 'badge-free' : 'badge-busy'}`}>{available ? 'Verfügbar' : 'Belegt'}</span>
      </div>
      <p className="muted">
        {SPACE_TYPE_LABELS[space.type]} · bis {space.capacity} {space.capacity === 1 ? 'Person' : 'Personen'}
        {space.location && ` · ${space.location}`}
      </p>
      {space.description && <p>{space.description}</p>}
      <div className="card-foot">
        {available ? (
          <Link className="button" to={`/buchen/${space.id}?${bookingQuery}`}>
            Buchen
          </Link>
        ) : (
          <span className="button button-disabled" aria-disabled="true">
            Nicht verfügbar
          </span>
        )}
      </div>
    </article>
  )
}
