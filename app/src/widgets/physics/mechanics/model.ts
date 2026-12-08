export type Point = { x: number; y: number }
export type PartBase = { id: string; name: string; point: Point }
export type Body = PartBase & { kind: 'body'; shape: 'block' | 'cart' | 'ball' | 'beam'; mass: string; velocity: string; surfaceId: string; along: string }
export type Surface = PartBase & { kind: 'surface'; angle: string; length: string }
export type AppliedForce = PartBase & { kind: 'force'; bodyId: string; magnitude: string; angle: string }
export type EventMarker = PartBase & { kind: 'event'; bodyId: string; distance: string }
export type Fixture = PartBase & { kind: 'anchor' | 'pulley'; mountId?: string }
export type Pivot = PartBase & { kind: 'pivot'; bodyId: string }
export type Connector = PartBase & { kind: 'spring' | 'rope'; fromId: string; toId: string; endPoint?: Point; pulleyId: string; via?: string[]; stiffness: string; length: string }
export type ConnectorEndpoint = { point: Point; partId?: string }
export type Part = Body | Surface | AppliedForce | EventMarker | Fixture | Pivot | Connector
export type Setup = { gravity: string; parts: Part[] }
export type Starter = 'incline' | 'pull' | 'spring' | 'pulley' | 'inclinePulley' | 'movingPulley' | 'coupled' | 'empty'
export type Diagram = Setup & { id: string; name: string; selectedId: string; bodyId: string; momentId: string }

export const partLabels = {
  body: 'Body', surface: 'Surface', force: 'Applied force', event: 'Event marker',
  anchor: 'Fixed anchor', pulley: 'Pulley', pivot: 'Pivot', spring: 'Spring', rope: 'Rope',
}
export const palette = {
  block: 'Block', cart: 'Cart', ball: 'Ball', beam: 'Beam', surface: 'Level surface', ramp: 'Ramp',
  force: 'Applied force', event: 'Event marker', anchor: 'Fixed anchor', spring: 'Spring', rope: 'Rope', pulley: 'Pulley', pivot: 'Pivot',
}
export type PalettePart = keyof typeof palette

export function makePart(choice: PalettePart, id: string, name: string, point: Point, bodyId = ''): Part {
  const base = { id, name, point }
  switch (choice) {
    case 'block': case 'cart': case 'ball': case 'beam': return { ...base, kind: 'body', shape: choice, mass: '1', velocity: '0', surfaceId: '', along: '1' }
    case 'surface': case 'ramp': return { ...base, kind: 'surface', angle: choice === 'ramp' ? '30' : '0', length: '7' }
    case 'force': return { ...base, kind: choice, bodyId, magnitude: '5', angle: '0' }
    case 'event': return { ...base, kind: choice, bodyId, distance: '1' }
    case 'pivot': return { ...base, kind: choice, bodyId: '' }
    case 'anchor': case 'pulley': return { ...base, kind: choice }
    case 'spring': return { ...base, kind: choice, fromId: '', toId: '', pulleyId: '', stiffness: '10', length: '2' }
    case 'rope': return { ...base, kind: choice, fromId: '', toId: '', pulleyId: '', stiffness: '', length: '2' }
  }
}

