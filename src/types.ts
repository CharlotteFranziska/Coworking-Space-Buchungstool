export type SpaceType = 'DESK' | 'MEETING_ROOM' | 'PRIVATE_OFFICE'
export type BookingStatus = 'PENDING' | 'CONFIRMED' | 'CANCELLED'
export type Role = 'USER' | 'ADMIN'

export interface Space {
  id: string
  name: string
  type: SpaceType
  description: string | null
  location: string | null
  capacity: number
  isActive: boolean
}

export interface Equipment {
  id: string
  name: string
  description: string | null
  totalQuantity: number
  isActive: boolean
}

export interface BookedEquipment {
  equipmentId: string
  name: string
  quantity: number
}

export interface Booking {
  id: string
  userId: string
  spaceId: string
  startDate: string
  endDate: string
  status: BookingStatus
  /** Gebuchter Sitzplatz in einem Raum; null = ganzer Platz/Raum. */
  seatNumber: number | null
  notes: string | null
  createdAt: string
  space?: Pick<Space, 'id' | 'name' | 'type'>
  equipment: BookedEquipment[]
  userEmail?: string
}

export interface AvailabilityBlock {
  id: string
  spaceId: string
  startDate: string
  endDate: string
  reason: string | null
}

export interface AppUser {
  id: string
  email: string
  fullName: string | null
  role: Role
}

export const SPACE_TYPE_LABELS: Record<SpaceType, string> = {
  DESK: 'Arbeitsplatz',
  MEETING_ROOM: 'Meetingraum',
  PRIVATE_OFFICE: 'Privatbüro',
}

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  PENDING: 'Ausstehend',
  CONFIRMED: 'Bestätigt',
  CANCELLED: 'Storniert',
}
