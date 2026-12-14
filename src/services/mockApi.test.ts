import { describe, expect, it } from 'vitest'
import { createMockApi, DEMO_EQUIPMENT, DEMO_SPACES } from './mockApi'

const today = () => '2027-03-01'
const desk = DEMO_SPACES[0].id
const desk2 = DEMO_SPACES[1].id
const desk3 = DEMO_SPACES[2].id
const webcam = { ...DEMO_EQUIPMENT[2], totalQuantity: 2 }

describe('MockApi', () => {
  it('legt Buchungen an und meldet sie als belegt', async () => {
    const api = createMockApi({ today })
    await api.createBooking({ spaceId: desk, startDate: '2027-03-02', endDate: '2027-03-03' })
    const occupied = await api.getOccupiedRanges('2027-03-01', '2027-03-31')
    expect(occupied).toEqual([{ spaceId: desk, start: '2027-03-02', end: '2027-03-03', seatNumber: null }])
  })

  it('bucht einzelne Sitzplätze in Räumen unabhängig voneinander', async () => {
    const api = createMockApi({ today })
    const room = DEMO_SPACES[3].id
    await api.createBooking({ spaceId: room, startDate: '2027-03-02', endDate: '2027-03-02', seatNumber: 1 })
    const second = await api.createBooking({ spaceId: room, startDate: '2027-03-02', endDate: '2027-03-02', seatNumber: 2 })
    expect(second.seatNumber).toBe(2)
    await expect(api.createBooking({ spaceId: room, startDate: '2027-03-02', endDate: '2027-03-02', seatNumber: 1 })).rejects.toMatchObject({
      status: 409,
      message: 'Dieser Sitzplatz ist im Zeitraum bereits belegt.',
    })
    // Ganzer Raum geht nicht mehr, solange einzelne Plätze belegt sind.
    await expect(api.createBooking({ spaceId: room, startDate: '2027-03-02', endDate: '2027-03-02' })).rejects.toMatchObject({ status: 409 })
  })

  it('lehnt Sitzplätze an Einzeltischen und jenseits der Kapazität ab', async () => {
    const api = createMockApi({ today })
    await expect(api.createBooking({ spaceId: desk, startDate: '2027-03-02', endDate: '2027-03-02', seatNumber: 1 })).rejects.toMatchObject({
      status: 422,
    })
    await expect(
      api.createBooking({ spaceId: DEMO_SPACES[4].id, startDate: '2027-03-02', endDate: '2027-03-02', seatNumber: 5 }),
    ).rejects.toMatchObject({ status: 422 })
  })

  it('verhindert Doppelbuchungen mit Status 409', async () => {
    const api = createMockApi({ today })
    await api.createBooking({ spaceId: desk, startDate: '2027-03-02', endDate: '2027-03-05' })
    await expect(api.createBooking({ spaceId: desk, startDate: '2027-03-05', endDate: '2027-03-06' })).rejects.toMatchObject({
      status: 409,
    })
  })

  it('gibt stornierte Zeiträume wieder frei', async () => {
    const api = createMockApi({ today })
    const booking = await api.createBooking({ spaceId: desk, startDate: '2027-03-02', endDate: '2027-03-02' })
    await api.cancelBooking(booking.id)
    await expect(api.createBooking({ spaceId: desk, startDate: '2027-03-02', endDate: '2027-03-02' })).resolves.toBeDefined()
  })

  it('blockiert Buchungen in Sperrzeiten', async () => {
    const api = createMockApi({ today })
    await api.createAvailabilityBlock({ spaceId: desk, startDate: '2027-03-10', endDate: '2027-03-12', reason: 'Wartung' })
    await expect(api.createBooking({ spaceId: desk, startDate: '2027-03-11', endDate: '2027-03-11' })).rejects.toMatchObject({
      status: 409,
    })
  })

  it('verlangt eine Anmeldung zum Buchen', async () => {
    const api = createMockApi({ today, user: null })
    await expect(api.createBooking({ spaceId: desk, startDate: '2027-03-02', endDate: '2027-03-02' })).rejects.toMatchObject({
      status: 401,
    })
  })

  it('erlaubt Admin-Funktionen nur für Admins', async () => {
    const api = createMockApi({ today, user: { id: 'u1', email: 'kunde@test.de', fullName: null, role: 'USER' } })
    await expect(api.listAllBookings()).rejects.toMatchObject({ status: 403 })
  })

  it('speichert gewähltes Equipment an der Buchung', async () => {
    const api = createMockApi({ today })
    const booking = await api.createBooking({
      spaceId: desk,
      startDate: '2027-03-02',
      endDate: '2027-03-02',
      equipment: [{ equipmentId: DEMO_EQUIPMENT[0].id, quantity: 2 }],
    })
    expect(booking.equipment).toEqual([{ equipmentId: DEMO_EQUIPMENT[0].id, name: 'Monitor 27"', quantity: 2 }])
  })

  it('berechnet freie Equipment-Stückzahl pro Tag', async () => {
    const api = createMockApi({ today, equipment: [webcam] })
    await api.createBooking({ spaceId: desk, startDate: '2027-03-02', endDate: '2027-03-02', equipment: [{ equipmentId: webcam.id, quantity: 1 }] })
    await api.createBooking({ spaceId: desk2, startDate: '2027-03-04', endDate: '2027-03-04', equipment: [{ equipmentId: webcam.id, quantity: 1 }] })
    // An keinem einzelnen Tag sind beide Webcams vergeben → 1 frei über den ganzen Zeitraum.
    expect(await api.getEquipmentAvailability('2027-03-02', '2027-03-04')).toEqual({ [webcam.id]: 1 })
  })

  it('verhindert Überbuchung von Equipment', async () => {
    const api = createMockApi({ today, equipment: [webcam] })
    await api.createBooking({ spaceId: desk, startDate: '2027-03-02', endDate: '2027-03-03', equipment: [{ equipmentId: webcam.id, quantity: 2 }] })
    await expect(
      api.createBooking({ spaceId: desk3, startDate: '2027-03-03', endDate: '2027-03-03', equipment: [{ equipmentId: webcam.id, quantity: 1 }] }),
    ).rejects.toMatchObject({ status: 409 })
    // Nach Stornierung wieder frei
    const [first] = await api.listMyBookings()
    await api.cancelBooking(first.id)
    expect(await api.getEquipmentAvailability('2027-03-03', '2027-03-03')).toEqual({ [webcam.id]: 2 })
  })
})
