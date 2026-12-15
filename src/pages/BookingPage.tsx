import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { BookingForm } from '../components/BookingForm'
import { useApi } from '../context/ApiContext'
import { formatEquipment, formatRange, formatSpace } from '../lib/format'
import { periodFromQuery } from '../lib/period'
import { getRecaptchaToken } from '../lib/recaptcha'
import { SPACE_TYPE_LABELS, type Booking, type Equipment, type Space } from '../types'

export function BookingPage({ today }: { today: string }) {
  const { spaceId = '' } = useParams()
  const [params] = useSearchParams()
  const api = useApi()
  const [space, setSpace] = useState<Space | null | undefined>(undefined)
  const [equipment, setEquipment] = useState<Equipment[]>([])
  const [confirmed, setConfirmed] = useState<Booking | null>(null)

  useEffect(() => {
    api.getSpace(spaceId).then(setSpace, () => setSpace(null))
    api.listEquipment().then(setEquipment, () => setEquipment([]))
  }, [api, spaceId])

  if (space === undefined) return <p>Lädt …</p>
  if (space === null) return <p role="alert">Dieser Arbeitsplatz existiert nicht.</p>

  if (confirmed) {
    return (
      <section className="confirmation" aria-labelledby="confirm-title">
        <h1 id="confirm-title">Buchung bestätigt</h1>
        <p>
          <strong>{formatSpace(space.name, confirmed.seatNumber)}</strong> ist für dich reserviert: {formatRange(confirmed.startDate, confirmed.endDate)}.
        </p>
        {confirmed.equipment.length > 0 && <p>Equipment: {formatEquipment(confirmed.equipment)}</p>}
        <p className="muted">Eine Bestätigung erhältst du zusätzlich per E-Mail.</p>
        <p>
          <Link to="/meine-buchungen">Zu meinen Buchungen</Link> · <Link to="/">Weitere Plätze ansehen</Link>
        </p>
      </section>
    )
  }

  return (
    <section className="booking-page">
      <header className="booking-hero">
        <Link to="/" className="hero-back">
          ← Alle Plätze
        </Link>
        <p className="hero-kicker">
          {[SPACE_TYPE_LABELS[space.type], space.location, space.capacity > 1 ? `bis ${space.capacity} Personen` : null]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <h1>{space.name} buchen</h1>
        {space.description && <p className="hero-text">{space.description}</p>}
      </header>
      <BookingForm
        space={space}
        equipment={equipment}
        today={today}
        initialPeriod={periodFromQuery(params, today)}
        initialSeat={Number(params.get('platz')) || null}
        getOccupiedRanges={api.getOccupiedRanges}
        getEquipmentAvailability={api.getEquipmentAvailability}
        onSubmit={async (input) => {
          const recaptchaToken = await getRecaptchaToken('booking')
          setConfirmed(await api.createBooking({ ...input, recaptchaToken }))
        }}
      />
    </section>
  )
}
