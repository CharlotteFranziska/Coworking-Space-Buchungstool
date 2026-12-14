import { lazy, Suspense, useMemo, useRef, useState } from 'react'
import { supportsSeatBooking } from '../../lib/booking-rules'
import { buildFloorPlan } from '../../lib/floorplan'
import type { Space } from '../../types'
import { SpaceCard } from '../SpaceCard'
import type { Selection, SpaceStatus } from './FloorPlanScene'

// three.js ist groß (~1 MB): erst laden, wenn der 3D-Plan angezeigt wird.
const FloorPlanScene = lazy(() => import('./FloorPlanScene'))

interface Props {
  spaces: Space[]
  /** Ganzer Platz/Raum im Zeitraum frei. */
  isAvailable(spaceId: string): boolean
  /** false = durch den Typfilter ausgeblendet (wird grau dargestellt). */
  isVisible(spaceId: string): boolean
  /** Belegte Sitzplätze je Raum. */
  busySeats: Record<string, number[]>
  bookingQuery: string
}

export function FloorPlanView({ spaces, isAvailable, isVisible, busySeats, bookingQuery }: Props) {
  const plan = useMemo(() => buildFloorPlan(spaces), [spaces])
  const [selection, setSelection] = useState<Selection | null>(null)
  const [activeLevel, setActiveLevel] = useState<number | null>(null)
  const labelLayer = useRef<HTMLDivElement>(null!)

  const status: Record<string, SpaceStatus> = {}
  for (const s of spaces) {
    const busy = busySeats[s.id] ?? []
    status[s.id] = !isVisible(s.id)
      ? 'filtered'
      : isAvailable(s.id)
        ? 'free'
        : supportsSeatBooking(s) && busy.length < s.capacity
          ? 'partial'
          : 'busy'
  }

  const selected = spaces.find((s) => s.id === selection?.spaceId && status[s.id] !== 'filtered') ?? null
  const listed = plan.floors
    .filter((f) => activeLevel === null || f.level === activeLevel)
    .flatMap((f) => f.items.map((i) => ({ space: i.space, floor: f.label })))
    .filter(({ space }) => status[space.id] !== 'filtered')

  function statusText(space: Space): string {
    const state = status[space.id]
    if (state === 'partial') return `${space.capacity - (busySeats[space.id]?.length ?? 0)} von ${space.capacity} frei`
    return state === 'free' ? 'frei' : 'belegt'
  }

  function chooseLevel(level: number | null) {
    setActiveLevel(level)
    setSelection(null)
  }

  return (
    <div className="plan">
      <div className="plan-stage">
        {plan.floors.length > 1 && (
          <div className="tabs plan-floors" role="group" aria-label="Etage">
            <button type="button" aria-pressed={activeLevel === null} onClick={() => chooseLevel(null)}>
              Alle Etagen
            </button>
            {plan.floors.map((f) => (
              <button key={f.level} type="button" aria-pressed={activeLevel === f.level} onClick={() => chooseLevel(f.level)}>
                {f.label}
              </button>
            ))}
          </div>
        )}
        <div className="plan-canvas" aria-hidden="true">
          <Suspense fallback={<p className="plan-fallback">3D-Plan wird geladen …</p>}>
            <FloorPlanScene
              plan={plan}
              status={status}
              busySeats={busySeats}
              selection={selected ? selection : null}
              activeLevel={activeLevel}
              onSelect={setSelection}
              labelLayer={labelLayer}
            />
          </Suspense>
          <div ref={labelLayer} className="plan-labels" />
        </div>
        <p className="plan-legend muted">
          <span className="dot dot-free" /> frei <span className="dot dot-partial" /> teilweise frei <span className="dot dot-busy" />{' '}
          belegt · Stuhl anklicken = einzelner Platz · Ziehen zum Drehen, Scrollen zum Zoomen
        </p>
      </div>

      <aside className="plan-side" aria-label="Auswahl">
        {selected ? (
          <SpaceCard
            space={selected}
            available={status[selected.id] === 'free'}
            busySeats={busySeats[selected.id]}
            selectedSeat={selection?.seat ?? null}
            bookingQuery={bookingQuery}
          />
        ) : (
          <p className="muted">
            Klicke im Plan auf einen Tisch oder Raum. In Räumen kannst du auch einen einzelnen Stuhl anklicken und nur diesen Platz
            buchen.
          </p>
        )}
        <h2 className="plan-list-title">Plätze{activeLevel !== null && ` im ${plan.floors.find((f) => f.level === activeLevel)?.label}`}</h2>
        <ul className="plan-list">
          {listed.map(({ space, floor }) => (
            <li key={space.id}>
              <button
                type="button"
                className="plan-list-item"
                aria-pressed={space.id === selected?.id}
                onClick={() => setSelection({ spaceId: space.id, seat: null })}
              >
                <span className={`dot dot-${status[space.id]}`} aria-hidden="true" />
                <span className="grow">{space.name}</span>
                <span className="muted">
                  {floor} · {statusText(space)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  )
}
