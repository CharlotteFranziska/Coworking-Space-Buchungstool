import { MAX_EQUIPMENT_QUANTITY } from '../lib/booking-rules'
import type { EquipmentAvailability } from '../services/api'
import type { Equipment } from '../types'

interface Props {
  equipment: Equipment[]
  /** Freie Stückzahl im gewählten Zeitraum; undefined, solange sie lädt. */
  availability: EquipmentAvailability | undefined
  value: Record<string, number>
  onChange(value: Record<string, number>): void
}

/** Auswahl von Equipment mit Menge, begrenzt auf die im Zeitraum freien Stück. */
export function EquipmentPicker({ equipment, availability, value, onChange }: Props) {
  if (equipment.length === 0) return null

  return (
    <fieldset className="equipment">
      <legend>Equipment (optional)</legend>
      {equipment.map((item) => {
        const free = availability?.[item.id] ?? item.totalQuantity
        const max = Math.min(free, MAX_EQUIPMENT_QUANTITY)
        const quantity = value[item.id] ?? 0
        return (
          <div className="equipment-row" key={item.id}>
            <span className="name">
              {item.name}
              {item.description && <span className="muted"> · {item.description}</span>}
            </span>
            <span className="muted">{free > 0 ? `${free} frei` : 'ausgebucht'}</span>
            <input
              type="number"
              aria-label={`Anzahl ${item.name}`}
              min={0}
              max={max}
              value={quantity}
              disabled={max === 0 && quantity === 0}
              onChange={(e) => {
                const next = Math.max(0, Math.min(max, Math.floor(Number(e.target.value) || 0)))
                onChange({ ...value, [item.id]: next })
              }}
            />
          </div>
        )
      })}
    </fieldset>
  )
}
