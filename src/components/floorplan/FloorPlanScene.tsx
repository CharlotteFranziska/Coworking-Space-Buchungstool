import { Bounds, Html, OrbitControls, RoundedBox, useBounds, useCursor } from '@react-three/drei'
import { Canvas, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useState, type RefObject } from 'react'
import type { Floor, FloorPlan, PlacedSpace } from '../../lib/floorplan'

/** Abstand der Etagen in der "Explosionsansicht". */
export const FLOOR_GAP = 5
const WALL_HEIGHT = 2.2
const noRaycast = () => null

/** partial = Raum teilweise belegt, einzelne Sitzplätze sind noch frei. */
export type SpaceStatus = 'free' | 'partial' | 'busy' | 'filtered'

/** Ausgewählter Platz/Raum; seat = angeklickter Stuhl in einem Raum (sonst null). */
export interface Selection {
  spaceId: string
  seat: number | null
}

export interface SceneProps {
  plan: FloorPlan
  status: Record<string, SpaceStatus>
  /** Belegte Sitzplätze je Raum. */
  busySeats: Record<string, number[]>
  selection: Selection | null
  /** null = alle Etagen sichtbar */
  activeLevel: number | null
  onSelect(selection: Selection | null): void
  /** Fester DOM-Container für die Beschriftungen (vermeidet einen drei-Fehler beim Aushängen). */
  labelLayer: RefObject<HTMLElement>
}

const COLORS = {
  free: '#3fa36b',
  partial: '#e0a23a',
  busy: '#c4553c',
  filtered: '#b8bec6',
  slab: '#f2efe9',
  slabEdge: '#d9d4cb',
  wall: '#e6e1d8',
  wood: '#c9a77c',
  chair: '#3a4250',
  selected: '#ffd166',
}

export default function FloorPlanScene(props: SceneProps) {
  const { plan, activeLevel } = props
  const top = Math.max(0, plan.floors.length - 1) * FLOOR_GAP
  const span = Math.max(plan.width, plan.depth)
  // Einzelne Etage: nur diese zeigen, damit nichts verdeckt wird.
  const shown = plan.floors.map((floor, i) => ({ floor, y: i * FLOOR_GAP })).filter(({ floor }) => activeLevel === null || floor.level === activeLevel)

  return (
    <Canvas
      shadows="percentage"
      dpr={[1, 2]}
      frameloop="demand"
      camera={{ position: [span * 0.75, top / 2 + span * 0.9, span * 1.2], fov: 40 }}
      onPointerMissed={() => props.onSelect(null)}
      fallback={<p className="plan-fallback">Dein Browser unterstützt kein WebGL. Nutze bitte die Listenansicht.</p>}
    >
      <color attach="background" args={['#eef1f4']} />
      <hemisphereLight args={['#ffffff', '#b9c2cc', 1.1]} />
      <directionalLight
        position={[8, top + 14, 6]}
        intensity={1.6}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-span}
        shadow-camera-right={span}
        shadow-camera-top={span + top}
        shadow-camera-bottom={-span - top}
        shadow-camera-far={top + 40}
      />

      <Bounds fit clip margin={activeLevel === null ? 1.1 : 0.95} maxDuration={0.6}>
        <Refit trigger={activeLevel} />
        {shown.map(({ floor, y }) => (
          <FloorMesh key={floor.level} floor={floor} y={y} {...props} />
        ))}
      </Bounds>

      <OrbitControls makeDefault enablePan={false} minDistance={5} maxDistance={span * 4} maxPolarAngle={Math.PI / 2.15} />
    </Canvas>
  )
}

/** Kamera sanft auf die sichtbaren Etagen ausrichten, sobald die Etagenauswahl wechselt. */
function Refit({ trigger }: { trigger: unknown }) {
  const bounds = useBounds()
  useEffect(() => {
    bounds.refresh().clip().fit()
  }, [bounds, trigger])
  return null
}

function FloorMesh({ floor, y, plan, labelLayer, status, busySeats, selection, onSelect }: SceneProps & { floor: Floor; y: number }) {
  const rest = { status, busySeats, selection, onSelect, labelLayer }

  return (
    <group position={[0, y, 0]}>
      {/* Bodenplatte */}
      <mesh position={[0, -0.1, 0]} receiveShadow>
        <boxGeometry args={[plan.width, 0.2, plan.depth]} />
        <meshStandardMaterial color={COLORS.slab} />
      </mesh>
      {/* Rück- und Seitenwand, damit man die Etage als Raum liest */}
      <mesh position={[0, WALL_HEIGHT / 2, -plan.depth / 2 + 0.05]} receiveShadow>
        <boxGeometry args={[plan.width, WALL_HEIGHT, 0.1]} />
        <meshStandardMaterial color={COLORS.wall} transparent opacity={0.9} />
      </mesh>
      <mesh position={[-plan.width / 2 + 0.05, WALL_HEIGHT / 2, 0]} receiveShadow>
        <boxGeometry args={[0.1, WALL_HEIGHT, plan.depth]} />
        <meshStandardMaterial color={COLORS.wall} transparent opacity={0.9} />
      </mesh>

      <Html portal={labelLayer} position={[-plan.width / 2 + 0.2, 0.3, plan.depth / 2 - 0.2]} className="plan-floor-label" center>
        {floor.label}
      </Html>

      {floor.items.map((item) =>
        item.space.type === 'DESK' ? (
          <Desk key={item.space.id} item={item} {...rest} />
        ) : (
          <Room key={item.space.id} item={item} {...rest} />
        ),
      )}
    </group>
  )
}

