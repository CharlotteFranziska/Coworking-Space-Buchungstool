import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { DEMO_ACCOUNTS } from './services'
import { createMockApi, DEMO_SPACES } from './services/mockApi'
import { renderApp, TODAY } from './test/renderApp'

describe('App', () => {
  it('zeigt alle Plätze mit Verfügbarkeit', async () => {
    renderApp('/?ansicht=liste')
    expect(await screen.findByRole('heading', { name: 'Flex Desk 1' })).toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(DEMO_SPACES.length)
    expect(screen.getAllByText('Verfügbar')).toHaveLength(DEMO_SPACES.length)
  })

  it('filtert nach Typ', async () => {
    const user = userEvent.setup()
    renderApp('/?ansicht=liste')
    await screen.findByRole('heading', { name: 'Flex Desk 1' })
    await user.selectOptions(screen.getByLabelText('Typ'), 'MEETING_ROOM')
    expect(screen.getAllByRole('article')).toHaveLength(2)
  })

  it('markiert belegte Plätze', async () => {
    const api = createMockApi({ today: () => TODAY })
    await api.createBooking({ spaceId: DEMO_SPACES[0].id, startDate: TODAY, endDate: TODAY })
    renderApp('/?ansicht=liste', api)
    const card = (await screen.findByRole('heading', { name: 'Flex Desk 1' })).closest('article')!
    expect(await within(card).findByText('Belegt')).toBeInTheDocument()
  })

  it('führt durch Buchung mit Equipment und Bestätigung', async () => {
    const user = userEvent.setup()
    const { api } = renderApp(`/buchen/${DEMO_SPACES[3].id}?start=2027-03-08&mode=week&count=1`)
    expect(await screen.findByRole('heading', { name: 'Meetingraum Alster buchen' })).toBeInTheDocument()
    const webcam = await screen.findByLabelText('Anzahl Webcam')
    await user.clear(webcam)
    await user.type(webcam, '1')
    await user.click(screen.getByRole('button', { name: 'Verbindlich buchen' }))
    expect(await screen.findByRole('heading', { name: 'Buchung bestätigt' })).toBeInTheDocument()
    expect(screen.getByText(/08\.03\.2027 – 14\.03\.2027/)).toBeInTheDocument()
    expect(screen.getByText('Equipment: Webcam')).toBeInTheDocument()
    const [booking] = await api.listMyBookings()
    expect(booking.equipment).toEqual([expect.objectContaining({ name: 'Webcam', quantity: 1 })])
  })

  it('bucht einen einzelnen Sitzplatz aus dem 3D-Plan', async () => {
    const user = userEvent.setup()
    const office = DEMO_SPACES[5]
    const { api } = renderApp(`/buchen/${office.id}?start=2027-03-08&mode=day&count=1&platz=2`)
    expect(await screen.findByRole('heading', { name: 'Private Office 1 buchen' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Platz 2' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Platz 2', { selector: '.ticket-sub' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Verbindlich buchen' }))
    expect(await screen.findByRole('heading', { name: 'Buchung bestätigt' })).toBeInTheDocument()
    expect(screen.getByText('Private Office 1, Platz 2')).toBeInTheDocument()
    const [booking] = await api.listMyBookings()
    expect(booking.seatNumber).toBe(2)
  })

  it('leitet nicht angemeldete Nutzer zum Login', async () => {
    renderApp(`/buchen/${DEMO_SPACES[0].id}`, createMockApi({ user: null }))
    expect(await screen.findByRole('heading', { name: 'Anmelden' })).toBeInTheDocument()
  })

  it('meldet per Demo-Button mit dem Demo-Konto an', async () => {
    const user = userEvent.setup()
    const api = createMockApi({ user: null })
    renderApp('/login', api)
    await user.click(await screen.findByRole('button', { name: 'Als Kunde anmelden' }))
    expect((await api.getCurrentUser())?.email).toBe(DEMO_ACCOUNTS[0].email)
  })

  it('sperrt den Admin-Bereich für normale Nutzer', async () => {
    renderApp('/admin', createMockApi({ user: { id: 'u1', email: 'kunde@test.de', fullName: null, role: 'USER' } }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Kein Zugriff')
  })

  it('zeigt Admins alle Buchungen', async () => {
    const api = createMockApi({ today: () => TODAY })
    await api.createBooking({ spaceId: DEMO_SPACES[1].id, startDate: '2027-03-03', endDate: '2027-03-04' })
    renderApp('/admin', api)
    expect(await screen.findByRole('cell', { name: 'Flex Desk 2' })).toBeInTheDocument()
  })

  it('lässt Admins Equipment anlegen', async () => {
    const user = userEvent.setup()
    const { api } = renderApp('/admin')
    await user.click(await screen.findByRole('tab', { name: 'Equipment' }))
    const form = screen.getByRole('form', { name: 'Neues Equipment anlegen' })
    await user.type(within(form).getByLabelText('Name'), 'Beamer')
    await user.click(within(form).getByRole('button', { name: 'Anlegen' }))
    expect(await screen.findByText('Beamer')).toBeInTheDocument()
    expect((await api.listEquipment()).map((e) => e.name)).toContain('Beamer')
  })
})