export function makeDiagram(starter: Starter, id: string, name: string): Diagram {
  const diagram = { id, name, gravity: '9.8', parts: [], selectedId: '', bodyId: '', momentId: '' }
  if (starter === 'empty') return diagram

  if (starter === 'inclinePulley' || starter === 'movingPulley' || starter === 'coupled') {
    const base = makeDiagram(starter === 'inclinePulley' ? 'incline' : 'empty', id, name)
    const body = (label: string, x: number, m: number): Body => ({ id: id + label, name: label, kind: 'body', shape: 'block', mass: String(m), velocity: '0', point: { x, y: 265 }, surfaceId: '', along: '0' })
    const wheel = (label: string, x: number, y: number, mountId = ''): Fixture => ({ id: id + label, name: label, kind: 'pulley', point: { x, y }, mountId })
    const cord = (label: string, fromId: string, toId: string, pulleyId: string, via: string[] = []): Connector => ({ id: id + label, name: label, kind: 'rope', fromId, toId, pulleyId, via, point: { x: 0, y: 0 }, length: '', stiffness: '' })
    if (starter === 'inclinePulley') {
      const load = body('Counterweight', 93, 3), fixed = wheel('Fixed pulley', 110, 90)
      base.parts.push(load, fixed, cord('Rope', base.bodyId, load.id, fixed.id))
    } else if (starter === 'movingPulley') {
      const load = body('Load', 300, 4), end = body('Counterweight', 351, 1)
      const anchor = makePart('anchor', id + 'anchor', 'Anchor', { x: 283, y: 50 })
      const moving = wheel('Moving pulley', 300, 195, load.id), fixed = wheel('Fixed pulley', 334, 50)
      base.parts.push(load, end, anchor, moving, fixed, cord('Rope', anchor.id, end.id, moving.id, [fixed.id]))
      base.bodyId = load.id
    } else {
      const left = body('Left', 266, 1), middle = body('Middle', 300, 4), right = body('Right', 334, 1)
      const a = wheel('Left pulley', 283, 70), b = wheel('Right pulley', 317, 70)
      base.parts.push(left, middle, right, a, b, cord('Left rope', left.id, middle.id, a.id), cord('Right rope', middle.id, right.id, b.id))
      base.bodyId = middle.id
    }
    return { ...base, selectedId: base.bodyId }
  }
  if (starter === 'pulley') {
    const pulley: Fixture = { id: `${id}-pulley`, kind: 'pulley', name: 'Fixed pulley', point: { x: 350, y: 90 } }
    const left: Body = { id: `${id}-left`, kind: 'body', shape: 'block', name: 'Heavy block', mass: '3', velocity: '0', surfaceId: '', along: '0', point: { x: 333, y: 230 } }
    const right: Body = { ...left, id: `${id}-right`, name: 'Light block', mass: '1', point: { x: 367, y: 230 } }
    const rope: Connector = { id: `${id}-rope`, kind: 'rope', name: 'Rope', fromId: left.id, toId: right.id, pulleyId: pulley.id, stiffness: '', length: '', point: { x: 333, y: 210 } }
    return { ...diagram, parts: [pulley, left, right, rope], selectedId: left.id, bodyId: left.id }
  }

  if (starter === 'spring') {
    const surface: Surface = { id: `${id}-surface`, kind: 'surface', name: 'Level surface', angle: '0', length: '11', point: { x: 100, y: 210 } }
    const body: Body = { id: `${id}-body`, kind: 'body', shape: 'cart', name: 'Cart', mass: '2.0', velocity: '0', surfaceId: surface.id, along: '4.5', point: { x: 280, y: 210 } }
    const anchor: Fixture = { id: `${id}-anchor`, kind: 'anchor', name: 'Fixed anchor', point: { x: 160, y: 194 } }
    const spring: Connector = { id: `${id}-spring`, kind: 'spring', name: 'Spring', fromId: anchor.id, toId: body.id, pulleyId: '', stiffness: '12', length: '2', point: { x: 165, y: 194 } }
    const event: EventMarker = { id: `${id}-event`, kind: 'event', name: 'At equilibrium', bodyId: body.id, distance: '-1', point: { x: 240, y: 210 } }
    return { ...diagram, parts: [surface, body, anchor, spring, event], selectedId: body.id, bodyId: body.id }
  }

  const isRamp = starter === 'incline'
  const surface: Surface = { id: `${id}-surface`, kind: 'surface', name: isRamp ? 'Ramp' : 'Level surface', angle: isRamp ? '30' : '0', length: '8', point: { x: 120, y: isRamp ? 110 : 210 } }
  const body: Body = { id: `${id}-body`, kind: 'body', shape: 'block', name: 'Block', mass: '2.0', velocity: '0', surfaceId: surface.id, along: '1', point: { x: 155, y: 130 } }
  const event: EventMarker = { id: `${id}-event`, kind: 'event', name: '', bodyId: body.id, distance: '4.0', point: { x: 300, y: 210 } }
  const pull: AppliedForce = { id: `${id}-force`, kind: 'force', name: 'Pull', bodyId: body.id, magnitude: '8.0', angle: '0', point: { x: 210, y: 220 } }
  return { ...diagram, parts: isRamp ? [surface, body, event] : [surface, body, pull, event], selectedId: body.id, bodyId: body.id }
}

