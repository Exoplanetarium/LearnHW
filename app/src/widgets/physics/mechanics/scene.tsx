import { useId, useRef, useState, type PointerEvent } from 'react'
import { Arrow } from './diagrams'
import {
  attachedPoint, bodyHeight, canAttach, distanceBounds, findSurface, isConnector, layoutBounds, offset, partName, readNumber, surfaceAngle,
  pulleyRadius, pulleyWrap, surfaceLength, unitsPerMeter, type Body, type Connector, type ConnectorEndpoint, type EventMarker, type Part, type Point, type PulleyWrap,
} from './model'

const terrainHeight = 15
const diagramWidth = 700
const diagramHeight = 350

const toPath = (point: Point) => `${point.x} ${point.y}`
const pointOnCanvas = (value: number) => Math.round(Math.max(layoutBounds.min, Math.min(value, layoutBounds.max)))

function springPath(from: Point, to: Point) {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const length = Math.hypot(dx, dy)
  if (length < 12) return `M ${toPath(from)} L ${toPath(to)}`
  const turns = Math.max(4, Math.min(14, Math.round(length / 10)))
  const points = Array.from({ length: turns }, (_, i) => {
    const fraction = .12 + .76 * i / (turns - 1)
    const bend = (i % 2 ? -1 : 1) * Math.min(7, length / 8)
    return `${from.x + dx * fraction - dy / length * bend} ${from.y + dy * fraction + dx / length * bend}`
  })
  return `M ${toPath(from)} L ${points.join(' L ')} L ${toPath(to)}`
}

function ropePath(from: Point, to: Point, wheels: Point[], wraps?: PulleyWrap[]) {
  const nodes = [from, ...wheels, to]
  let path = `M ${toPath(from)}`
  for (let i = 1; i < nodes.length - 1; i++) {
    const { entry, exit, clockwise } = wraps?.[i - 1] ?? pulleyWrap(nodes[i - 1], nodes[i], nodes[i + 1])
    path += ` L ${toPath(entry)} A ${pulleyRadius} ${pulleyRadius} 0 0 ${Number(clockwise)} ${toPath(exit)}`
  }
  return path + ` L ${toPath(to)}`
}

function BodyShape({ body }: { body: Body }) {
  switch (body.shape) {
    case 'ball': return <circle className="mechanics-block" cy={-20} r={20} />
    case 'beam': return <rect className="mechanics-block" x={-50} y={-18} width={100} height={18} />
    case 'cart': return <>
      <rect className="mechanics-block" x={-30} y={-32} width={60} height={22} rx={3} />
      <circle className="mechanics-wheel" cx={-19} cy={-7} r={7} />
      <circle className="mechanics-wheel" cx={19} cy={-7} r={7} />
    </>
    case 'block': return <rect className="mechanics-block" x={-25} y={-38} width={50} height={38} />
  }
}

type Geometry = { point: Point; angle?: number; end?: Point; center?: Point; pulley?: Point; route?: Point[]; release?: Point; unknown?: boolean }

