import type { SceneProps } from '../components/floorplan/FloorPlanScene'

/**
 * Ersatz für die 3D-Szene in Tests (jsdom kann kein WebGL).
 * Bildet jeden Platz und jeden Stuhl als Knopf ab, damit Tests Klicks im Plan simulieren können.
 */
export default function FloorPlanSceneMock({ plan, status, busySeats, onSelect }: SceneProps) {
  return (
    <div data-testid="scene">
      {plan.floors.flatMap((floor) =>
        floor.items.map(({ space }) => (
          <div key={space.id}>
            <button type="button" disabled={status[space.id] === 'filtered'} onClick={() => onSelect({ spaceId: space.id, seat: null })}>
              Szene: {space.name}
            </button>
            {space.type !== 'DESK' &&
              Array.from({ length: space.capacity }, (_, i) => i + 1).map((seat) => (
                <button key={seat} type="button" onClick={() => onSelect({ spaceId: space.id, seat })}>
                  Szene: {space.name} Platz {seat}
                  {busySeats[space.id]?.includes(seat) ? ' (belegt)' : ''}
                </button>
              ))}
          </div>
        )),
      )}
    </div>
  )
}