export function removePart(parts: Part[], id: string): Part[] {
  const surface = parts.find((part): part is Surface => part.kind === 'surface' && part.id === id)
  return parts.filter(part => part.id !== id).map(part => {
    if (part.kind === 'body' && part.surfaceId === id) return { ...part, surfaceId: '', point: attachedPoint(part, surface) }
    if ((part.kind === 'force' || part.kind === 'event' || part.kind === 'pivot') && part.bodyId === id) return { ...part, bodyId: '' }
    if (part.kind === 'pulley' && part.mountId === id) return { ...part, mountId: '' }
    if (isConnector(part) && [part.fromId, part.toId, part.pulleyId, ...(part.via ?? [])].includes(id)) {
      return { ...part, via: part.via?.filter(value => value !== id), fromId: part.fromId === id ? '' : part.fromId, toId: part.toId === id ? '' : part.toId, pulleyId: part.pulleyId === id ? '' : part.pulleyId }
    }
    return part
  })
}

export function detachPart(part: Part): Part {
  if (part.kind === 'body') return { ...part, surfaceId: '' }
  if (part.kind === 'force' || part.kind === 'event' || part.kind === 'pivot') return { ...part, bodyId: '' }
  if (part.kind === 'pulley') return { ...part, mountId: '' }
  if (isConnector(part)) return { ...part, fromId: '', toId: '', pulleyId: '', via: [] }
  return part
}

export type Bounds = { min?: number; max?: number }

export function readNumber(value: string, { min = -Infinity, max = Infinity }: Bounds = {}): number | null {
  const number = Number(value)
  return value.trim() && Number.isFinite(number) && number >= min && number <= max ? number : null
}

export const surfaceBounds = { min: -89, max: 89 }
export const layoutBounds = { min: -1500, max: 2500 }
export const distanceBounds = { min: -50, max: 50 }
export const lengthBounds = { min: 0.1, max: 50 }
export const unitsPerMeter = 40
export const pulleyRadius = 17
export type PulleyWrap = { entry: Point; exit: Point; clockwise: boolean }

export function pulleyWrap(previous: Point, wheel: Point, next: Point): PulleyWrap {
  const side = previous.x <= next.x ? -1 : 1
  return {
    entry: { x: wheel.x + side * pulleyRadius, y: wheel.y },
    exit: { x: wheel.x - side * pulleyRadius, y: wheel.y },
    clockwise: (side < 0) === (previous.y + next.y >= 2 * wheel.y),
  }
}
export const radians = (degrees: number) => degrees * Math.PI / 180
export const surfaceAngle = (surface: Surface) => readNumber(surface.angle, surfaceBounds)
export const surfaceLength = (surface: Surface) => readNumber(surface.length, lengthBounds) ?? 7
export const bodyHeight = (body: Body) => body.shape === 'beam' ? 9 : body.shape === 'cart' ? 16 : 20
export const eventLabel = (event: EventMarker) => event.name.trim() || (readNumber(event.distance, distanceBounds) === null ? 'Event marker' : `At ${event.distance} m`)
export const partName = (part: Part) => part.kind === 'event' ? eventLabel(part) : part.name.trim() || partLabels[part.kind]
export const findSurface = (parts: Part[], id: string) => parts.find((part): part is Surface => part.kind === 'surface' && part.id === id)
export const isConnector = (part: Part): part is Connector => part.kind === 'spring' || part.kind === 'rope'
export const canAttach = (part: Part) => part.kind === 'body' || part.kind === 'anchor' || part.kind === 'pivot'

export function offset(origin: Point, degrees: number, distance: number): Point {
  const angle = radians(degrees % 360)
  return { x: origin.x + distance * Math.cos(angle), y: origin.y - distance * Math.sin(angle) }
}

export function attachedPoint(body: Body, surface: Surface | undefined, displacement = 0): Point {
  if (!surface) return offset(body.point, 0, displacement * unitsPerMeter)
  return offset(surface.point, -(surfaceAngle(surface) ?? 0), (positionOnSurface(body, surface) + displacement) * unitsPerMeter)
}

export const positionOnSurface = (body: Body, surface: Surface) => Math.min(readNumber(body.along, { min: 0 }) ?? 0, surfaceLength(surface))

