import type { SupabaseClient } from '@supabase/supabase-js'
import type { AppUser, AvailabilityBlock, Booking, Equipment, Space } from '../types'
import { ApiError, type BookingApi } from './api'

type Row = Record<string, any>

const toSpace = (r: Row): Space => ({
  id: r.id,
  name: r.name,
  type: r.type,
  description: r.description,
  location: r.location,
  capacity: r.capacity,
  isActive: r.is_active,
})

const toEquipment = (r: Row): Equipment => ({
  id: r.id,
  name: r.name,
  description: r.description,
  totalQuantity: r.total_quantity,
  isActive: r.is_active,
})

const toBooking = (r: Row): Booking => ({
  id: r.id,
  userId: r.user_id,
  spaceId: r.space_id,
  startDate: r.start_date,
  endDate: r.end_date,
  status: r.status,
  seatNumber: r.seat_number ?? null,
  notes: r.notes,
  createdAt: r.created_at,
  space: r.spaces ? { id: r.spaces.id, name: r.spaces.name, type: r.spaces.type } : undefined,
  equipment: ((r.booking_equipment ?? []) as Row[]).map((be) => ({
    equipmentId: be.equipment_id,
    name: be.equipment?.name ?? '',
    quantity: be.quantity,
  })),
  userEmail: r.profiles?.email,
})

const toBlock = (r: Row): AvailabilityBlock => ({
  id: r.id,
  spaceId: r.space_id,
  startDate: r.start_date,
  endDate: r.end_date,
  reason: r.reason,
})

/** Wirft bei Fehlern eine ApiError. Ohne Fehler liefert Supabase Daten (bei maybeSingle ggf. null). */
function check<T>(result: { data: T | null; error: { message: string } | null }, status = 500): T {
  if (result.error) throw new ApiError(result.error.message, status)
  return result.data as T
}

/** Liest die Fehlermeldung einer Edge Function (JSON { error }) aus. */
async function invoke<T>(db: SupabaseClient, name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke(name, { body })
  if (error) {
    const response = (error as { context?: Response }).context
    let message = 'Unbekannter Fehler.'
    let status = 500
    if (response && typeof response.json === 'function') {
      status = response.status
      message = (await response.json().catch(() => null))?.error ?? message
    }
    throw new ApiError(message, status)
  }
  return data as T
}

/** Legt eine Zeile an (ohne id) bzw. ändert sie (mit id) und liefert die gespeicherte Zeile. */
async function save(db: SupabaseClient, table: string, id: string | undefined, row: Row): Promise<Row> {
  const query = id ? db.from(table).update(row).eq('id', id) : db.from(table).insert(row)
  return check(await query.select().single())
}

export function createSupabaseApi(db: SupabaseClient): BookingApi {
  const BOOKING_SELECT = '*, spaces(id, name, type), profiles(email), booking_equipment(equipment_id, quantity, equipment(name))'

  return {
    async getCurrentUser() {
      const { data } = await db.auth.getUser()
      if (!data.user) return null
      const { data: profile } = await db.from('profiles').select('*').eq('id', data.user.id).maybeSingle()
      return {
        id: data.user.id,
        email: data.user.email ?? '',
        fullName: profile?.full_name ?? null,
        role: profile?.role ?? 'USER',
      } satisfies AppUser
    },
    async signIn(email, password) {
      const { error } = await db.auth.signInWithPassword({ email, password })
      if (error) throw new ApiError('Anmeldung fehlgeschlagen. Bitte E-Mail und Passwort prüfen.', 401)
      const user = await this.getCurrentUser()
      if (!user) throw new ApiError('Anmeldung fehlgeschlagen.', 401)
      return user
    },
    async signUp(email, password, fullName) {
      const { error } = await db.auth.signUp({ email, password, options: { data: { full_name: fullName } } })
      if (error) throw new ApiError(error.message, 400)
    },
    async signOut() {
      await db.auth.signOut()
    },

    async listSpaces() {
      return check(await db.from('spaces').select('*').eq('is_active', true).order('name')).map(toSpace)
    },
    async getSpace(id) {
      const row = check<Row | null>(await db.from('spaces').select('*').eq('id', id).maybeSingle())
      return row ? toSpace(row) : null
    },
    async getOccupiedRanges(start, end) {
      const rows = check(await db.rpc('get_occupied_ranges', { range_start: start, range_end: end })) as Row[]
      return rows.map((r) => ({ spaceId: r.space_id, start: r.start_date, end: r.end_date, seatNumber: r.seat_number ?? null }))
    },
    async listEquipment() {
      return check(await db.from('equipment').select('*').eq('is_active', true).order('name')).map(toEquipment)
    },
    async getEquipmentAvailability(start, end) {
      const rows = check(await db.rpc('get_equipment_availability', { range_start: start, range_end: end })) as Row[]
      return Object.fromEntries(rows.map((r) => [r.equipment_id, r.available]))
    },
    async createBooking(input) {
      const { booking } = await invoke<{ booking: Row }>(db, 'create-booking', { ...input })
      return toBooking(booking)
    },
    async cancelBooking(bookingId) {
      const { booking } = await invoke<{ booking: Row }>(db, 'cancel-booking', { bookingId })
      return toBooking(booking)
    },
    async listMyBookings() {
      const { data } = await db.auth.getUser()
      if (!data.user) throw new ApiError('Bitte zuerst anmelden.', 401)
      return check(await db.from('bookings').select(BOOKING_SELECT).eq('user_id', data.user.id).order('start_date')).map(toBooking)
    },

    async listAllBookings() {
      return check(await db.from('bookings').select(BOOKING_SELECT).order('start_date')).map(toBooking)
    },
    async listAllSpaces() {
      return check(await db.from('spaces').select('*').order('name')).map(toSpace)
    },
    async saveSpace(space) {
      const row = {
        name: space.name,
        type: space.type,
        description: space.description,
        location: space.location,
        capacity: space.capacity,
        is_active: space.isActive,
      }
      return toSpace(await save(db, 'spaces', space.id, row))
    },
    async listAllEquipment() {
      return check(await db.from('equipment').select('*').order('name')).map(toEquipment)
    },
    async saveEquipment(item) {
      const row = {
        name: item.name,
        description: item.description,
        total_quantity: item.totalQuantity,
        is_active: item.isActive,
      }
      return toEquipment(await save(db, 'equipment', item.id, row))
    },
    async listAvailabilityBlocks() {
      return check(await db.from('availability_blocks').select('*').order('start_date')).map(toBlock)
    },
    async createAvailabilityBlock(block) {
      const row = { space_id: block.spaceId, start_date: block.startDate, end_date: block.endDate, reason: block.reason }
      return toBlock(check(await db.from('availability_blocks').insert(row).select().single(), 422))
    },
    async deleteAvailabilityBlock(id) {
      check(await db.from('availability_blocks').delete().eq('id', id))
    },
  }
}
