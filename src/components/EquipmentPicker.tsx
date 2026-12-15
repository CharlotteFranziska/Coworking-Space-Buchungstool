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

/** Auswahl von Equipment als Kacheln mit Mengen-Stepper, begrenzt auf die im Zeitraum freien Stück. */
export function EquipmentPicker({ equipment, availability, value, onChange }: Props) {
  if (equipment.length === 0) return null

  return (
    <fieldset className="booking-panel equipment">
      <legend className="panel-title">
        Equipment dazubuchen <span className="muted">(optional)</span>
      </legend>
      <div className="equipment-grid">
        {equipment.map((item) => {
          const free = availability?.[item.id] ?? item.totalQuantity
          const max = Math.min(free, MAX_EQUIPMENT_QUANTITY)
          const quantity = value[item.id] ?? 0
          const set = (n: number) => onChange({ ...value, [item.id]: Math.max(0, Math.min(max, Math.floor(n) || 0)) })
          const soldOut = max === 0 && quantity === 0
          const classes = ['equipment-tile']
          if (quantity > 0) classes.push('selected')
          if (soldOut) classes.push('sold-out')
          return (
            <div className={classes.join(' ')} key={item.id}>
              <div className="equipment-text">
                <strong>{item.name}</strong>
                {item.description && <span className="muted">{item.description}</span>}
              </div>
              <div className="equipment-foot">
                <span className={free > 0 ? 'equipment-free' : 'equipment-out'}>{free > 0 ? `${free} frei` : 'ausgebucht'}</span>
                <div className="stepper">
                  <button type="button" aria-label={`Weniger ${item.name}`} disabled={quantity === 0} onClick={() => set(quantity - 1)}>
                    −
                  </button>
                  <input
                    type="number"
                    aria-label={`Anzahl ${item.name}`}
                    min={0}
                    max={max}
                    value={quantity}
                    disabled={soldOut}
                    onChange={(e) => set(Number(e.target.value))}
                  />
                  <button type="button" aria-label={`Mehr ${item.name}`} disabled={quantity >= max} onClick={() => set(quantity + 1)}>
                    +
                  </button>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </fieldset>
  )
}
