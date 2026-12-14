import { describe, expect, it } from 'vitest'
import { DEMO_SPACES } from '../services/mockApi'
import type { Space } from '../types'
import { buildFloorPlan, floorLabel, parseFloor } from './floorplan'

const desk = (n: number, location: string | null = '1. OG'): Space => ({
  id: `d${n}`,
  name: `Desk ${n}`,
  type: 'DESK',
  description: null,
  location,
  capacity: 1,
  isActive: true,
})

function overlaps(a: { x: number; z: number; width: number; depth: number }, b: typeof a) {
  return Math.abs(a.x - b.x) < (a.width + b.width) / 2 && Math.abs(a.z - b.z) < (a.depth + b.depth) / 2
}

describe('parseFloor', () => {
  it.each([
    ['Großraum, 1. OG', 1],
    ['2. OG', 2],
    ['3.OG', 3],
    ['4. Etage', 4],
    ['EG', 0],
    ['Erdgeschoss', 0],
    ['UG', -1],
    [null, 0],
    ['Irgendwo', 0],
  ])('%s → %i', (location, level) => {
    expect(parseFloor(location)).toBe(level)
  })
})

describe('floorLabel', () => {
  it('benennt Etagen', () => {
    expect(floorLabel(0)).toBe('EG')
    expect(floorLabel(2)).toBe('2. OG')
    expect(floorLabel(-1)).toBe('UG')
  })
})

describe('buildFloorPlan', () => {
  it('verteilt die Demo-Plätze auf ihre Etagen', () => {
    const plan = buildFloorPlan(DEMO_SPACES)
    expect(plan.floors.map((f) => f.label)).toEqual(['1. OG', '2. OG', '3. OG'])
    expect(plan.floors.flatMap((f) => f.items)).toHaveLength(DEMO_SPACES.length)
    expect(plan.floors[1].items.map((i) => i.space.name)).toEqual(['Meetingraum Alster', 'Meetingraum Elbe', 'Fixed Desk A'])
  })

  it('platziert alles überschneidungsfrei innerhalb der Grundfläche', () => {
    const spaces = [...DEMO_SPACES, ...Array.from({ length: 9 }, (_, i) => desk(i + 10, '2. OG'))]
    const plan = buildFloorPlan(spaces)
    for (const floor of plan.floors) {
      floor.items.forEach((a, i) => {
        expect(Math.abs(a.x) + a.width / 2).toBeLessThanOrEqual(plan.width / 2)
        expect(Math.abs(a.z) + a.depth / 2).toBeLessThanOrEqual(plan.depth / 2)
        floor.items.slice(i + 1).forEach((b) => expect(overlaps(a, b)).toBe(false))
      })
    }
  })

  it('kommt ohne Plätze aus', () => {
    expect(buildFloorPlan([]).floors).toEqual([])
  })
})
