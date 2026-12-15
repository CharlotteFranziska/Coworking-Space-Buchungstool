import { useEffect, useState } from 'react'
import { isIsoDate, parseIsoDate } from '../lib/booking-rules'
import { eachDay, lastDayOfMonth, monthOf, shiftMonth } from '../lib/calendar'

export type DayStatus = 'partial' | 'busy'

interface Props {
  /** Erster gebuchter Tag (YYYY-MM-DD). */
  start: string
  /** Letzter gebuchter Tag (inklusive). */
  end: string
  minDate: string
  maxDate?: string
  onSelect(day: string): void
  /** Belegung je Tag im angezeigten Monat; fehlt ein Tag, ist er frei. */
  dayStatus?: Record<string, DayStatus>
  /** Meldet den angezeigten Monat (erster Tag), z. B. um dessen Belegung zu laden. */
  onMonthChange?(firstDay: string): void
}

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
const monthTitle = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const dayLabel = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

/** Monatsansicht, in der der Starttag gewählt und der Buchungszeitraum markiert wird. */
export function BookingCalendar({ start, end, minDate, maxDate, onSelect, dayStatus = {}, onMonthChange }: Props) {
  const validStart = isIsoDate(start)
  const [month, setMonth] = useState(() => monthOf(validStart ? start : minDate))
  // Wird das Startdatum außerhalb des Kalenders geändert (Eingabefeld), springt der Kalender mit.
  const [shownStart, setShownStart] = useState(start)
  if (start !== shownStart) {
    setShownStart(start)
    if (validStart && monthOf(start) !== month) setMonth(monthOf(start))
  }

  useEffect(() => {
    onMonthChange?.(month)
  }, [month, onMonthChange])

  function go(delta: number) {
    setMonth(shiftMonth(month, delta))
  }

  const last = lastDayOfMonth(month)
  const leading = (parseIsoDate(month).getUTCDay() + 6) % 7 // Montag = 0
  const days = eachDay(month, last)

  const canGoBack = monthOf(minDate) < month
  const canGoForward = !maxDate || last < maxDate

  return (
    <div className="calendar">
      <div className="calendar-head">
        <button type="button" className="calendar-nav" onClick={() => go(-1)} disabled={!canGoBack} aria-label="Vorheriger Monat">
          ‹
        </button>
        <strong aria-live="polite">{monthTitle.format(parseIsoDate(month))}</strong>
        <button type="button" className="calendar-nav" onClick={() => go(1)} disabled={!canGoForward} aria-label="Nächster Monat">
          ›
        </button>
      </div>
      <div className="calendar-grid" role="group" aria-label="Starttag wählen">
        {WEEKDAYS.map((w) => (
          <span key={w} className="calendar-weekday" aria-hidden="true">
            {w}
          </span>
        ))}
        {Array.from({ length: leading }, (_, i) => (
          <span key={`leer-${i}`} />
        ))}
        {days.map((day) => {
          const disabled = day < minDate || (maxDate !== undefined && day > maxDate)
          const inRange = validStart && day >= start && day <= end
          const status = dayStatus[day]
          const classes = ['calendar-day']
          if (inRange) classes.push('in-range')
          if (day === start) classes.push('range-start')
          if (day === end) classes.push('range-end')
          if (status) classes.push(`day-${status}`)
          if (day === minDate) classes.push('today')
          // Komplett ausgebuchte Tage bleiben fokussier- und hoverbar (für den Hinweis), lassen sich aber nicht wählen.
          const soldOut = status === 'busy'
          const hint = soldOut ? ', komplett ausgebucht' : status === 'partial' ? ', teilweise belegt' : ''
          return (
            <button
              key={day}
              type="button"
              className={classes.join(' ')}
              disabled={disabled}
              aria-pressed={day === start}
              aria-disabled={soldOut && !disabled ? true : undefined}
              aria-label={`${dayLabel.format(parseIsoDate(day))}${hint}`}
              data-tooltip={soldOut && !disabled ? 'komplett ausgebucht' : undefined}
              onClick={() => {
                if (!soldOut) onSelect(day)
              }}
            >
              {Number(day.slice(8))}
            </button>
          )
        })}
      </div>
      <div className="calendar-legend">
        <span>
          <span className="legend-swatch swatch-range" />
          Dein Zeitraum
        </span>
        <span>
          <span className="legend-swatch swatch-partial" />
          teilweise belegt
        </span>
        <span>
          <span className="legend-swatch swatch-busy" />
          komplett ausgebucht
        </span>
      </div>
    </div>
  )
}