interface ItemProps extends Pick<SceneProps, 'status' | 'busySeats' | 'selection' | 'onSelect' | 'labelLayer'> {
  item: PlacedSpace
}

/** Gemeinsame Hover-/Klick-Logik für Tische und Räume. */
function useInteraction({ item, status, selection, onSelect }: ItemProps) {
  const [hovered, setHovered] = useState(false)
  const state = status[item.space.id] ?? 'filtered'
  const interactive = state !== 'filtered'
  useCursor(hovered && interactive)

  return {
    state,
    hovered: hovered && interactive,
    selected: selection?.spaceId === item.space.id,
    color: COLORS[state],
    handlers: {
      onPointerOver: (e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation()
        setHovered(true)
      },
      onPointerOut: () => setHovered(false),
      onClick: (e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation()
        if (interactive) onSelect({ spaceId: item.space.id, seat: null })
      },
    },
  }
}

function Label({ item, state, show, layer }: { item: PlacedSpace; state: SpaceStatus; show: boolean; layer: SceneProps['labelLayer'] }) {
  if (!show) return null
  return (
    <Html portal={layer} position={[0, item.space.type === 'DESK' ? 1.5 : WALL_HEIGHT + 0.35, 0]} center occlude className={`plan-label plan-label-${state}`}>
      {item.space.name}
    </Html>
  )
}

function Desk(props: ItemProps) {
  const { item } = props
  const { state, hovered, selected, color, handlers } = useInteraction(props)
  const lift = hovered || selected ? 0.12 : 0
  const legs: [number, number][] = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]

  return (
    <group position={[item.x, lift, item.z]} {...handlers}>
      {/* Klickfläche + Statusfarbe am Boden */}
      <mesh position={[0, 0.02, 0.25]} receiveShadow>
        <boxGeometry args={[item.width + 0.4, 0.04, item.depth + 1.2]} />
        <meshStandardMaterial
          color={selected ? COLORS.selected : color}
          transparent
          opacity={hovered ? 0.85 : 0.55}
        />
      </mesh>
      <RoundedBox args={[item.width, 0.06, item.depth]} radius={0.02} position={[0, 0.75, 0]} castShadow>
        <meshStandardMaterial color={COLORS.wood} />
      </RoundedBox>
      {legs.map(([sx, sz]) => (
        <mesh key={`${sx}${sz}`} position={[(sx * (item.width - 0.1)) / 2, 0.37, (sz * (item.depth - 0.1)) / 2]} castShadow>
          <boxGeometry args={[0.05, 0.74, 0.05]} />
          <meshStandardMaterial color={COLORS.chair} />
        </mesh>
      ))}
      {/* Bildschirm */}
      <mesh position={[0, 1.02, -item.depth / 2 + 0.12]} castShadow>
        <boxGeometry args={[0.6, 0.38, 0.03]} />
        <meshStandardMaterial color="#1d2330" />
      </mesh>
      {/* Stuhl */}
      <group position={[0, 0, item.depth / 2 + 0.4]}>
        <mesh position={[0, 0.45, 0]} castShadow>
          <boxGeometry args={[0.5, 0.08, 0.5]} />
          <meshStandardMaterial color={color} />
        </mesh>
        <mesh position={[0, 0.75, 0.22]} castShadow>
          <boxGeometry args={[0.5, 0.55, 0.06]} />
          <meshStandardMaterial color={color} />
        </mesh>
        <mesh position={[0, 0.22, 0]}>
          <cylinderGeometry args={[0.03, 0.03, 0.44]} />
          <meshStandardMaterial color={COLORS.chair} />
        </mesh>
      </group>
      <Label item={item} state={state} layer={props.labelLayer} show={hovered || selected || state !== 'filtered'} />
    </group>
  )
}

