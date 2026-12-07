import { useState } from 'react'
import { AdminBookings } from './AdminBookings'
import { AdminBlocks } from './AdminBlocks'
import { AdminEquipment } from './AdminEquipment'
import { AdminSpaces } from './AdminSpaces'

const TABS = {
  bookings: 'Buchungen',
  spaces: 'Plätze & Räume',
  equipment: 'Equipment',
  blocks: 'Verfügbarkeiten',
} as const

type Tab = keyof typeof TABS

export function AdminPage() {
  const [tab, setTab] = useState<Tab>('bookings')
  return (
    <section>
      <h1>Admin-Bereich</h1>
      <div className="tabs" role="tablist">
        {(Object.keys(TABS) as Tab[]).map((key) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>
            {TABS[key]}
          </button>
        ))}
      </div>
      {tab === 'bookings' && <AdminBookings />}
      {tab === 'spaces' && <AdminSpaces />}
      {tab === 'equipment' && <AdminEquipment />}
      {tab === 'blocks' && <AdminBlocks />}
    </section>
  )
}