function layoutScene(parts: Part[], moment: EventMarker | undefined, placeAtMoment: boolean, positions?: Record<string, Point>) {
  const geometry = new Map<string, Geometry>()

  for (const part of parts) {
    if (part.kind === 'body') {
      const surface = findSurface(parts, part.surfaceId)
      const angle = surface ? surfaceAngle(surface) : 0
      const release = attachedPoint(part, surface)
      const displacement = placeAtMoment && moment?.bodyId === part.id && angle !== null ? readNumber(moment.distance, distanceBounds) : null
      const point = positions?.[part.id] ?? (displacement === null ? release : attachedPoint(part, surface, displacement))
      const center = offset(point, 90 - (angle ?? 0), bodyHeight(part))
      geometry.set(part.id, { point, center, angle: angle ?? 0, release })
    } else if (part.kind === 'surface') {
      const angle = surfaceAngle(part) ?? 0
      const end = offset(part.point, -angle, unitsPerMeter * surfaceLength(part))
      geometry.set(part.id, { point: part.point, angle, end })
    } else if (part.kind === 'anchor' || part.kind === 'pivot' || part.kind === 'pulley') {
      geometry.set(part.id, { point: part.point })
    }
  }

  for (const part of parts) {
    if (part.kind !== 'pulley' || !part.mountId) continue
    const mount = geometry.get(part.mountId)
    if (mount?.release) geometry.set(part.id, { point: { x: part.point.x + mount.point.x - mount.release.x, y: part.point.y + mount.point.y - mount.release.y } })
  }

  const endpoint = (id: string) => geometry.get(id)?.center ?? geometry.get(id)?.point

  for (const part of parts) {
    if (part.kind === 'force') {
      const angle = readNumber(part.angle)
      const point = endpoint(part.bodyId) ?? part.point
      geometry.set(part.id, { point, angle: angle ?? 0, end: offset(point, angle ?? 0, 58), unknown: angle === null })
    } else if (part.kind === 'event') {
      const body = parts.find((body): body is Body => body.kind === 'body' && body.id === part.bodyId)
      const surface = body ? findSurface(parts, body.surfaceId) : undefined
      const distance = readNumber(part.distance, distanceBounds)
      const known = body && distance !== null && (!surface || surfaceAngle(surface) !== null)
      geometry.set(part.id, { point: known ? attachedPoint(body, surface, distance) : part.point, unknown: !known })
    } else if (isConnector(part)) {
      const first = endpoint(part.fromId)
      const second = endpoint(part.toId)
      const point = first ?? (second && !part.endPoint ? offset(second, 180, 85) : part.point)
      geometry.set(part.id, { point, end: second ?? part.endPoint ?? offset(point, 0, 85), pulley: part.kind === 'rope' ? endpoint(part.pulleyId) : undefined, route: part.via?.flatMap(id => endpoint(id) ?? []) })
    } else if (part.kind === 'pivot') {
      geometry.set(part.id, { point: part.point, end: endpoint(part.bodyId) })
    }
  }

  return geometry
}

function getViewBox(geometry: Map<string, Geometry>) {
  const points = [...geometry.values()].flatMap(({ point, end, pulley, release }) => [point, end, pulley, release].filter((point): point is Point => Boolean(point)))
  const minX = Math.min(0, ...points.map(point => point.x - 68))
  const minY = Math.min(0, ...points.map(point => point.y - 68))
  const maxX = Math.max(diagramWidth, ...points.map(point => point.x + 68))
  const maxY = Math.max(diagramHeight, ...points.map(point => point.y + 55))
  return `${minX} ${minY} ${maxX - minX} ${maxY - minY}`
}

// eslint-disable-next-line react-refresh/only-export-components
export function releaseViewBox(parts: Part[]) {
  return getViewBox(layoutScene(parts, undefined, false))
}

function movable(part: Part) {
  if (part.kind === 'force' || part.kind === 'event') return !part.bodyId
  if (isConnector(part)) return !part.fromId && !part.toId
  return true
}