function Room(props: ItemProps) {
  const { item } = props
  const { state, hovered, selected, color, handlers } = useInteraction(props)
  const glass = hovered || selected ? 0.45 : 0.25
  const tableWidth = Math.min(item.width - 1.2, 0.6 + item.space.capacity * 0.35)
  const wallColor = selected ? COLORS.selected : color

  return (
    <group position={[item.x, 0, item.z]} {...handlers}>
      {/* Boden des Raums */}
      <mesh position={[0, 0.02, 0]} receiveShadow>
        <boxGeometry args={[item.width, 0.04, item.depth]} />
        <meshStandardMaterial color={wallColor} transparent opacity={hovered ? 0.7 : 0.45} />
      </mesh>
      {/* Glaswände (vorn und an den Seiten); ohne Raycast, damit Klicks die Stühle dahinter erreichen */}
      <mesh position={[0, WALL_HEIGHT / 2, item.depth / 2]} raycast={noRaycast}>
        <boxGeometry args={[item.width, WALL_HEIGHT, 0.05]} />
        <meshStandardMaterial color={wallColor} transparent opacity={glass} depthWrite={false} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[(side * item.width) / 2, WALL_HEIGHT / 2, 0]} raycast={noRaycast}>
          <boxGeometry args={[0.05, WALL_HEIGHT, item.depth]} />
          <meshStandardMaterial color={wallColor} transparent opacity={glass} depthWrite={false} />
        </mesh>
      ))}
      {item.space.type === 'PRIVATE_OFFICE' ? (
        // Privatbüro: Schreibtischreihe an der Rückwand
        <RoundedBox args={[item.width - 0.8, 0.06, 0.8]} radius={0.02} position={[0, 0.75, -item.depth / 2 + 0.6]} castShadow>
          <meshStandardMaterial color={COLORS.wood} />
        </RoundedBox>
      ) : (
        // Meetingraum: Konferenztisch in der Mitte
        <RoundedBox args={[tableWidth, 0.06, 1.2]} radius={0.03} position={[0, 0.75, 0]} castShadow>
          <meshStandardMaterial color={COLORS.wood} />
        </RoundedBox>
      )}
      {chairPositions(item, tableWidth).map(([x, z, facing], i) => (
        <Seat key={i} seat={i + 1} x={x} z={z} facing={facing} roomState={state} {...props} />
      ))}
      <Label item={item} state={state} layer={props.labelLayer} show />
    </group>
  )
}

/** Einzeln buchbarer Stuhl in einem Raum. Farbe zeigt, ob dieser Sitzplatz frei ist. */
function Seat({
  seat,
  x,
  z,
  facing,
  roomState,
  item,
  busySeats,
  selection,
  onSelect,
  labelLayer,
}: ItemProps & { seat: number; x: number; z: number; facing: 1 | -1; roomState: SpaceStatus }) {
  const [hovered, setHovered] = useState(false)
  const interactive = roomState !== 'filtered'
  const busy = busySeats[item.space.id]?.includes(seat) ?? false
  const selected = selection?.spaceId === item.space.id && selection.seat === seat
  const color = !interactive ? COLORS.filtered : selected ? COLORS.selected : busy ? COLORS.busy : COLORS.free
  useCursor(hovered && interactive)

  return (
    <group
      position={[x, hovered || selected ? 0.08 : 0, z]}
      onPointerOver={(e) => {
        e.stopPropagation()
        setHovered(true)
      }}
      onPointerOut={() => setHovered(false)}
      onClick={(e) => {
        e.stopPropagation()
        if (interactive) onSelect({ spaceId: item.space.id, seat })
      }}
    >
      {/* Sitzfläche, Lehne (vom Tisch abgewandt) und Fuß */}
      <mesh position={[0, 0.45, 0]} castShadow>
        <boxGeometry args={[0.48, 0.08, 0.48]} />
        <meshStandardMaterial color={color} />
      </mesh>
      <mesh position={[0, 0.72, -facing * 0.22]} castShadow>
        <boxGeometry args={[0.48, 0.48, 0.06]} />
        <meshStandardMaterial color={color} />
      </mesh>
      <mesh position={[0, 0.22, 0]}>
        <cylinderGeometry args={[0.03, 0.03, 0.44]} />
        <meshStandardMaterial color={COLORS.chair} />
      </mesh>
      {interactive && (hovered || selected) && (
        <Html portal={labelLayer} position={[0, 1.15, 0]} center className={`plan-label plan-label-${busy ? 'busy' : 'free'}`}>
          Platz {seat}
          {busy ? ' · belegt' : ''}
        </Html>
      )}
    </group>
  )
}

/**
 * Stühle: im Büro in einer Reihe vor dem Schreibtisch, im Meetingraum auf beiden Tischseiten.
 * Die Reihenfolge ergibt die Platznummer (1, 2, …). facing = Blickrichtung zum Tisch (+z oder -z).
 */
function chairPositions(item: PlacedSpace, tableWidth: number): [number, number, 1 | -1][] {
  const count = Math.min(item.space.capacity, 10)
  const office = item.space.type === 'PRIVATE_OFFICE'
  const perSide = office ? count : Math.ceil(count / 2)
  const spacing = (office ? item.width - 1 : tableWidth) / perSide
  return Array.from({ length: count }, (_, i) => {
    const idx = i % perSide
    const x = -((perSide - 1) * spacing) / 2 + idx * spacing
    const side = i < perSide ? -1 : 1
    if (office) return [x, -item.depth / 2 + 1.4, -1]
    return [x, side * 0.9, side === -1 ? 1 : -1]
  })
}
