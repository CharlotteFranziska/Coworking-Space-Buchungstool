import { addDays, isSeatAvailable, isSpaceAvailable, rangesOverlap, supportsSeatBooking, toIsoDate, validateBookingRequest, type DateRange, type OccupiedRange } from '../lib/booking-rules'
import type { AppUser, AvailabilityBlock, Booking, Equipment, Space } from '../types'
import { ApiError, type BookingApi, type CreateBookingInput, type EquipmentAvailability } from './api'

const sp = (n: number, name: string, type: Space['type'], description: string, location: string, capacity: number): Space => ({
  id: `00000000-0000-4000-8000-00000000000${n}`,
  name,
  type,
  description,
  location,
  capacity,
  isActive: true,
})

export const DEMO_SPACES: Space[] = [
  sp(1, 'Flex Desk 1', 'DESK', 'Offener Arbeitsplatz, Fensterseite', 'Großraum, 1. OG', 1),
  sp(2, 'Flex Desk 2', 'DESK', 'Offener Arbeitsplatz', 'Großraum, 1. OG', 1),
  sp(3, 'Fixed Desk A', 'DESK', 'Fester Schreibtisch mit Rollcontainer', 'Ruhezone, 2. OG', 1),
  sp(4, 'Meetingraum Alster', 'MEETING_ROOM', 'Bildschirm und Whiteboard', '2. OG', 8),
  sp(5, 'Meetingraum Elbe', 'MEETING_ROOM', 'Videokonferenz-Ausstattung', '2. OG', 4),
  sp(6, 'Private Office 1', 'PRIVATE_OFFICE', 'Abschließbares Büro', '3. OG', 3),
]

const eq = (n: number, name: string, description: string, totalQuantity: number): Equipment => ({
  id: `00000000-0000-4000-9000-00000000000${n}`,
  name,
  description,
  totalQuantity,
  isActive: true,
})

export const DEMO_EQUIPMENT: Equipment[] = [
  eq(1, 'Monitor 27"', 'Externer Monitor mit USB-C-Anschluss', 6),
  eq(2, 'Headset', 'Kabelloses Headset mit Mikrofon', 4),
  eq(3, 'Webcam', 'Full-HD-Webcam', 3),
  eq(4, 'Tastatur & Maus', 'Kabelloses Set', 6),
  eq(5, 'Laptop-Ständer', 'Höhenverstellbar', 8),
  eq(6, 'Spind', 'Abschließbarer Spind für den Tag', 10),
]

export const DEMO_USER: AppUser = {
  id: '00000000-0000-4000-8000-0000000000aa',
  email: 'demo@coworking.local',
  fullName: 'Demo Admin',
  role: 'ADMIN',
}

interface MockOptions {
  spaces?: Space[]
  equipment?: Equipment[]
  bookings?: Booking[]
  blocks?: AvailabilityBlock[]
  user?: AppUser | null
  today?: () => string
}