export function positionPart(part: Part, point: Point, parts: Part[]): Part {
  if (isConnector(part) && part.endPoint && !part.fromId && !part.toId) {
    return { ...part, point, endPoint: { x: part.endPoint.x + point.x - part.point.x, y: part.endPoint.y + point.y - part.point.y } }
  }
  if (part.kind === 'body') {
    const surface = findSurface(parts, part.surfaceId)
    if (surface) {
      const angle = radians(surfaceAngle(surface) ?? 0)
      const along = ((point.x - surface.point.x) * Math.cos(angle) + (point.y - surface.point.y) * Math.sin(angle)) / unitsPerMeter
      return { ...part, along: String(Math.round(Math.max(0, Math.min(along, surfaceLength(surface))) * 100) / 100) }
    }
  }
  return { ...part, point }
}

export function nextPoint(parts: Part[]): Point {
  const occupied = parts.map(part => part.kind === 'body' ? attachedPoint(part, findSurface(parts, part.surfaceId)) : part.point)
  for (let row = 0; ; row++) {
    for (const x of [140, 255, 370, 485, 600]) {
      const y = 104 + row * 82
      const clear = occupied.every(point => Math.abs(point.x - x) >= 78 || Math.abs(point.y - y) >= 59)
      if (clear) return { x, y }
    }
  }
}

export function hasCompoundForces(bodyId: string, parts: Part[]) {
  const pulleys = new Set(parts.filter(part => part.kind === 'pulley' && part.mountId === bodyId).map(part => part.id))
  return parts.some(part => {
    if (part.kind === 'pivot') return part.bodyId === bodyId
    if (!isConnector(part)) return false
    return part.fromId === bodyId || part.toId === bodyId
      || (part.kind === 'rope' && [part.pulleyId, ...(part.via ?? [])].some(id => pulleys.has(id)))
  })
}

export type DiagramForce = {
  id: string
  name: string
  symbol: string
  angle: number | null
  kind: 'gravity' | 'normal' | 'applied' | 'spring' | 'tension' | 'pivot'
  magnitude?: number | null
  note?: string
}

export function describeForces(gravity: string, body: Body, surface: Surface | undefined, applied: AppliedForce[], linked: DiagramForce[] = []) {
  const g = readNumber(gravity, { min: 0 })
  const mass = readNumber(body.mass, { min: 0 })
  const weight = g === 0 ? 0 : g === null || !mass ? null : mass * g
  const forces: DiagramForce[] = []
  if (weight !== 0) forces.push({ id: 'gravity', name: 'Gravity (weight)', symbol: 'W', angle: -90, kind: 'gravity', magnitude: weight })

  const pushes = applied.map((force, index) => ({
    id: force.id,
    name: partName(force),
    symbol: `F${index + 1}`,
    angle: readNumber(force.angle),
    magnitude: readNumber(force.magnitude, { min: 0 }),
    kind: 'applied' as const,
  })).filter(force => force.magnitude !== 0)

  let contact: 'none' | 'possible' | 'maintained' | 'separates' = 'none'
  if (surface) {
    const slope = surfaceAngle(surface)
    const normalAngle = slope === null ? null : 90 - slope
    const inwardWeight = weight === 0 ? 0 : slope === null || weight === null ? null : weight * Math.cos(radians(slope))
    let leastNormal = inwardWeight ?? 0
    let mostNormal = inwardWeight ?? weight ?? Infinity

    for (const force of [...pushes, ...linked]) {
      if (force.magnitude === 0) continue
      const projection = normalAngle === null || force.angle === null
        ? null
        : Math.cos(radians(force.angle % 360 - normalAngle))
      if (projection !== null && Math.abs(projection) < 1e-10) continue
      if (projection === null) {
        leastNormal -= force.magnitude ?? Infinity
        mostNormal += force.magnitude ?? Infinity
      } else if (force.magnitude == null) {
        if (projection > 0) leastNormal = -Infinity
        else mostNormal = Infinity
      } else {
        leastNormal -= projection * force.magnitude
        mostNormal -= projection * force.magnitude
      }
    }

    if (mostNormal < -1e-10) contact = 'separates'
    else if (leastNormal < -1e-10) contact = 'possible'
    else contact = 'maintained'

    if (mostNormal > 1e-10) {
      forces.push({
        id: 'normal', name: 'Normal force', symbol: 'N', angle: normalAngle, kind: 'normal',
        magnitude: leastNormal === mostNormal && Number.isFinite(mostNormal) ? mostNormal : null,
        note: contact === 'possible' ? 'While in contact' : undefined,
      })
    }
  }

  forces.push(...pushes, ...linked)
  return { forces, contact }
}
