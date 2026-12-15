import { SPACE_TYPE_LABELS } from '../types'

/** <option>-Liste aller Platztypen für ein <select>. */
export function SpaceTypeOptions() {
  return Object.entries(SPACE_TYPE_LABELS).map(([value, label]) => (
    <option key={value} value={value}>
      {label}
    </option>
  ))
}
