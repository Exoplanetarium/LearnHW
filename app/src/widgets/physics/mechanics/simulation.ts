import {
  attachedPoint, bodyHeight, distanceBounds, findSurface, isConnector, lengthBounds, partName, positionOnSurface,
  radians, readNumber, surfaceAngle, unitsPerMeter, type Body, type Connector, type Point, type PulleyWrap, type Setup,
} from './model'
import { previewBoundaries, type PreviewViewport } from './preview-boundaries'
import { simulateFixedRopes, solveRopeSystem } from './fixed-rope-motion'

export type RopeDirections = Record<string, Record<number, number>>
export type RopeForces = { tensions: Record<string, number>; ropeDirections: RopeDirections }
export type SimulationFrame = { time: number; positions: Record<string, Point>; supported?: Record<string, boolean>; ropeForces?: RopeForces }
export type SimulationResult = { status: 'unavailable'; issues: string[] }
  | ({ status: 'ready'; frames: SimulationFrame[]; events: Record<string, number | null>; stop?: string
    accelerations?: Record<string, number>; ropeWraps?: Record<string, PulleyWrap[]> } & Partial<RopeForces>)

type Track = {
  id: string; name: string; start: Point; tangent: Point; normal: Point; length: number
}
type MovingBody = { part: Body; mass: number; track?: Track; centerOffset: Point; force: Point; velocity: Point; start: Point }
type Endpoint = { bodyIndex: number; point: Point }
type Spring = { name: string; a: Endpoint; b: Endpoint; stiffness: number; restLength: number }

const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y })
const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y })
const scale = (a: Point, factor: number): Point => ({ x: a.x * factor, y: a.y * factor })
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y
const lerp = (a: Point, b: Point, fraction: number) => add(a, scale(sub(b, a), fraction))
const canvasToWorld = (point: Point): Point => ({ x: point.x / unitsPerMeter, y: -point.y / unitsPerMeter })
const worldToCanvas = (point: Point): Point => ({ x: point.x * unitsPerMeter, y: -point.y * unitsPerMeter })
const tolerance = 1e-8
const horizontal = { x: 1, y: 0 }
const maxPreviewTime = 60
const timeLimitMessage = 'Preview reached its 60-second limit.'