/** In-Memory-Implementierung für den Demo-Modus (ohne Supabase) und für Tests. Spiegelt die Regeln der Datenbank. */
export function createMockApi(options: MockOptions = {}): BookingApi {
  const spaces = structuredClone(options.spaces ?? DEMO_SPACES)
  const equipment = structuredClone(options.equipment ?? DEMO_EQUIPMENT)
  const bookings: Booking[] = structuredClone(options.bookings ?? [])
  const blocks: AvailabilityBlock[] = structuredClone(options.blocks ?? [])
  let user: AppUser | null = options.user === undefined ? DEMO_USER : options.user
  const today = options.today ?? (() => toIsoDate(new Date()))

  const requireUser = (): AppUser => {
    if (!user) throw new ApiError('Bitte zuerst anmelden.', 401)
    return user
  }
  const requireAdmin = (): AppUser => {
    const u = requireUser()
    if (u.role !== 'ADMIN') throw new ApiError('Keine Berechtigung.', 403)
    return u
  }
  const withSpace = (b: Booking): Booking => {
    const s = spaces.find((x) => x.id === b.spaceId)
    return structuredClone({ ...b, space: s && { id: s.id, name: s.name, type: s.type } })
  }
  const occupied = (): OccupiedRange[] => [
    ...bookings
      .filter((b) => b.status !== 'CANCELLED')
      .map((b) => ({ spaceId: b.spaceId, start: b.startDate, end: b.endDate, seatNumber: b.seatNumber })),
    ...blocks.map((b) => ({ spaceId: b.spaceId, start: b.startDate, end: b.endDate })),
  ]
  /** Wie get_equipment_availability in der Datenbank: kleinster freier Bestand über alle Tage. */
  const equipmentAvailability = (range: DateRange): EquipmentAvailability => {
    const result: EquipmentAvailability = {}
    for (const e of equipment.filter((x) => x.isActive)) {
      let peak = 0
      for (let day = range.start; day <= range.end; day = addDays(day, 1)) {
        const used = bookings
          .filter((b) => b.status !== 'CANCELLED' && b.startDate <= day && day <= b.endDate)
          .flatMap((b) => b.equipment)
          .filter((x) => x.equipmentId === e.id)
          .reduce((sum, x) => sum + x.quantity, 0)
        peak = Math.max(peak, used)
      }
      result[e.id] = Math.max(e.totalQuantity - peak, 0)
    }
    return result
  }

  return {
    async getCurrentUser() {
      return user
    },
    async signIn(email) {
      user = { ...DEMO_USER, email }
      return user
    },
    async signUp() {},
    async signOut() {
      user = null
    },

    async listSpaces() {
      return spaces.filter((s) => s.isActive)
    },
    async getSpace(id) {
      return spaces.find((s) => s.id === id && s.isActive) ?? null
    },
    async getOccupiedRanges(start, end) {
      return occupied().filter((o) => rangesOverlap(o, { start, end }))
    },
    async listEquipment() {
      return equipment.filter((e) => e.isActive)
    },
    async getEquipmentAvailability(start, end) {
      return equipmentAvailability({ start, end })
    },
    async createBooking(input: CreateBookingInput) {
      const u = requireUser()
      const errors = validateBookingRequest(input, today())
      if (errors.length > 0) throw new ApiError(errors.join(' '), 422)
      const space = spaces.find((s) => s.id === input.spaceId && s.isActive)
      if (!space) throw new ApiError('Arbeitsplatz nicht gefunden.', 404)
      const range = { start: input.startDate, end: input.endDate }
      const seat = input.seatNumber ?? null
      if (seat !== null && (!supportsSeatBooking(space) || seat > space.capacity)) {
        throw new ApiError('Diesen Sitzplatz gibt es in diesem Raum nicht.', 422)
      }
      if (seat === null ? !isSpaceAvailable(space.id, range, occupied()) : !isSeatAvailable(space.id, seat, range, occupied())) {
        throw new ApiError(seat === null ? 'Der Zeitraum ist bereits belegt.' : 'Dieser Sitzplatz ist im Zeitraum bereits belegt.', 409)
      }
      const available = equipmentAvailability(range)
      const selected = (input.equipment ?? []).map((sel) => {
        const item = equipment.find((e) => e.id === sel.equipmentId)
        if (!item || (available[item.id] ?? 0) < sel.quantity) {
          throw new ApiError('Das gewählte Equipment ist im Zeitraum nicht mehr ausreichend verfügbar.', 409)
        }
        return { equipmentId: item.id, name: item.name, quantity: sel.quantity }
      })
      const booking: Booking = {
        id: crypto.randomUUID(),
        userId: u.id,
        spaceId: space.id,
        startDate: input.startDate,
        endDate: input.endDate,
        status: 'CONFIRMED',
        seatNumber: seat,
        notes: input.notes?.trim() || null,
        createdAt: new Date().toISOString(),
        equipment: selected,
        userEmail: u.email,
      }
      bookings.push(booking)
      return withSpace(booking)
    },
    async cancelBooking(bookingId) {
      const u = requireUser()
      const booking = bookings.find((b) => b.id === bookingId)
      if (!booking || (booking.userId !== u.id && u.role !== 'ADMIN')) throw new ApiError('Buchung nicht gefunden.', 404)
      if (booking.status === 'CANCELLED') throw new ApiError('Buchung ist bereits storniert.', 409)
      booking.status = 'CANCELLED'
      return withSpace(booking)
    },
    async listMyBookings() {
      const u = requireUser()
      return bookings.filter((b) => b.userId === u.id).map(withSpace).sort((a, b) => a.startDate.localeCompare(b.startDate))
    },

    async listAllBookings() {
      requireAdmin()
      return bookings.map(withSpace).sort((a, b) => a.startDate.localeCompare(b.startDate))
    },
    async listAllSpaces() {
      requireAdmin()
      return [...spaces]
    },
    async saveSpace(input) {
      requireAdmin()
      if (input.id) {
        const idx = spaces.findIndex((s) => s.id === input.id)
        if (idx < 0) throw new ApiError('Arbeitsplatz nicht gefunden.', 404)
        spaces[idx] = { ...spaces[idx], ...input, id: input.id }
        return spaces[idx]
      }
      if (spaces.some((s) => s.name === input.name)) throw new ApiError('Ein Platz mit diesem Namen existiert bereits.', 409)
      const space: Space = { ...input, id: crypto.randomUUID() }
      spaces.push(space)
      return space
    },
    async listAllEquipment() {
      requireAdmin()
      return [...equipment]
    },
    async saveEquipment(input) {
      requireAdmin()
      if (input.id) {
        const idx = equipment.findIndex((e) => e.id === input.id)
        if (idx < 0) throw new ApiError('Equipment nicht gefunden.', 404)
        equipment[idx] = { ...equipment[idx], ...input, id: input.id }
        return equipment[idx]
      }
      if (equipment.some((e) => e.name === input.name)) throw new ApiError('Equipment mit diesem Namen existiert bereits.', 409)
      const item: Equipment = { ...input, id: crypto.randomUUID() }
      equipment.push(item)
      return item
    },
    async listAvailabilityBlocks() {
      return [...blocks]
    },
    async createAvailabilityBlock(input) {
      requireAdmin()
      if (input.endDate < input.startDate) throw new ApiError('Das Enddatum darf nicht vor dem Startdatum liegen.', 422)
      const block = { ...input, id: crypto.randomUUID() }
      blocks.push(block)
      return block
    },
    async deleteAvailabilityBlock(id) {
      requireAdmin()
      const idx = blocks.findIndex((b) => b.id === id)
      if (idx >= 0) blocks.splice(idx, 1)
    },
  }
}
