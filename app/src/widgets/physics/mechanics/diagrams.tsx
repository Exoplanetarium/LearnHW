import { useId } from 'react'
import { offset, partName, radians, type Body, type DiagramForce, type Point } from './model'

export function Arrow({ from, angle, length, tone }: { from: Point; angle: number; length: number; tone: string }) {
  return (
    <g className={`mechanics-arrow mechanics-arrow--${tone}`} transform={`translate(${from.x} ${from.y}) rotate(${-angle % 360})`}>
      <line x2={length - 8} />
      <path d={`M ${length} 0 l -10 -5 v 10 Z`} />
    </g>
  )
}

const diagramOrigin = { x: 154, y: 147 }

function forceDirection(force: DiagramForce) {
  if (force.magnitude === 0) return 'Zero force'
  if (force.kind === 'gravity') return 'Vertically down'
  if (force.angle === null) return 'Direction unknown'
  if (force.kind === 'normal') return 'Perpendicular to the surface'
  const angle = ((force.angle % 360) + 360) % 360
  const rounded = Math.round(angle * 10) / 10 % 360
  if (rounded === 0) return 'Horizontally right'
  if (rounded === 90) return 'Vertically up'
  if (rounded === 180) return 'Horizontally left'
  if (rounded === 270) return 'Vertically down'
  return `${rounded}° counterclockwise from right`
}

export function FreeBodyDiagram({ body, forces }: { body: Body | undefined; forces: DiagramForce[] }) {
  const titleId = useId()
  const arrows = forces.flatMap(force => force.angle === null || force.magnitude === 0 ? [] : [{ ...force, angle: force.angle % 360 }])
    .map((force, index, all) => {
      const sameDirection = (other: typeof force) => Math.abs(Math.sin(radians(force.angle - other.angle) / 2)) < 0.001
      const nearby = all.slice(0, index).filter(sameDirection).length
      const count = all.filter(sameDirection).length
      return { ...force, length: 62 + 42 * nearby / Math.max(1, count - 1) }
    }).sort((a, b) => b.length - a.length)

  if (!body) return <p className="mechanics-empty">Add a body to inspect its forces.</p>

  return (
    <div className="mechanics-fbd">
      <svg className="mechanics-diagram mechanics-diagram--forces" viewBox="0 0 308 294" role="img" aria-labelledby={titleId}>
        <title id={titleId}>Free-body diagram for {partName(body)}. Force directions are listed beside the diagram.</title>
        {arrows.map(force => {
          const label = offset(diagramOrigin, force.angle, force.length + 14)
          return (
            <g key={force.id}>
              <Arrow from={diagramOrigin} angle={force.angle} length={force.length} tone={force.kind} />
              <text className="mechanics-force-symbol" x={label.x} y={label.y} textAnchor="middle" dominantBaseline="middle">{force.symbol}</text>
            </g>
          )
        })}
        <circle className="mechanics-fbd-origin" cx={diagramOrigin.x} cy={diagramOrigin.y} r={5} />
      </svg>
      <div>
        {forces.length > 0 && (
          <ul className="mechanics-force-list">
            {forces.map(force => (
              <li key={force.id}>
                <span className={`mechanics-force-key mechanics-force-key--${force.kind}`}>{force.symbol}</span>
                <span><strong>{force.name}</strong><small>{forceDirection(force)}
                  {force.magnitude != null && force.magnitude > 0 && ` · ${Number(force.magnitude.toPrecision(3))} N`}
                  {force.note && ` · ${force.note}`}</small></span>
              </li>
            ))}
          </ul>
        )}
        {arrows.length > 0 && <p className="mechanics-note">Arrow lengths are schematic.</p>}
        {forces.length === 0 && <p className="mechanics-note">No forces in this setup.</p>}
      </div>
    </div>
  )
}
