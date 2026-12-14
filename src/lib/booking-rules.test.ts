import { describe, expect, it } from 'vitest'
import {
  addDays,
  buildRange,
  busySeats,
  countDays,
  isIsoDate,
  isSeatAvailable,
  isSpaceAvailable,
  rangesOverlap,
  supportsSeatBooking,
  validateBookingRequest,
  type OccupiedRange,
} from './booking-rules'

const SPACE = '00000000-0000-4000-8000-000000000001'
const TODAY = '2027-03-01'

describe('Datumshilfen', () => {
  it('erkennt gültige ISO-Daten', () => {
    expect(isIsoDate('2027-02-28')).toBe(true)
    expect(isIsoDate('2027-02-30')).toBe(false)
    expect(isIsoDate('01.03.2027')).toBe(false)
    expect(isIsoDate(undefined)).toBe(false)
  })

  it('addiert Tage über Monats- und Jahresgrenzen', () => {
    expect(addDays('2027-02-27', 2)).toBe('2027-03-01')
    expect(addDays('2027-12-31', 1)).toBe('2028-01-01')
  })

  it('zählt Tage inklusive Start und Ende', () => {
    expect(countDays({ start: '2027-03-01', end: '2027-03-01' })).toBe(1)
    expect(countDays({ start: '2027-03-01', end: '2027-03-07' })).toBe(7)
  })
})

describe('buildRange', () => {
  it('berechnet tageweise Zeiträume', () => {
    expect(buildRange('2027-03-01', 'day', 3)).toEqual({ start: '2027-03-01', end: '2027-03-03' })
  })

  it('berechnet wochenweise Zeiträume', () => {
    expect(buildRange('2027-03-01', 'week', 2)).toEqual({ start: '2027-03-01', end: '2027-03-14' })
  })
})

describe('Verfügbarkeit', () => {
  const occupied = [{ spaceId: SPACE, start: '2027-03-10', end: '2027-03-12' }]

  it('erkennt Überschneidungen inklusive Randtagen', () => {
    expect(rangesOverlap({ start: '2027-03-12', end: '2027-03-13' }, occupied[0])).toBe(true)
    expect(rangesOverlap({ start: '2027-03-13', end: '2027-03-14' }, occupied[0])).toBe(false)
  })

  it('verhindert Doppelbuchungen desselben Platzes', () => {
    expect(isSpaceAvailable(SPACE, { start: '2027-03-08', end: '2027-03-10' }, occupied)).toBe(false)
    expect(isSpaceAvailable(SPACE, { start: '2027-03-01', end: '2027-03-09' }, occupied)).toBe(true)
  })

  it('ignoriert Belegungen anderer Plätze', () => {
    expect(isSpaceAvailable('other', { start: '2027-03-10', end: '2027-03-10' }, occupied)).toBe(true)
  })
})

