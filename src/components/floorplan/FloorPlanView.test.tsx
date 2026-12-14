import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { createMockApi, DEMO_SPACES } from '../../services/mockApi'
import { renderApp, TODAY } from '../../test/renderApp'

// Die 3D-Szene ist in src/test/setup.ts durch Knöpfe ersetzt („Szene: …“). Sie ist aria-hidden,
// daher werden diese Knöpfe per Text gesucht.
const [, , fixedDesk, alster, elbe, office] = DEMO_SPACES

describe('3D-Plan', () => {
  it('ist die Standardansicht, die Liste ist umschaltbar', async () => {
    const user = userEvent.setup()
    renderApp()
    expect(await screen.findByText('Szene: Flex Desk 1')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '3D-Plan' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryAllByRole('article')).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: 'Liste' }))
    expect(await screen.findAllByRole('article')).toHaveLength(DEMO_SPACES.length)
  })

  it('bucht per Klick auf einen Raum den ganzen Raum', async () => {
    const user = userEvent.setup()
    renderApp()
    await user.click(await screen.findByText('Szene: Meetingraum Elbe'))
    const card = screen.getByRole('article')
    expect(within(card).getByRole('heading', { name: 'Meetingraum Elbe' })).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: 'Ganzen Raum buchen' })).toHaveAttribute(
      'href',
      `/buchen/${elbe.id}?start=${TODAY}&mode=day&count=1`,
    )
  })

  it('bietet per Klick auf einen Stuhl genau diesen Platz an', async () => {
    const user = userEvent.setup()
    renderApp()
    await user.click(await screen.findByText('Szene: Meetingraum Alster Platz 3'))
    const card = screen.getByRole('article')
    expect(within(card).getByText('Platz 3')).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: 'Platz 3 buchen' })).toHaveAttribute(
      'href',
      `/buchen/${alster.id}?start=${TODAY}&mode=day&count=1&platz=3`,
    )
  })

  it('zeigt teilweise belegte Räume und sperrt belegte Stühle', async () => {
    const user = userEvent.setup()
    const api = createMockApi({ today: () => TODAY })
    await api.createBooking({ spaceId: office.id, startDate: TODAY, endDate: TODAY, seatNumber: 2 })
    renderApp('/', api)

    const list = await screen.findByRole('list')
    expect(within(list).getByRole('button', { name: /Private Office 1/ })).toHaveTextContent('3. OG · 2 von 3 frei')

    await user.click(screen.getByText('Szene: Private Office 1 Platz 2 (belegt)'))
    const card = screen.getByRole('article')
    expect(within(card).getByText('2 von 3 Plätzen frei')).toBeInTheDocument()
    expect(within(card).getByText(/ist im Zeitraum belegt/)).toBeInTheDocument()
    expect(within(card).queryByRole('link')).not.toBeInTheDocument()

    await user.click(screen.getByText('Szene: Private Office 1 Platz 1'))
    expect(within(screen.getByRole('article')).getByRole('link', { name: 'Platz 1 buchen' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Ganzen Raum buchen' })).not.toBeInTheDocument()
  })

  it('filtert die Liste nach Etage und zeigt belegte Plätze', async () => {
    const user = userEvent.setup()
    const api = createMockApi({ today: () => TODAY })
    await api.createBooking({ spaceId: fixedDesk.id, startDate: TODAY, endDate: TODAY })
    renderApp('/', api)

    await user.click(await screen.findByRole('button', { name: '2. OG' }))
    const list = screen.getByRole('list')
    expect(within(list).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Meetingraum Alster2. OG · frei',
      'Meetingraum Elbe2. OG · frei',
      'Fixed Desk A2. OG · belegt',
    ])

    await user.click(within(list).getByRole('button', { name: /Fixed Desk A/ }))
    expect(within(screen.getByRole('article')).getByText('Belegt')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Buchen' })).not.toBeInTheDocument()
  })

  it('blendet per Typfilter ausgeschlossene Plätze aus der Liste aus', async () => {
    const user = userEvent.setup()
    renderApp()
    await screen.findByRole('list')
    await user.selectOptions(screen.getByLabelText('Typ'), 'MEETING_ROOM')
    expect(within(screen.getByRole('list')).getAllByRole('button')).toHaveLength(2)
  })
})