function simulatePulley(setup: Setup, duration: number, viewport: PreviewViewport): SimulationResult {
  const fail = (message: string): SimulationResult => ({ status: 'unavailable', issues: [message] })
  const bodies = setup.parts.filter(part => part.kind === 'body')
  const ropes = setup.parts.filter((part): part is Connector => part.kind === 'rope' && Boolean(part.fromId || part.toId))
  const routedPulleys = new Set(ropes.flatMap(rope => [rope.pulleyId, ...(rope.via ?? [])]))
  const fixed = !setup.parts.some(part => part.kind === 'pulley' && part.mountId && routedPulleys.has(part.id))
  const angled = (message: string): SimulationResult => {
    if (!fixed) return fail(message)
    const result = simulateFixedRopes(setup, ropes, duration, viewport)
    if (result.status === 'ready' && !result.stop && duration === maxPreviewTime) {
      return { ...result, stop: timeLimitMessage }
    }
    return result
  }
  const g = readNumber(setup.gravity, { min: 0 })
  if (g === null || !bodies.length) return fail('Enter gravity and add bodies for the pulley preview.')
  if (setup.parts.some(part => (part.kind === 'spring' && (part.fromId || part.toId)) || (part.kind === 'pivot' && part.bodyId))) return fail('Spring and pivot forces in a rope system require additional constraints.')
  const mass: number[] = [], speed: number[] = [], free: number[] = []
  const axes: Point[] = [], starts: Point[] = []
  let limit = duration
  for (const body of bodies) {
    const m = readNumber(body.mass, { min: 0 }), v = readNumber(body.velocity)
    if (!m || v === null) return fail(`Enter mass and initial velocity for ${partName(body)}.`)
    const surface = findSurface(setup.parts, body.surfaceId)
    const angle = surface ? surfaceAngle(surface) : 90
    if (angle === null) return fail('Enter the surface angle.')
    const axis = { x: Math.cos(radians(angle)), y: Math.sin(radians(angle)) }
    let force = m * g * axis.y
    let outward = -m * g * axis.x
    for (const load of setup.parts) {
      if (load.kind !== 'force' || load.bodyId !== body.id) continue
      const f = readNumber(load.magnitude, { min: 0 }), direction = readNumber(load.angle)
      if (f === null || direction === null) return fail('Enter the applied force and its direction.')
      outward += f * (axis.y * Math.cos(radians(direction)) + axis.x * Math.sin(radians(direction)))
      force += f * (axis.x * Math.cos(radians(direction)) - axis.y * Math.sin(radians(direction)))
    }
    if (surface ? outward > tolerance : Math.abs(outward) > tolerance) return angled(`The forces on ${partName(body)} take it off its straight path.`)
    starts.push(attachedPoint(body, surface)); axes.push(axis); mass.push(m); speed.push(v); free.push(force / m)
  }
  const rows: number[][] = []
  const legs: { length: number; row: number[] }[] = []
  const ropeDirections: RopeDirections = {}
  for (const rope of ropes) {
    const directions: Record<number, number> = {}
    ropeDirections[rope.id] = directions
    const ids = [rope.fromId, ...[rope.pulleyId, ...(rope.via ?? [])].filter(Boolean), rope.toId]
    const nodes = ids.map(id => {
      const part = setup.parts.find(item => item.id === id)
      if (!part) return null
      const index = bodies.findIndex(body => body.id === (part.kind === 'pulley' ? part.mountId : part.id))
      if (part.kind === 'body') {
        const n = part.surfaceId ? axes[index] : horizontal
        return { point: add(starts[index], scale({ x: n.y, y: -n.x }, bodyHeight(part))), index, pulley: false }
      }
      return { point: part.point, index, pulley: part.kind === 'pulley' }
    })
    const row = bodies.map(() => 0)
    for (let i = 1; i < nodes.length; i++) {
      const a = nodes[i-1], b = nodes[i]
      if (!a || !b) return fail('Connect both endpoints for the pulley preview.')
      const delta = sub(b.point, a.point)
      const length = Math.hypot(delta.x, delta.y)
      if (!length) return fail('Separate consecutive rope attachments.')
      let direction = scale(delta, 1 / length)
      const axis = a.index >= 0 ? axes[a.index] : b.index >= 0 ? axes[b.index] : undefined
      if (axis) {
        const cross = Math.abs(delta.x * axis.y - delta.y * axis.x)
        if (cross > (2 + 17 * (Number(a.pulley) + Number(b.pulley)))) return angled('Align each moving rope segment with its body’s track or hanging direction.')
        direction = scale(axis, Math.sign(dot(axis, delta)))
      }
      const leg = bodies.map(() => 0)
      directions[i - 1] = Math.atan2(-direction.y, direction.x) * 180 / Math.PI
      for (const [node, sign] of [[a, -1], [b, 1]] as const) {
        if (node.index < 0) continue
        const coefficient = dot(direction, axes[node.index])
        if (Math.abs(coefficient) < .999) return angled('This route needs changing rope angles.')
        leg[node.index] += sign * coefficient
        row[node.index] += sign * coefficient
      }
      legs.push({ length: Math.abs(dot(delta, direction)) / unitsPerMeter, row: leg })
    }
    if (Math.abs(row.reduce((sum, c, i) => sum + c * speed[i], 0)) > 1e-7) return fail('Initial velocities must preserve each rope length.')
    rows.push(row)
  }
  const weighted = (row: number[], vector: number[]) => row.reduce((sum, c, i) => sum + c * vector[i], 0)
  // J a = 0 and M a = F - Jᵀ T give (J M⁻¹ Jᵀ) T = J M⁻¹ F.
  const tensions = solveRopeSystem(
    rows.map(row => rows.map(other => row.reduce((sum, c, i) => sum + c * other[i] / mass[i], 0))),
    rows.map(row => weighted(row, free)),
  )
  if (!tensions) return angled('These rope constraints are dependent or have no moving endpoint.')
  if (tensions.some(t => t < -1e-8)) return fail('A rope would go slack in this setup.')
  const acc = free.map((value, i) => value - rows.reduce((sum, row, j) => sum + row[i] * tensions[j], 0) / mass[i])
  function crossings(distance: number, v: number, a: number) {
    if (Math.abs(a) < 1e-12) return v ? [distance / v] : []
    const root = Math.sqrt(v*v + 2*a*distance)
    return [(-v-root)/a, (-v+root)/a]
  }
  let stop: string | undefined
  function boundary(distance: number, v: number, a: number) {
    for (const t of crossings(distance, v, a)) if (t > 1e-8 && t < limit) { limit = t; stop = 'A body reaches the end of a rope segment or surface.' }
  }
  for (const leg of legs) boundary(-leg.length, weighted(leg.row, speed), weighted(leg.row, acc))
  bodies.forEach((body, i) => {
    const surface = findSurface(setup.parts, body.surfaceId)
    if (!surface) return
    const start = positionOnSurface(body, surface)
    boundary(-start, speed[i], acc[i]); boundary(Number(surface.length) - start, speed[i], acc[i])
  })
  const bounds = previewBoundaries(setup.parts, bodies, viewport)
  const trackIds = bodies.map(body => body.surfaceId)
  const supported = Object.fromEntries(bodies.map(body => [body.id, Boolean(findSurface(setup.parts, body.surfaceId))]))
  const frame = (time: number, positions: Point[]): SimulationFrame => ({
    time, positions: Object.fromEntries(bodies.map((body, i) => [body.id, positions[i]])), supported,
  })
  const frames = [frame(0, starts)]
  let previous = starts
  if (speed.every(v => Math.abs(v) < tolerance) && acc.every(a => Math.abs(a) < tolerance)) {
    limit = 0
    stop = 'All objects remain in the same position.'
  }
  for (let i = 1; i <= Math.ceil(limit * 60); i++) {
    const time = Math.min(limit, i / 60)
    const next = starts.map((point, j) => add(point, scale(axes[j], unitsPerMeter * (speed[j] * time + .5 * acc[j] * time * time))))
    const collision = bounds.firstCollision(previous, next, trackIds)
    if (collision.stop) {
      const before = frames[frames.length - 1].time
      limit = before + (time - before) * collision.fraction
      if (limit > before) frames.push(frame(limit, previous.map((point, j) => lerp(point, next[j], collision.fraction))))
      stop = collision.stop
      break
    }
    frames.push(frame(time, next))
    if (bounds.allOffscreen(next)) {
      limit = time
      stop = 'All objects have left the preview area.'
      break
    }
    previous = next
  }
  if (!stop && limit === maxPreviewTime) stop = timeLimitMessage
  const events: Record<string, number | null> = {}
  for (const event of setup.parts) if (event.kind === 'event') {
    const i = bodies.findIndex(body => body.id === event.bodyId), d = readNumber(event.distance)
    events[event.id] = d === null || i < 0 ? null : d === 0 ? 0 : crossings(d, speed[i], acc[i]).filter(t => t >= 0 && t <= limit).sort((a,b) => a-b)[0] ?? null
  }
  return { status: 'ready', frames, events, stop, ropeDirections, tensions: Object.fromEntries(ropes.map((rope,i) => [rope.id,Math.max(0, tensions[i])])), accelerations: Object.fromEntries(bodies.map((body,i) => [body.id,acc[i]])) }
}

