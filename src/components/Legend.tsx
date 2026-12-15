/** Farblegende unter Kalender und Sitzplan. `swatch` ist die Endung der CSS-Klasse `swatch-…`. */
export function Legend({ items }: { items: [swatch: string, label: string][] }) {
  return (
    <div className="calendar-legend">
      {items.map(([swatch, label]) => (
        <span key={swatch}>
          <span className={`legend-swatch swatch-${swatch}`} />
          {label}
        </span>
      ))}
    </div>
  )
}
