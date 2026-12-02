export type Body = { id: string; kind: 'body'; name: string; mass: string; velocity: string; surfaceId: string }
export type Surface = { id: string; kind: 'surface'; name: string; angle: string }
export type AppliedForce = { id: string; kind: 'force'; name: string; bodyId: string; magnitude: string; angle: string }
export type EventMarker = { id: string; kind: 'event'; name: string; bodyId: string; distance: string }
export type Part = Body | Surface | AppliedForce | EventMarker
export type Setup = { gravity: string; parts: Part[] }
export type Starter = 'ramp' | 'pull' | 'empty'

export const partLabels = { body: 'Body', surface: 'Surface', force: 'Applied force', event: 'Event marker' }

export function makePart(kind: Part['kind'], id: string, name: string, bodyId: string): Part {
  const base = { id, name }
  switch (kind) {
    case 'body': return { ...base, kind, mass: '', velocity: '', surfaceId: '' }
    case 'surface': return { ...base, kind, angle: '' }
    case 'force': return { ...base, kind, bodyId, magnitude: '', angle: '' }
    case 'event': return { ...base, kind, bodyId, distance: '' }
  }
}

export function makeSetup(starter: Starter): Setup {
  if (starter === 'empty') return { gravity: '9.8', parts: [] }

  const isRamp = starter === 'ramp'
  const surface: Surface = { id: '1', kind: 'surface', name: isRamp ? 'Ramp' : 'Level surface', angle: isRamp ? '30' : '0' }
  const body: Body = { id: '2', kind: 'body', name: 'Block', mass: '2.0', velocity: '0', surfaceId: surface.id }
  const event: EventMarker = { id: '3', kind: 'event', name: '', bodyId: body.id, distance: '4.0' }
  const pull: AppliedForce = { id: '4', kind: 'force', name: 'Pull', bodyId: body.id, magnitude: '8.0', angle: '0' }
  return { gravity: '9.8', parts: isRamp ? [surface, body, event] : [surface, body, pull, event] }
}

export function removePart(parts: Part[], id: string): Part[] {
  return parts.filter(part => part.id !== id).map(part => {
    if (part.kind === 'body' && part.surfaceId === id) return { ...part, surfaceId: '' }
    if ((part.kind === 'force' || part.kind === 'event') && part.bodyId === id) return { ...part, bodyId: '' }
    return part
  })
}

export type Bounds = { min?: number; max?: number }

export function readNumber(value: string, { min = -Infinity, max = Infinity }: Bounds = {}): number | null {
  const number = Number(value)
  return value.trim() && Number.isFinite(number) && number >= min && number <= max ? number : null
}

export const surfaceBounds = { min: -89, max: 89 }
export const radians = (degrees: number) => degrees * Math.PI / 180
export const surfaceAngle = (surface: Surface) => readNumber(surface.angle, surfaceBounds)
export const eventLabel = (event: EventMarker) => event.name.trim() || (readNumber(event.distance) === null ? 'Event marker' : `At ${event.distance} m`)
export const partName = (part: Part) => part.kind === 'event' ? eventLabel(part) : part.name.trim() || partLabels[part.kind]

export type DiagramForce = {
  id: string
  name: string
  symbol: string
  angle: number | null
  kind: 'gravity' | 'normal' | 'applied'
  note?: string
}

export function describeForces(gravity: string, body: Body, surface: Surface | undefined, applied: AppliedForce[]) {
  const g = readNumber(gravity, { min: 0 })
  const mass = readNumber(body.mass, { min: 0 })
  const weightIsZero = g === 0
  const forces: DiagramForce[] = []
  if (!weightIsZero) forces.push({ id: 'gravity', name: 'Gravity (weight)', symbol: 'W', angle: -90, kind: 'gravity' })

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
    const weight = weightIsZero ? 0 : g === null || mass === null || mass === 0 ? null : mass * g
    const inwardWeight = weight === 0 ? 0 : slope === null || weight === null ? null : weight * Math.cos(radians(slope))
    let leastNormal = inwardWeight ?? 0
    let mostNormal = inwardWeight ?? weight ?? Infinity

    for (const force of pushes) {
      const projection = normalAngle === null || force.angle === null
        ? null
        : Math.cos(radians(force.angle % 360 - normalAngle))
      if (projection !== null && Math.abs(projection) < 1e-10) continue
      if (projection === null) {
        leastNormal -= force.magnitude ?? Infinity
        mostNormal += force.magnitude ?? Infinity
      } else if (force.magnitude === null) {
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
        note: contact === 'possible' ? 'While in contact' : undefined,
      })
    }
  }

  forces.push(...pushes)
  return { forces, contact }
}