function acceleration(bodies: MovingBody[], springs: Spring[], positions: Point[], gravity: number) {
  const forces = bodies.map(body => add(body.force, { x: 0, y: -gravity * body.mass }))
  const endpointPosition = (endpoint: Endpoint) => endpoint.bodyIndex < 0 ? endpoint.point : add(positions[endpoint.bodyIndex], endpoint.point)

  for (const spring of springs) {
    const displacement = sub(endpointPosition(spring.b), endpointPosition(spring.a))
    const length = Math.hypot(displacement.x, displacement.y)
    if (length <= tolerance && spring.restLength > 0) return { stop: `${spring.name}'s endpoints meet. The spring direction is undefined there.` }
    const force = length <= tolerance ? { x: 0, y: 0 } : scale(displacement, spring.stiffness * (length - spring.restLength) / length)
    if (spring.a.bodyIndex >= 0) forces[spring.a.bodyIndex] = add(forces[spring.a.bodyIndex], force)
    if (spring.b.bodyIndex >= 0) forces[spring.b.bodyIndex] = sub(forces[spring.b.bodyIndex], force)
  }

  const values: Point[] = []
  for (const [i, body] of bodies.entries()) {
    const total = scale(forces[i], 1 / body.mass)
    if (body.track && dot(total, body.track.normal) > tolerance) body.track = undefined
    const value = body.track ? scale(body.track.tangent, dot(total, body.track.tangent)) : total
    if (!Number.isFinite(value.x) || !Number.isFinite(value.y)) return { stop: 'The required acceleration is too large for this preview.' }
    values.push(value)
  }
  return { values }
}

