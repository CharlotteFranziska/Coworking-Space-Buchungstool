import type { EquipmentSelection, OccupiedRange } from '../lib/booking-rules'
import type { AppUser, AvailabilityBlock, Booking, Equipment, Space } from '../types'

export class ApiError extends Error {
  readonly status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export interface CreateBookingInput {
  spaceId: string
  startDate: string
  endDate: string
  notes?: string
  equipment?: EquipmentSelection[]
  /** Einzelner Sitzplatz im Raum; fehlt er, wird der ganze Raum gebucht. */
  seatNumber?: number
  recaptchaToken?: string
}

/** Freie Stückzahl je Equipment-ID im angefragten Zeitraum. */
export type EquipmentAvailability = Record<string, number>

export type NewSpace = Omit<Space, 'id'>
export type NewEquipment = Omit<Equipment, 'id'>
export type NewAvailabilityBlock = Omit<AvailabilityBlock, 'id'>

/** Schnittstelle zur Datenquelle. Implementiert von Supabase (produktiv) und einem In-Memory-Mock (Demo/Tests). */
export interface BookingApi {
  // Auth
  getCurrentUser(): Promise<AppUser | null>
  signIn(email: string, password: string): Promise<AppUser>
  signUp(email: string, password: string, fullName: string): Promise<void>
  signOut(): Promise<void>

  // Kunden
  listSpaces(): Promise<Space[]>
  getSpace(id: string): Promise<Space | null>
  getOccupiedRanges(start: string, end: string): Promise<OccupiedRange[]>
  listEquipment(): Promise<Equipment[]>
  getEquipmentAvailability(start: string, end: string): Promise<EquipmentAvailability>
  createBooking(input: CreateBookingInput): Promise<Booking>
  cancelBooking(bookingId: string): Promise<Booking>
  listMyBookings(): Promise<Booking[]>

  // Admin
  listAllBookings(): Promise<Booking[]>
  listAllSpaces(): Promise<Space[]>
  saveSpace(space: NewSpace & { id?: string }): Promise<Space>
  listAllEquipment(): Promise<Equipment[]>
  saveEquipment(equipment: NewEquipment & { id?: string }): Promise<Equipment>
  listAvailabilityBlocks(): Promise<AvailabilityBlock[]>
  createAvailabilityBlock(block: NewAvailabilityBlock): Promise<AvailabilityBlock>
  deleteAvailabilityBlock(id: string): Promise<void>
}
