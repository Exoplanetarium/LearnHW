import { useId } from 'react'
import { partName, radians, readNumber, surfaceAngle, type Body, type DiagramForce, type EventMarker, type Surface } from './model'

type Point = { x: number; y: number }

function offset(origin: Point, degrees: number, distance: number): Point {
  const angle = radians(degrees % 360)
  return { x: origin.x + distance * Math.cos(angle), y: origin.y - distance * Math.sin(angle) }
}

function Arrow({ from, angle, length, tone }: { from: Point; angle: number; length: number; tone: string }) {
  return (
    <g className={`mechanics-arrow mechanics-arrow--${tone}`} transform={`translate(${from.x} ${from.y}) rotate(${-angle % 360})`}>
      <line x2={length - 8} />
      <path d={`M ${length} 0 l -10 -5 v 10 Z`} />
    </g>
  )
}

export function SceneDiagram({ body, surface, events, moment, separates }: {
  body: Body | undefined
  surface: Surface | undefined
  events: EventMarker[]
  moment: EventMarker | undefined
  separates: boolean
}) {
  const titleId = useId()
  const givenAngle = surface ? surfaceAngle(surface) : 0
  const angle = givenAngle ?? 0
  const center = { x: 240, y: 138 }
  const halfLength = Math.min(158, 82 / Math.abs(Math.sin(radians(angle))))
  const left = offset(center, -angle, -halfLength)
  const right = offset(center, -angle, halfLength)
  const baseY = Math.max(left.y, right.y)
  const markers = events.flatMap(event => {
    const distance = readNumber(event.distance)
    return distance === null ? [] : [{ event, distance }]
  })
  const scale = Math.max(1, ...markers.map(marker => Math.abs(marker.distance)))
  const start = Math.min(0, ...markers.map(marker => marker.distance / scale))
  const end = Math.max(0, ...markers.map(marker => marker.distance / scale))
  const position = (distance: number) => {
    const fraction = start === end ? 0.24 : 0.18 + 0.64 * (distance / scale - start) / (end - start)
    return offset(center, -angle, (2 * fraction - 1) * halfLength)
  }
  const displacement = moment ? readNumber(moment.distance) : 0
  const release = position(0)
  const footing = position(separates || givenAngle === null ? 0 : displacement ?? 0)
  const block = offset(footing, 90 - angle, surface && separates ? 52 : 0)
  const axisOrigin = { x: 39, y: 224 }
  const xLabel = offset(axisOrigin, -angle, 45)
  const yLabel = offset(axisOrigin, 90 - angle, 45)

  if (!surface && !body) return <p className="mechanics-empty">Add a body or surface to draw the setup.</p>

  return (
    <svg className="mechanics-diagram" viewBox="0 0 480 304" role="img" aria-labelledby={titleId}>
      <title id={titleId}>{body ? partName(body) : 'Surface'}{surface && body ? ` on ${partName(surface)}` : ''}. {moment ? partName(moment) : 'Release'}. Schematic side view.</title>
      {surface && (
        <>
          <path className="mechanics-surface-fill" d={`M ${left.x} ${left.y} L ${right.x} ${right.y} V ${baseY + 12} H ${left.x} Z`} />
          <line className="mechanics-surface-line" x1={left.x} y1={left.y} x2={right.x} y2={right.y} />
          <text className="mechanics-diagram-label" x={center.x} y={baseY + 29} textAnchor="middle">{partName(surface)} · {givenAngle === null ? 'Angle unknown' : `${Math.abs(givenAngle)}°`}</text>
        </>
      )}
      {body && givenAngle !== null && (
        <>
          {!surface && <line className="mechanics-reference" x1={left.x} y1={left.y} x2={right.x} y2={right.y} />}
          <circle className="mechanics-release-point" cx={release.x} cy={release.y} r={4} />
          {markers.map(({ event, distance }) => {
            const point = position(distance)
            return <circle key={event.id} className={`mechanics-event-point${event.id === moment?.id ? ' is-active' : ''}`} cx={point.x} cy={point.y} r={6}><title>{partName(event)}</title></circle>
          })}
        </>
      )}
      {body && (
        <g transform={`translate(${block.x} ${block.y}) rotate(${angle})`}>
          <rect className="mechanics-block" x={-27} y={-39} width={54} height={39} />
          <circle className="mechanics-origin" cx={0} cy={-20} r={3} />
        </g>
      )}
      {givenAngle !== null && (
        <g>
          <Arrow from={axisOrigin} angle={-angle} length={34} tone="axis" />
          <Arrow from={axisOrigin} angle={90 - angle} length={34} tone="axis" />
          <text className="mechanics-diagram-label" x={xLabel.x} y={xLabel.y} textAnchor="middle" dominantBaseline="middle">+x</text>
          <text className="mechanics-diagram-label" x={yLabel.x} y={yLabel.y} textAnchor="middle" dominantBaseline="middle">+y</text>
        </g>
      )}
    </svg>
  )
}

const diagramOrigin = { x: 154, y: 147 }

function forceDirection(force: DiagramForce) {
  if (force.kind === 'gravity') return 'Vertically down'
  if (force.kind === 'normal') return 'Perpendicular to the surface'
  if (force.angle === null) return 'Direction unknown'
  if (force.angle % 360 === 0) return 'Horizontally right'
  return `${force.angle}° from horizontal right`
}

export function FreeBodyDiagram({ body, forces }: { body: Body | undefined; forces: DiagramForce[] }) {
  const titleId = useId()
  const arrows = forces.flatMap(force => force.angle === null ? [] : [{ ...force, angle: force.angle % 360 }])
    .map((force, index, all) => {
      const sameDirection = (other: typeof force) => Math.abs(Math.sin(radians(force.angle - other.angle) / 2)) < 0.001
      const nearby = all.slice(0, index).filter(sameDirection).length
      const count = all.filter(sameDirection).length
      return { ...force, length: 62 + 42 * nearby / Math.max(1, count - 1) }
    }).sort((a, b) => b.length - a.length)

  if (!body) return <p className="mechanics-empty">Select a body to view its forces.</p>

  return (
    <>
      <svg className="mechanics-diagram mechanics-diagram--forces" viewBox="0 0 308 294" role="img" aria-labelledby={titleId}>
        <title id={titleId}>Free-body diagram for {partName(body)}. Force directions are listed below.</title>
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
      {forces.length ? (
        <ul className="mechanics-force-list">
          {forces.map(force => (
            <li key={force.id}>
              <span className={`mechanics-force-key mechanics-force-key--${force.kind}`}>{force.symbol}</span>
              <span><strong>{force.name}</strong><small>{forceDirection(force)}{force.note && ` · ${force.note}`}</small></span>
            </li>
          ))}
        </ul>
      ) : <p className="mechanics-note">No forces in this setup.</p>}
    </>
  )
}
