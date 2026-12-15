import type { ReactNode } from 'react'
import type { DateRange } from '../lib/booking-rules'
import { formatDate, formatEquipment, formatWeekday } from '../lib/format'

interface Props {
  spaceName: string
  /** Zeile unter dem Namen, z. B. „Platz 3“; fehlt sie, wird nichts angezeigt. */
  subtitle?: string
  /** null = noch kein gültiges Startdatum. */
  range: DateRange | null
  days: number
  equipment: { name: string; quantity: number }[]
  /** Unterer Teil: Notiz, Fehler und Absenden-Button. */
  children: ReactNode
}

/** Zusammenfassung der Buchung als „Ticket“ rechts neben dem Formular. */
export function BookingTicket({ spaceName, subtitle, range, days, equipment, children }: Props) {
  return (
    <aside className="ticket" aria-label="Deine Buchung">
      <div className="ticket-top" aria-live="polite">
        <span className="ticket-kicker">Dein Ticket</span>
        <strong className="ticket-title">{spaceName}</strong>
        {subtitle && <span className="ticket-sub">{subtitle}</span>}
        {range ? (
          <>
            <div className="ticket-dates">
              {days === 1 ? (
                <TicketDate label="Datum" day={range.start} />
              ) : (
                <>
                  <TicketDate label="Check-in" day={range.start} />
                  <TicketDate label="Check-out" day={range.end} />
                </>
              )}
            </div>
            <p className="ticket-line">
              Dauer: <strong>{days} {days === 1 ? 'Tag' : 'Tage'}</strong>
            </p>
          </>
        ) : (
          <p className="ticket-line">Bitte ein Startdatum wählen.</p>
        )}
        {equipment.length > 0 && (
          <p className="ticket-line">
            Equipment: <strong>{formatEquipment(equipment)}</strong>
          </p>
        )}
      </div>
      <div className="ticket-perforation" aria-hidden="true" />
      <div className="ticket-bottom">{children}</div>
    </aside>
  )
}

function TicketDate({ label, day }: { label: string; day: string }) {
  return (
    <div>
      <span className="ticket-label">{label}</span>
      <strong>{formatDate(day)}</strong>
      <span className="muted">{formatWeekday(day)}</span>
    </div>
  )
}
