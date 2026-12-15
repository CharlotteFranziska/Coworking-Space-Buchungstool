import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DEMO_EQUIPMENT, DEMO_SPACES } from '../services/mockApi'
import { BookingForm } from './BookingForm'

const space = DEMO_SPACES[0]
const [monitor, headset] = DEMO_EQUIPMENT

function setup({
  onSubmit = vi.fn().mockResolvedValue(undefined),
  availability = { [monitor.id]: 2, [headset.id]: 0 },
} = {}) {
  render(
    <BookingForm
      space={space}
      equipment={[monitor, headset]}
      today="2027-03-01"
      initialPeriod={{ start: '2027-03-02', mode: 'day', count: 1 }}
      getEquipmentAvailability={vi.fn().mockResolvedValue(availability)}
      onSubmit={onSubmit}
    />,
  )
  return { onSubmit, user: userEvent.setup() }
}

describe('BookingForm', () => {
  it('zeigt den Zeitraum im Ticket an', () => {
    setup()
    expect(screen.getByText('02.03.2027')).toBeInTheDocument()
    expect(screen.getByText('Dienstag')).toBeInTheDocument()
    expect(screen.getByText('1 Tag', { selector: '.ticket-line strong' })).toBeInTheDocument()
  })

  it('berechnet wochenweise Zeiträume', async () => {
    const { user } = setup()
    await user.selectOptions(screen.getByLabelText('Einheit'), 'week')
    expect(screen.getByText('7 Tage')).toBeInTheDocument()
    expect(screen.getByText('08.03.2027')).toBeInTheDocument()
  })

  it('setzt die Dauer per Schnellauswahl und markiert den Zeitraum im Kalender', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: '2 Wochen' }))
    expect(screen.getByRole('button', { name: '2 Wochen' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('14 Tage')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Dienstag, 2\. März 2027/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /Montag, 15\. März 2027/ })).toHaveClass('in-range', 'range-end')
  })

  it('wählt den Starttag im Kalender', async () => {
    const { user } = setup()
    expect(screen.getByRole('button', { name: /Montag, 1\. März 2027/ })).toHaveClass('today')
    await user.click(screen.getByRole('button', { name: /Mittwoch, 10\. März 2027/ }))
    expect(screen.getByLabelText('Ab')).toHaveValue('2027-03-10')
    expect(screen.getByText('10.03.2027')).toBeInTheDocument()
  })

  it('blättert im Kalender und markiert belegte Tage', async () => {
    const occupied = [{ spaceId: space.id, start: '2027-04-05', end: '2027-04-06', seatNumber: null }]
    render(
      <BookingForm
        space={space}
        equipment={[]}
        today="2027-03-01"
        initialPeriod={{ start: '2027-03-02', mode: 'day', count: 1 }}
        getEquipmentAvailability={vi.fn().mockResolvedValue({})}
        getOccupiedRanges={vi.fn().mockResolvedValue(occupied)}
        onSubmit={vi.fn()}
      />,
    )
    const user = userEvent.setup()
    expect(screen.getByRole('button', { name: 'Vorheriger Monat' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Nächster Monat' }))
    expect(screen.getByText('April 2027')).toBeInTheDocument()
    const soldOut = await screen.findByRole('button', { name: /5\. April 2027, komplett ausgebucht/ })
    expect(soldOut).toHaveClass('day-busy')
    expect(soldOut).toHaveAttribute('aria-disabled', 'true')
    expect(soldOut).toHaveAttribute('data-tooltip', 'komplett ausgebucht')
    await user.click(soldOut)
    expect(screen.getByLabelText('Ab')).toHaveValue('2027-03-02')
    await user.click(screen.getByRole('button', { name: 'Mittwoch, 7. April 2027' }))
    expect(screen.getByLabelText('Ab')).toHaveValue('2027-04-07')
  })

  it('erhöht die Equipment-Menge per Plus-Knopf', async () => {
    const { user } = setup()
    await screen.findByText('2 frei')
    await user.click(screen.getByRole('button', { name: 'Mehr Monitor 27"' }))
    await user.click(screen.getByRole('button', { name: 'Mehr Monitor 27"' }))
    expect(screen.getByLabelText('Anzahl Monitor 27"')).toHaveValue(2)
    expect(screen.getByRole('button', { name: 'Mehr Monitor 27"' })).toBeDisabled()
  })

  it('zeigt freie Stückzahlen und sperrt ausgebuchtes Equipment', async () => {
    setup()
    expect(await screen.findByText('2 frei')).toBeInTheDocument()
    expect(screen.getByText('ausgebucht')).toBeInTheDocument()
    expect(screen.getByLabelText('Anzahl Headset')).toBeDisabled()
    expect(screen.getByLabelText('Anzahl Monitor 27"')).toHaveAttribute('max', '2')
  })

  it('sendet eine Buchung mit Equipment ab', async () => {
    const { user, onSubmit } = setup()
    await screen.findByText('2 frei')
    const monitorInput = screen.getByLabelText('Anzahl Monitor 27"')
    await user.clear(monitorInput)
    await user.type(monitorInput, '2')
    expect(screen.getByText('2× Monitor 27"')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Notiz (optional)'), 'Nahe Fenster')
    await user.click(screen.getByRole('button', { name: 'Verbindlich buchen' }))
    expect(onSubmit).toHaveBeenCalledWith({
      spaceId: space.id,
      startDate: '2027-03-02',
      endDate: '2027-03-02',
      notes: 'Nahe Fenster',
      equipment: [{ equipmentId: monitor.id, quantity: 2 }],
    })
  })

  it('begrenzt die Menge auf die freien Stück', async () => {
    const { user } = setup()
    await screen.findByText('2 frei')
    const monitorInput = screen.getByLabelText('Anzahl Monitor 27"')
    await user.clear(monitorInput)
    await user.type(monitorInput, '5')
    expect(monitorInput).toHaveValue(2)
  })

  it('sendet ohne Equipment kein equipment-Feld', async () => {
    const { user, onSubmit } = setup()
    await user.click(screen.getByRole('button', { name: 'Verbindlich buchen' }))
    expect(onSubmit).toHaveBeenCalledWith({ spaceId: space.id, startDate: '2027-03-02', endDate: '2027-03-02', notes: undefined, equipment: undefined })
  })

  it('zeigt Validierungsfehler und sendet nicht ab', async () => {
    const { user, onSubmit } = setup()
    const start = screen.getByLabelText('Ab')
    await user.clear(start)
    await user.type(start, '2027-02-01')
    await user.click(screen.getByRole('button', { name: 'Verbindlich buchen' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Buchungen in der Vergangenheit sind nicht möglich.')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('zeigt Serverfehler an (z. B. Doppelbuchung)', async () => {
    const { user } = setup({ onSubmit: vi.fn().mockRejectedValue(new Error('Der Zeitraum ist bereits belegt.')) })
    await user.click(screen.getByRole('button', { name: 'Verbindlich buchen' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Der Zeitraum ist bereits belegt.')
  })

  describe('Räume mit mehreren Plätzen', () => {
    const room = DEMO_SPACES[4] // Meetingraum Elbe, 4 Plätze

    function setupRoom(occupied: { spaceId: string; start: string; end: string; seatNumber: number | null }[] = []) {
      const onSubmit = vi.fn().mockResolvedValue(undefined)
      render(
        <BookingForm
          space={room}
          equipment={[]}
          today="2027-03-01"
          initialPeriod={{ start: '2027-03-02', mode: 'day', count: 1 }}
          getEquipmentAvailability={vi.fn().mockResolvedValue({})}
          getOccupiedRanges={vi.fn().mockResolvedValue(occupied)}
          onSubmit={onSubmit}
        />,
      )
      return { onSubmit, user: userEvent.setup() }
    }

    it('bucht standardmäßig den ganzen Raum', async () => {
      const { onSubmit, user } = setupRoom()
      expect(screen.getByLabelText(/Ganzen Raum/)).toBeChecked()
      await user.click(screen.getByRole('button', { name: 'Verbindlich buchen' }))
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ spaceId: room.id, seatNumber: undefined }))
    })

    it('bucht einen einzelnen Platz und sperrt belegte Plätze', async () => {
      const { onSubmit, user } = setupRoom([{ spaceId: room.id, start: '2027-03-02', end: '2027-03-02', seatNumber: 1 }])
      expect(await screen.findByText(/3 von 4 frei/)).toBeInTheDocument()
      await user.click(screen.getByLabelText(/Einzelnen Platz/))
      expect(screen.getByRole('button', { name: 'Platz 2' })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByRole('button', { name: 'Platz 1 (belegt)' })).toBeDisabled()
      await user.click(screen.getByRole('button', { name: 'Platz 4' }))
      expect(screen.getByText('Platz 4', { selector: '.ticket-sub' })).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Verbindlich buchen' }))
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ seatNumber: 4 }))
    })

    it('verhindert die Raumbuchung, wenn schon Plätze belegt sind', async () => {
      const { onSubmit, user } = setupRoom([{ spaceId: room.id, start: '2027-03-02', end: '2027-03-02', seatNumber: 3 }])
      await screen.findByText(/im Zeitraum nicht komplett frei/)
      await user.click(screen.getByRole('button', { name: 'Verbindlich buchen' }))
      expect(screen.getByRole('alert')).toHaveTextContent('Bitte einen einzelnen Platz wählen.')
      expect(onSubmit).not.toHaveBeenCalled()
    })

    it('zeigt an Einzeltischen keine Platzauswahl', () => {
      setup()
      expect(screen.queryByText('Was möchtest du buchen?')).not.toBeInTheDocument()
    })
  })
})
