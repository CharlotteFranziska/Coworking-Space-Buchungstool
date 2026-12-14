import type { Space } from '../types'

/**
 * Reine Layout-Logik für den 3D-Raumplan (ohne three.js, daher gut testbar).
 *
 * Die Datenbank kennt keine Koordinaten. Der Plan wird deshalb aus den vorhandenen
 * Feldern abgeleitet: Die Etage kommt aus `location` (z. B. "Großraum, 1. OG"),
 * Räume stehen an der Rückwand, Arbeitsplätze im Raster davor.
 * Einheiten: 1 = 1 Meter.
 */

export interface PlacedSpace {
  space: Space
  /** Mittelpunkt auf der Etage. */
  x: number
  z: number
  width: number
  depth: number
}

export interface Floor {
  level: number
  label: string
  items: PlacedSpace[]
}

export interface FloorPlan {
  floors: Floor[]
  /** Gemeinsame Grundfläche aller Etagen. */
  width: number
  depth: number
}

export const DESK_SIZE = { width: 1.6, depth: 0.8 }
const DESK_SPACING = { x: 2.4, z: 2 }
const DESKS_PER_ROW = 4
const ROOM_DEPTH = 3.5
const GAP = 0.6
const MARGIN = 1
const MIN_WIDTH = 10
const MIN_DEPTH = 8

/** Liest die Etage aus der Ortsangabe. "2. OG" → 2, "EG"/"Erdgeschoss" oder unbekannt → 0, "UG" → -1. */
export function parseFloor(location: string | null): number {
  if (!location) return 0
  const og = /(\d+)\s*\.?\s*(?:OG|Obergeschoss|Etage|Stock)/i.exec(location)
  if (og) return Number(og[1])
  if (/\b(UG|Untergeschoss|Keller)\b/i.test(location)) return -1
  return 0
}

export function floorLabel(level: number): string {
  if (level === 0) return 'EG'
  if (level < 0) return level === -1 ? 'UG' : `${-level}. UG`
  return `${level}. OG`
}

/** Breite eines Raums wächst mit der Kapazität (3 bis 6 m). */
export function roomWidth(space: Space): number {
  return Math.min(6, Math.max(3, 2.2 + space.capacity * 0.5))
}

export function buildFloorPlan(spaces: Space[]): FloorPlan {
  const byLevel = new Map<number, Space[]>()
  for (const space of spaces) {
    const level = parseFloor(space.location)
    byLevel.set(level, [...(byLevel.get(level) ?? []), space])
  }

  // Zuerst jede Etage lokal ab (0,0) auslegen, danach zentrieren.
  const raw = [...byLevel.entries()]
    .sort(([a], [b]) => a - b)
    .map(([level, list]) => {
      const sorted = [...list].sort((a, b) => a.name.localeCompare(b.name, 'de'))
      const rooms = sorted.filter((s) => s.type !== 'DESK')
      const desks = sorted.filter((s) => s.type === 'DESK')
      const items: PlacedSpace[] = []

      let x = 0
      for (const space of rooms) {
        const width = roomWidth(space)
        items.push({ space, x: x + width / 2, z: ROOM_DEPTH / 2, width, depth: ROOM_DEPTH })
        x += width + GAP
      }
      const roomsWidth = rooms.length ? x - GAP : 0

      const deskTop = rooms.length ? ROOM_DEPTH + 1.5 : 0
      desks.forEach((space, i) => {
        const col = i % DESKS_PER_ROW
        const row = Math.floor(i / DESKS_PER_ROW)
        items.push({
          space,
          x: DESK_SIZE.width / 2 + col * DESK_SPACING.x,
          z: deskTop + DESK_SIZE.depth / 2 + row * DESK_SPACING.z,
          ...DESK_SIZE,
        })
      })
      const desksWidth = desks.length ? (Math.min(desks.length, DESKS_PER_ROW) - 1) * DESK_SPACING.x + DESK_SIZE.width : 0
      const desksDepth = desks.length
        ? (Math.ceil(desks.length / DESKS_PER_ROW) - 1) * DESK_SPACING.z + DESK_SIZE.depth
        : 0

      return {
        level,
        items,
        width: Math.max(roomsWidth, desksWidth),
        depth: desks.length ? deskTop + desksDepth : roomsWidth ? ROOM_DEPTH : 0,
      }
    })

  const width = Math.max(MIN_WIDTH, ...raw.map((f) => f.width + 2 * MARGIN))
  const depth = Math.max(MIN_DEPTH, ...raw.map((f) => f.depth + 2 * MARGIN))

  const floors = raw.map(({ level, items, width: w, depth: d }) => ({
    level,
    label: floorLabel(level),
    items: items.map((item) => ({ ...item, x: item.x - w / 2, z: item.z - d / 2 })),
  }))

  return { floors, width, depth }
}