function PartDrawing({ part, geometry, activeEvent, wraps }: { part: Part; geometry: Geometry; activeEvent: boolean; wraps?: PulleyWrap[] }) {
  const { point, angle = 0, end, pulley, release, unknown } = geometry
  const label = partName(part)
  const at = `translate(${point.x} ${point.y})`

  if (isConnector(part) && end) {
    const path = part.kind === 'spring' ? springPath(point, end) : ropePath(point, end, pulley ? [pulley, ...(geometry.route ?? [])] : [], wraps)
    const text = pulley ?? { x: (point.x + end.x) / 2, y: (point.y + end.y) / 2 }
    return <>
      <path className="mechanics-connector-hit" d={path} />
      <path className="mechanics-connector-line" d={path} />
      <text className="mechanics-part-label" x={text.x} y={text.y - (pulley ? 27 : 11)}>{label}</text>
    </>
  }

  switch (part.kind) {
    case 'body': return <>
      {release && (point.x !== release.x || point.y !== release.y) && <circle className="mechanics-release-point" cx={release.x} cy={release.y} r={5} />}
      <g transform={`${at} rotate(${angle})`}><BodyShape body={part} /></g>
      <text className="mechanics-part-label" x={point.x} y={point.y - (part.shape === 'beam' ? 30 : 48)}>{label}</text>
    </>
    case 'surface': {
      const length = unitsPerMeter * surfaceLength(part)
      const caption = offset(point, -angle, length / 4)
      return <>
        <g transform={`${at} rotate(${angle})`}>
          <rect className="mechanics-surface-fill" width={length} height={terrainHeight} />
          <line className="mechanics-surface-line" x2={length} />
        </g>
        <text className="mechanics-part-label" x={caption.x} y={caption.y + 37}>{label} · {surfaceAngle(part) === null ? '?°' : `${angle}°`}</text>
      </>
    }
    case 'force': return <>
      {unknown ? <circle className="mechanics-part-placeholder" cx={point.x} cy={point.y} r={9} /> : <>
        {end && <path className="mechanics-connector-hit" d={`M ${toPath(point)} L ${toPath(end)}`} />}
        <Arrow from={point} angle={angle} length={58} tone="applied" />
      </>}
      <text className="mechanics-part-label" x={end?.x ?? point.x} y={(end?.y ?? point.y) - 12}>{label}{unknown && ' ?'}</text>
    </>
    case 'event': return <>
      <circle className={`mechanics-event-point${activeEvent ? ' is-active' : ''}${unknown ? ' mechanics-part-placeholder' : ''}`} cx={point.x} cy={point.y} r={7} />
      <text className="mechanics-part-label" x={point.x} y={point.y + 22}>{label}</text>
    </>
    case 'anchor': return <g transform={at}>
      <path className="mechanics-fixture" d="M -14 -11 H 14 M -13 -11 l 6 -7 M -4 -11 l 6 -7 M 5 -11 l 6 -7 M 0 -10 V -4" />
      <circle className="mechanics-fixture" r={5} />
      <text className="mechanics-part-label" y={21}>{label}</text>
    </g>
    case 'pulley': return <g transform={at}>
      <circle className="mechanics-fixture" r={pulleyRadius} />
      <circle className="mechanics-fixture" r={3} />
      <text className="mechanics-part-label" y={34}>{label}</text>
    </g>
    case 'pivot': return <>
      {end && <path className="mechanics-pivot-link" d={`M ${toPath(point)} L ${toPath(end)}`} />}
      <g transform={at}>
        <path className="mechanics-fixture" d="M 0 0 L 12 20 H -12 Z" />
        <circle className="mechanics-fixture" r={4} />
        <text className="mechanics-part-label" y={37}>{label}</text>
      </g>
    </>
    default: return null
  }
}

const layer: Record<Part['kind'], number> = { surface: 0, body: 1, anchor: 2, pulley: 2, pivot: 2, spring: 3, rope: 3, event: 4, force: 5 }