export function simulateSetup({ parts, gravity }: Setup, duration = maxPreviewTime,
  viewport: PreviewViewport = { x: 0, y: 0, width: 700, height: 350 },
): SimulationResult {
  const timeLimit = Number.isFinite(duration) ? Math.min(maxPreviewTime, Math.max(0, duration)) : maxPreviewTime
  if (parts.some(part => part.kind === 'rope' && (part.fromId || part.toId))) return simulatePulley({ parts, gravity }, timeLimit, viewport)
  const issues = new Set<string>()
  const g = readNumber(gravity, { min: 0 })
  if (g === null) issues.add('Enter gravity in the diagram properties.')
  const bodyParts = parts.filter(part => part.kind === 'body')
  if (bodyParts.length === 0) issues.add('Add a body to preview motion.')

  const tracks = new Map<string, Track>()
  for (const part of parts) {
    if (part.kind !== 'surface') continue
    const angle = surfaceAngle(part)
    const length = readNumber(part.length, lengthBounds)
    if (angle === null || length === null) {
      issues.add(`Enter a valid angle and length for ${partName(part)}.`)
      continue
    }
    const theta = radians(angle)
    tracks.set(part.id, { id: part.id, name: partName(part), start: canvasToWorld(part.point), tangent: { x: Math.cos(theta), y: -Math.sin(theta) }, normal: { x: Math.sin(theta), y: Math.cos(theta) }, length })
  }

  const bodies = bodyParts.map(part => {
    const name = partName(part)
    const mass = readNumber(part.mass, { min: 0 })
    const speed = readNumber(part.velocity)
    if (mass === null || mass === 0) issues.add(`Enter a positive mass for ${name}.`)
    if (speed === null) issues.add(`Enter the initial velocity for ${name}.`)
    const track = tracks.get(part.surfaceId)
    const surface = findSurface(parts, part.surfaceId)
    const along = readNumber(part.along, { min: 0, max: track?.length })
    if (track && surface && (along === null || along !== positionOnSurface(part, surface))) issues.add(`Enter a release position on ${track.name} for ${name}.`)
    let force = { x: 0, y: 0 }
    for (const applied of parts) {
      if (applied.kind !== 'force' || applied.bodyId !== part.id) continue
      const magnitude = readNumber(applied.magnitude, { min: 0 })
      const angle = readNumber(applied.angle)
      if (magnitude === 0) continue
      if (magnitude === null || angle === null) {
        issues.add(`Enter the magnitude and direction for ${partName(applied)}.`)
        continue
      }
      const theta = radians(angle % 360)
      force = add(force, scale({ x: Math.cos(theta), y: Math.sin(theta) }, magnitude))
    }
    return {
      part, mass: mass || 1, track, force, start: canvasToWorld(attachedPoint(part, surface)),
      velocity: scale(track?.tangent ?? horizontal, speed ?? 0),
      centerOffset: scale(track?.normal ?? { x: 0, y: 1 }, bodyHeight(part) / unitsPerMeter),
    }
  })

  const springs: Spring[] = []
  const stiffnessByBody = bodies.map(() => 0)
  function resolveEndpoint(id: string): Endpoint | null {
    const bodyIndex = bodies.findIndex(body => body.part.id === id)
    if (bodyIndex >= 0) return { bodyIndex, point: bodies[bodyIndex].centerOffset }
    const part = parts.find(part => part.id === id && (part.kind === 'anchor' || part.kind === 'pivot'))
    return part ? { bodyIndex: -1, point: canvasToWorld(part.point) } : null
  }

  for (const part of parts) {
    if (part.kind === 'pivot' && part.bodyId) issues.add(`${partName(part)} supports a body. Rotation and pivot reactions are outside this preview.`)
    if (!isConnector(part)) continue
    const a = resolveEndpoint(part.fromId)
    const b = resolveEndpoint(part.toId)
    if ((a?.bodyIndex ?? -1) < 0 && (b?.bodyIndex ?? -1) < 0) continue
    const name = partName(part)
    if (part.kind === 'rope') {
      issues.add(`${name} constrains a body. Rope and pulley motion is outside this preview.`)
      continue
    }
    const stiffness = readNumber(part.stiffness, { min: 0 })
    const restLength = readNumber(part.length, { min: 0 })
    if (!a || !b || !stiffness || !restLength) {
      issues.add(`Connect both ends of ${name} and enter its positive spring constant and rest length.`)
      continue
    }
    springs.push({ name, a, b, stiffness, restLength })
    for (const endpoint of [a, b]) if (endpoint.bodyIndex >= 0) stiffnessByBody[endpoint.bodyIndex] += stiffness
  }

  const fastestRate = Math.sqrt(2 * Math.max(0, ...bodies.map((body, i) => stiffnessByBody[i] / body.mass)))
  const step = Math.min(1 / 240, .05 / fastestRate)
  if (step < 1 / 2400) issues.add('The spring constants and masses make this setup too stiff for the preview.')
  if (issues.size || g === null) return { status: 'unavailable', issues: [...issues] }

  const events = Object.fromEntries(parts.filter(part => part.kind === 'event').map(part => [part.id, null])) as Record<string, number | null>
  const markers = parts.flatMap(part => {
    if (part.kind !== 'event') return []
    const index = bodies.findIndex(body => body.part.id === part.bodyId)
    const distance = readNumber(part.distance, distanceBounds)
    if (index < 0 || distance === null) return []
    if (distance === 0) events[part.id] = 0
    return [{ part, index, distance }]
  })

  const along = (position: Point, body: MovingBody, track?: Track) => dot(sub(position, body.start), track?.tangent ?? horizontal)
  const launchTracks = bodies.map(body => body.track)
  const bounds = previewBoundaries(parts, bodyParts, viewport)
  let positions = bodies.map(body => body.start)
  let velocities = bodies.map(body => body.velocity)
  let time = 0
  const frames: SimulationFrame[] = []
  let current = acceleration(bodies, springs, positions, g)
  const saveFrame = () => {
    const frame = {
      time,
      positions: Object.fromEntries(bodies.map((body, i) => [body.part.id, worldToCanvas(positions[i])])),
      supported: Object.fromEntries(bodies.map(body => [body.part.id, Boolean(body.track)])),
    }
    if (frames.at(-1)?.time === time) frames[frames.length - 1] = frame
    else frames.push(frame)
  }
  saveFrame()
  let stop = current.stop
  let returned = 0
  let nearRelease = true

  while (!stop && current.values && time + tolerance < timeLimit) {
    if (velocities.every(v => Math.hypot(v.x, v.y) < tolerance)
      && current.values.every(a => Math.hypot(a.x, a.y) < tolerance)) {
      stop = 'All objects remain in the same position.'
      break
    }
    let dt = Math.min(step, timeLimit - time)
    const derivatives = current.values
    let next = positions.map((point, i) => add(point, add(scale(velocities[i], dt), scale(derivatives[i], dt * dt / 2))))
    if (next.some(point => !Number.isFinite(point.x + point.y))) {
      stop = 'The required position is too large for this preview.'
      break
    }
    const exits = bodies.map(({ track }, i) => {
      if (!track) return Infinity
      const from = dot(sub(positions[i], track.start), track.tangent)
      const to = dot(sub(next[i], track.start), track.tangent)
      const min = -bounds.support[i].right
      const max = track.length - bounds.support[i].left
      if (to >= min - tolerance && to <= max + tolerance) return Infinity
      const edge = to < min ? min : max
      return Math.max(0, (edge - from) / (to - from))
    })
    const collision = bounds.firstCollision(positions.map(worldToCanvas), next.map(worldToCanvas), bodies.map(body => body.track?.id))
    const fraction = Math.min(1, collision.fraction, ...exits)
    if (fraction < 1) {
      next = next.map((point, i) => lerp(positions[i], point, fraction))
      dt *= fraction
    }
    for (const { part, index, distance } of markers) {
      if (events[part.id] !== null) continue
      const body = bodies[index]
      const from = along(positions[index], body, launchTracks[index])
      const to = along(next[index], body, launchTracks[index])
      if ((distance > 0 && from < distance && to >= distance) || (distance < 0 && from > distance && to <= distance)) {
        events[part.id] = time + dt * (distance - from) / (to - from)
      }
    }
    positions = next
    time += dt
    if (collision.stop && collision.fraction <= fraction) {
      stop = collision.stop
      break
    }
    if (bounds.allOffscreen(positions.map(worldToCanvas))) {
      stop = 'All objects have left the preview area.'
      break
    }
    const trackCount = bodies.filter(body => body.track).length
    const result = acceleration(bodies, springs, positions, g)
    if (!result.values) { stop = result.stop; break }
    const nextAcceleration = result.values
    velocities = velocities.map((velocity, i) => add(velocity, scale(add(derivatives[i], nextAcceleration[i]), dt / 2)))
    for (const [i, exit] of exits.entries()) if (exit <= fraction) bodies[i].track = undefined
    current = exits.some(exit => exit <= fraction) ? acceleration(bodies, springs, positions, g) : result
    stop = current.stop
    const repeatsRelease = bodies.every((body, i) => {
      const delta = sub(positions[i], body.start)
      const speedDelta = sub(velocities[i], body.velocity)
      const rate = Math.hypot(nextAcceleration[i].x, nextAcceleration[i].y)
      return Math.hypot(delta.x, delta.y) < .005 + step * Math.hypot(body.velocity.x, body.velocity.y)
        && Math.hypot(speedDelta.x, speedDelta.y) < .005 + step * rate
    })
    if (repeatsRelease && !nearRelease && ++returned === 2) stop = 'The motion has returned to the release state twice.'
    nearRelease = repeatsRelease
    if (bodies.filter(body => body.track).length !== trackCount || time - frames[frames.length - 1].time + tolerance >= 1 / 60) saveFrame()
  }

  if (time !== frames[frames.length - 1].time) saveFrame()
  return { status: 'ready', frames, events, stop: stop ?? (timeLimit === maxPreviewTime ? timeLimitMessage : undefined) }
}

export function sampleSimulation(frames: SimulationFrame[], time: number): SimulationFrame {
  const first = frames[0]
  const last = frames[frames.length - 1]
  if (time <= first.time) return first
  if (time >= last.time) return last
  let low = 0
  let high = frames.length - 1
  while (high - low > 1) {
    const middle = (low + high) >>> 1
    if (frames[middle].time <= time) low = middle
    else high = middle
  }
  const before = frames[low]
  const after = frames[high]
  const fraction = (time - before.time) / (after.time - before.time)
  return {
    time,
    positions: Object.fromEntries(Object.entries(before.positions).map(([id, point]) => [id, lerp(point, after.positions[id], fraction)])),
    supported: before.supported,
    ropeForces: fraction < 0.5 ? before.ropeForces : after.ropeForces,
  }
}