describe('validateBookingRequest', () => {
  const valid = { spaceId: SPACE, startDate: '2027-03-02', endDate: '2027-03-05' }

  it('akzeptiert eine gültige Anfrage', () => {
    expect(validateBookingRequest(valid, TODAY)).toEqual([])
  })

  it('lehnt ungültige Eingaben ab', () => {
    expect(validateBookingRequest(null, TODAY)).toEqual(['Ungültige Anfrage.'])
    expect(validateBookingRequest({ ...valid, spaceId: 'abc' }, TODAY)).toContain('Bitte einen gültigen Arbeitsplatz wählen.')
    expect(validateBookingRequest({ ...valid, startDate: 'morgen' }, TODAY)).toContain('Startdatum ist ungültig.')
  })

  it('lehnt vertauschte Daten ab', () => {
    expect(validateBookingRequest({ ...valid, startDate: '2027-03-05', endDate: '2027-03-02' }, TODAY)).toContain(
      'Das Enddatum darf nicht vor dem Startdatum liegen.',
    )
  })

  it('lehnt Buchungen in der Vergangenheit ab', () => {
    expect(validateBookingRequest({ ...valid, startDate: '2027-02-28' }, TODAY)).toContain(
      'Buchungen in der Vergangenheit sind nicht möglich.',
    )
  })

  it('begrenzt Dauer, Vorlauf und Notizlänge', () => {
    expect(validateBookingRequest({ ...valid, endDate: '2027-07-01' }, TODAY)[0]).toMatch(/höchstens 91 Tage/)
    expect(validateBookingRequest({ ...valid, startDate: '2028-04-01', endDate: '2028-04-02' }, TODAY)[0]).toMatch(/im Voraus/)
    expect(validateBookingRequest({ ...valid, notes: 'x'.repeat(501) }, TODAY)[0]).toMatch(/Notiz/)
  })

  it('akzeptiert gültige Equipment-Auswahl', () => {
    const equipment = [{ equipmentId: '00000000-0000-4000-9000-000000000001', quantity: 2 }]
    expect(validateBookingRequest({ ...valid, equipment }, TODAY)).toEqual([])
  })

  it('lehnt ungültige Equipment-Auswahl ab', () => {
    const id = '00000000-0000-4000-9000-000000000001'
    expect(validateBookingRequest({ ...valid, equipment: 'Monitor' }, TODAY)).toEqual(['Equipment-Auswahl ist ungültig.'])
    expect(validateBookingRequest({ ...valid, equipment: [{ equipmentId: 'x', quantity: 1 }] }, TODAY)).toEqual([
      'Equipment-Auswahl ist ungültig.',
    ])
    expect(validateBookingRequest({ ...valid, equipment: [{ equipmentId: id, quantity: 0 }] }, TODAY)[0]).toMatch(/Menge/)
    expect(validateBookingRequest({ ...valid, equipment: [{ equipmentId: id, quantity: 1.5 }] }, TODAY)[0]).toMatch(/Menge/)
    expect(
      validateBookingRequest({ ...valid, equipment: [{ equipmentId: id, quantity: 1 }, { equipmentId: id, quantity: 1 }] }, TODAY),
    ).toEqual(['Equipment wurde doppelt ausgewählt.'])
  })

  it('prüft den Sitzplatz', () => {
    expect(validateBookingRequest({ ...valid, seatNumber: 3 }, TODAY)).toEqual([])
    expect(validateBookingRequest({ ...valid, seatNumber: null }, TODAY)).toEqual([])
    expect(validateBookingRequest({ ...valid, seatNumber: 0 }, TODAY)).toEqual(['Der gewählte Sitzplatz ist ungültig.'])
    expect(validateBookingRequest({ ...valid, seatNumber: '2' }, TODAY)).toEqual(['Der gewählte Sitzplatz ist ungültig.'])
  })
})

describe('Sitzplätze', () => {
  const room = { id: 'r1', type: 'MEETING_ROOM', capacity: 4 }
  const week = { start: '2027-03-01', end: '2027-03-07' }

  it('erlaubt Sitzplatzbuchung nur in Räumen mit mehreren Plätzen', () => {
    expect(supportsSeatBooking(room)).toBe(true)
    expect(supportsSeatBooking({ type: 'DESK', capacity: 1 })).toBe(false)
    expect(supportsSeatBooking({ type: 'PRIVATE_OFFICE', capacity: 1 })).toBe(false)
  })

  it('belegt nur den gebuchten Sitzplatz, aber den ganzen Raum für Raumbuchungen', () => {
    const seat2: OccupiedRange = { spaceId: 'r1', start: '2027-03-03', end: '2027-03-03', seatNumber: 2 }
    expect(isSeatAvailable('r1', 1, week, [seat2])).toBe(true)
    expect(isSeatAvailable('r1', 2, week, [seat2])).toBe(false)
    expect(isSpaceAvailable('r1', week, [seat2])).toBe(false)
    expect(busySeats(room, week, [seat2])).toEqual([2])

    const whole: OccupiedRange = { spaceId: 'r1', start: '2027-03-03', end: '2027-03-03', seatNumber: null }
    expect(busySeats(room, week, [whole])).toEqual([1, 2, 3, 4])
    expect(busySeats(room, { start: '2027-03-04', end: '2027-03-05' }, [whole, seat2])).toEqual([])
  })
})