export function Scene({ name, parts, selectedId, body, moment, placeAtMoment, onSelect, onMove, drawing, onConnect, preview }: {
  name: string
  parts: Part[]
  selectedId: string
  body: Body | undefined
  moment: EventMarker | undefined
  placeAtMoment: boolean
  onSelect?: (part: Part) => void
  onMove?: (id: string, point: Point) => void
  drawing?: Connector['kind']
  onConnect?: (from: ConnectorEndpoint, to: ConnectorEndpoint) => void
  preview?: { positions: Record<string, Point>; viewBox: string; ropeWraps?: Record<string, PulleyWrap[]> }
}) {
  const titleId = useId()
  const gridId = useId()
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<{ pointerId: number; id: string; pointerStart: Point; position: Point } | null>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const [lineStart, setLineStart] = useState<ConnectorEndpoint | null>(null)
  const [lineTarget, setLineTarget] = useState<ConnectorEndpoint | null>(null)
  const lineGesture = useRef<{ pointerId: number; x: number; y: number; finishing: boolean } | null>(null)
  const [lockedViewBox, setLockedViewBox] = useState<string | null>(null)
  const geometry = layoutScene(parts, moment, placeAtMoment, preview?.positions)
  const viewBox = lockedViewBox ?? preview?.viewBox ?? getViewBox(geometry)
  const [x, y, width, height] = viewBox.split(' ').map(Number)
  const focusAngle = body ? geometry.get(body.id)?.angle ?? 0 : 0
  const axis = { x: x + 46, y: y + height - 42 }
  const nodes = drawing ? parts.filter(canAttach).flatMap(part => {
    const position = geometry.get(part.id)
    return position ? [{ part, partId: part.id, point: position.center ?? position.point }] : []
  }) : []

  function canvasPoint(event: PointerEvent<SVGElement>) {
    const matrix = svg.current?.getScreenCTM()
    return matrix ? new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse()) : null
  }

  function begin(event: PointerEvent<SVGGElement>, part: Part) {
    if (drawing || event.button !== 0 || drag.current || !onSelect) return
    canvas.current?.focus({ preventScroll: true })
    onSelect(part)
    if (!movable(part)) return

    const pointerStart = canvasPoint(event)
    if (!pointerStart) return
    const position = geometry.get(part.id)?.release ?? part.point
    drag.current = { pointerId: event.pointerId, id: part.id, pointerStart, position }
    setLockedViewBox(viewBox)
    svg.current?.setPointerCapture(event.pointerId)
  }

  function endpointAt(event: PointerEvent<SVGSVGElement>): ConnectorEndpoint | null {
    const point = canvasPoint(event)
    const matrix = svg.current?.getScreenCTM()
    if (!point || !matrix) return null
    let nearest = 18
    let endpoint: ConnectorEndpoint = { point: { x: pointOnCanvas(point.x), y: pointOnCanvas(point.y) } }
    for (const node of nodes) {
      const screen = new DOMPoint(node.point.x, node.point.y).matrixTransform(matrix)
      const distance = Math.hypot(screen.x - event.clientX, screen.y - event.clientY)
      if (distance >= nearest) continue
      endpoint = node
      nearest = distance
    }
    return endpoint
  }

  function finishLine(target: ConnectorEndpoint) {
    if (!lineStart || (lineStart.partId && target.partId === lineStart.partId)
      || Math.hypot(target.point.x - lineStart.point.x, target.point.y - lineStart.point.y) < 1) return
    setLineStart(null)
    setLineTarget(null)
    onConnect?.(lineStart, target)
  }

  function beginLine(event: PointerEvent<SVGSVGElement>) {
    if (!drawing || event.button !== 0 || lineGesture.current) return
    const target = endpointAt(event)
    if (!target) return
    canvas.current?.focus({ preventScroll: true })
    lineGesture.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, finishing: Boolean(lineStart) }
    if (!lineStart) setLineStart(target)
    setLineTarget(target)
    svg.current?.setPointerCapture(event.pointerId)
  }

  function move(event: PointerEvent<SVGSVGElement>) {
    if (drawing) {
      if (!lineGesture.current || lineGesture.current.pointerId === event.pointerId) setLineTarget(endpointAt(event))
      return
    }
    const active = drag.current
    if (!active || active.pointerId !== event.pointerId) return
    const point = canvasPoint(event)
    if (!point) return
    const dx = point.x - active.pointerStart.x
    const dy = point.y - active.pointerStart.y
    if (Math.hypot(dx, dy) < 3) return
    onMove?.(active.id, { x: pointOnCanvas(active.position.x + dx), y: pointOnCanvas(active.position.y + dy) })
  }

  function end(event: PointerEvent<SVGSVGElement>) {
    const gesture = lineGesture.current
    if (gesture?.pointerId === event.pointerId) {
      lineGesture.current = null
      if (event.type !== 'pointerup') {
        setLineStart(null)
        setLineTarget(null)
      } else if (gesture.finishing || Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) >= 5) {
        const target = endpointAt(event)
        if (target) finishLine(target)
      }
      return
    }
    if (event.pointerId !== drag.current?.pointerId) return
    drag.current = null
    setLockedViewBox(null)
  }

  return (
    <div className="mechanics-canvas" ref={canvas} data-editor-canvas={onSelect ? '' : undefined} tabIndex={0} aria-label={`Canvas for ${name}`}>
      <svg className={`mechanics-diagram mechanics-scene${drawing ? ' is-drawing' : ''}`} ref={svg} viewBox={viewBox} role={drawing ? 'group' : 'img'} aria-labelledby={titleId}
        onPointerDown={beginLine} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
        onPointerLeave={() => { if (!lineGesture.current) setLineTarget(null) }}>
        <title id={titleId}>{name} side view. {parts.length ? parts.map(partName).join(', ') : 'Empty diagram.'}</title>
        <defs><pattern id={gridId} width={20} height={20} patternUnits="userSpaceOnUse"><circle className="mechanics-grid-dot" cx={1} cy={1} r={1} /></pattern></defs>
        <rect x={x} y={y} width={width} height={height} fill={`url(#${gridId})`} />
        {parts.length === 0 && <text className="mechanics-part-label" x={width / 2} y={height / 2}>Add a component to start this diagram.</text>}
        {[...parts].sort((a, b) => layer[a.kind] - layer[b.kind]).map(part => {
          const position = geometry.get(part.id)
          if (!position) return null
          return <g key={part.id} data-part-id={part.id} data-part-kind={part.kind} className={`${onSelect ? 'mechanics-shape' : 'mechanics-preview-shape'}${selectedId === part.id ? ' is-selected' : ''}${onMove && movable(part) ? ' is-movable' : ''}`}
            onPointerDown={event => begin(event, part)}>
            <title>{partName(part)}</title>
            <PartDrawing part={part} geometry={position} activeEvent={moment?.id === part.id} wraps={preview?.ropeWraps?.[part.id]} />
          </g>
        })}
        <g className="mechanics-axes" aria-hidden="true">
          <Arrow from={axis} angle={-focusAngle} length={32} tone="axis" />
          <Arrow from={axis} angle={90 - focusAngle} length={32} tone="axis" />
          <text className="mechanics-part-label" x={offset(axis, -focusAngle, 43).x} y={offset(axis, -focusAngle, 43).y} dominantBaseline="central">+x</text>
          <text className="mechanics-part-label" x={offset(axis, 90 - focusAngle, 43).x} y={offset(axis, 90 - focusAngle, 43).y} dominantBaseline="central">+y</text>
        </g>
        {drawing && lineStart && lineTarget && <path className="mechanics-connector-draft"
          d={drawing === 'spring' ? springPath(lineStart.point, lineTarget.point) : `M ${toPath(lineStart.point)} L ${toPath(lineTarget.point)}`} />}
        {nodes.map(node => (
          <circle key={node.partId} className={`mechanics-snap-node${node.partId === lineStart?.partId || node.partId === lineTarget?.partId ? ' is-active' : ''}`}
            cx={node.point.x} cy={node.point.y} r={5} tabIndex={0} role="button" aria-label={`Attach to ${partName(node.part)}`}
            onFocus={() => setLineTarget(node)} onKeyDown={event => {
              if (event.key !== 'Enter' && event.key !== ' ') return
              event.preventDefault()
              if (lineStart) finishLine(node)
              else setLineStart(node)
            }} />
        ))}
      </svg>
    </div>
  )
}
