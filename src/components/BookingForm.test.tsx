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
  it('zeigt den Zeitraum an', () => {
    setup()
    expect(screen.getByText('02.03.2027')).toBeInTheDocument()
    expect(screen.getByText('(1 Tag)', { exact: false })).toBeInTheDocument()
  })

  it('berechnet wochenweise Zeiträume', async () => {
    const { user } = setup()
    await user.selectOptions(screen.getByLabelText('Einheit'), 'week')
    expect(screen.getByText('(7 Tage)', { exact: false })).toBeInTheDocument()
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
      const select = screen.getByLabelText('Platz')
      expect(select).toHaveValue('2')
      expect(screen.getByRole('option', { name: 'Platz 1 (belegt)' })).toBeDisabled()
      await user.selectOptions(select, '4')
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
