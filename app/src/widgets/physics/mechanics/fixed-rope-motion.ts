import {
  attachedPoint, bodyHeight, distanceBounds, findSurface, lengthBounds, offset, partName, pulleyWrap,
  radians, readNumber, surfaceAngle, unitsPerMeter,
  type Body, type Connector, type Point, type PulleyWrap, type Setup, type Surface,
} from './model'
import { previewBoundaries, type PreviewViewport } from './preview-boundaries'
import type { SimulationFrame, SimulationResult } from './simulation'

const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y })
const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y })
const scale = (a: Point, s: number): Point => ({ x: a.x * s, y: a.y * s })
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y
const zero = { x: 0, y: 0 }
const down = { x: 0, y: 1 }
const right = { x: 1, y: 0 }
const epsilon = 1e-8

type Endpoint = { bodyIndex: number; point: Point }
type RopeRoute = { id: string; name: string; runs: [Endpoint, Endpoint][]; wraps: PulleyWrap[] }
type RopeState = { length: number; gradient: Point[]; curvature: number; angles: Record<number, number> }
type BodyDynamics = {
  mass: number; speed: number; start: Point; center: Point; acceleration: Point; velocityAxis: Point
  surface?: Surface; length: number | null; tangent: Point; normal: Point
}

export function solveRopeSystem(coefficients: number[][], rhs: number[]): number[] | undefined {
  const matrix = coefficients.map((row, i) => [...row, rhs[i]])
  for (let j = 0; j < matrix.length; j++) {
    let pivot = j
    for (let i = j + 1; i < matrix.length; i++) {
      if (Math.abs(matrix[i][j]) > Math.abs(matrix[pivot][j])) pivot = i
    }
    const row = matrix[pivot]
    const divisor = row[j]
    if (!Number.isFinite(divisor) || Math.abs(divisor) < 1e-12) return
    matrix[pivot] = matrix[j]
    matrix[j] = row.map(value => value / divisor)
    for (let i = 0; i < matrix.length; i++) {
      if (i === j) continue
      const factor = matrix[i][j]
      matrix[i] = matrix[i].map((value, k) => value - factor * matrix[j][k])
    }
  }
  const result = matrix.map(row => row[matrix.length])
  if (result.every(Number.isFinite)) return result
}

export function simulateFixedRopes(setup: Setup, ropes: Connector[], duration: number, viewport: PreviewViewport): SimulationResult {
  const fail = (message: string): SimulationResult => ({ status: 'unavailable', issues: [message] })
  const { parts } = setup
  const bodies = parts.filter((part): part is Body => part.kind === 'body')
  const indexById = new Map(bodies.map((body, i) => [body.id, i]))
  const routedBodies = new Set(ropes.flatMap(rope => [rope.fromId, rope.toId]))
  const gravity = readNumber(setup.gravity, { min: 0 })
  if (gravity === null) return fail('Enter gravity for the pulley preview.')

  const dynamics: BodyDynamics[] = []
  for (const body of bodies) {
    const mass = readNumber(body.mass, { min: 0 }), speed = readNumber(body.velocity)
    if (!mass || speed === null) return fail(`Enter mass and initial velocity for ${partName(body)}.`)
    const surface = findSurface(parts, body.surfaceId)
    const slope = surface ? surfaceAngle(surface) : 0
    const length = surface ? readNumber(surface.length, lengthBounds) : null
    if (surface && (slope === null || length === null)) return fail(`Enter a valid angle and length for ${partName(surface)}.`)
    const tangent = { x: Math.cos(radians(slope ?? 0)), y: Math.sin(radians(slope ?? 0)) }
    const normal = { x: tangent.y, y: -tangent.x }
    const start = scale(attachedPoint(body, surface), 1 / unitsPerMeter)
    const velocityAxis = surface ? tangent : routedBodies.has(body.id) ? down : right
    let acceleration = scale(down, gravity)
    for (const load of parts) {
      if (load.kind !== 'force' || load.bodyId !== body.id) continue
      const magnitude = readNumber(load.magnitude, { min: 0 }), angle = readNumber(load.angle)
      if (magnitude === 0) continue
      if (magnitude === null || angle === null) return fail('Enter the applied force and its direction.')
      acceleration = add(acceleration, scale(offset(zero, angle, 1), magnitude / mass))
    }
    dynamics.push({ mass, surface, length, tangent, normal, start, velocityAxis, acceleration, speed,
      center: scale(normal, bodyHeight(body) / unitsPerMeter) })
  }

  function resolve(id: string): Endpoint | undefined {
    const bodyIndex = indexById.get(id)
    if (bodyIndex !== undefined) return { bodyIndex, point: dynamics[bodyIndex].center }
    const part = parts.find(item => item.id === id)
    if (part && (part.kind === 'anchor' || part.kind === 'pivot')) return fixedPoint(part.point)
  }

  const fixedPoint = (point: Point): Endpoint => ({ bodyIndex: -1, point: scale(point, 1 / unitsPerMeter) })
  const starts = dynamics.map(body => body.start)
  const pointAt = (end: Endpoint, positions: Point[]) => end.bodyIndex < 0 ? end.point : add(positions[end.bodyIndex], end.point)
  const routes: RopeRoute[] = []
  for (const rope of ropes) {
    const first = resolve(rope.fromId), last = resolve(rope.toId)
    if (!first || !last) return fail(`Connect both ends of ${partName(rope)} to a body or anchor.`)
    if (first.bodyIndex < 0 && last.bodyIndex < 0) continue
    const nodes = [scale(pointAt(first, starts), unitsPerMeter)]
    for (const id of [rope.pulleyId, ...(rope.via ?? [])].filter(Boolean)) {
      const wheel = parts.find(part => part.id === id && part.kind === 'pulley')
      if (!wheel) return fail(`Connect ${partName(rope)} to a pulley in this diagram.`)
      nodes.push(wheel.point)
    }
    nodes.push(scale(pointAt(last, starts), unitsPerMeter))
    const wraps = nodes.slice(1, -1).map((wheel, i) => pulleyWrap(nodes[i], wheel, nodes[i + 2]))
    // Each fixed wheel contributes a constant arc. The straight spans between its rim points change length.
    const entries = [...wraps.map(wrap => fixedPoint(wrap.entry)), last]
    const exits = [first, ...wraps.map(wrap => fixedPoint(wrap.exit))]
    routes.push({ id: rope.id, name: partName(rope), runs: exits.map((exit, i) => [exit, entries[i]]), wraps })
  }
  if (!routes.length) return fail('Attach a rope to at least one body.')

  const project = (value: Point, i: number) => {
    const { surface, tangent } = dynamics[i]
    return surface ? scale(tangent, dot(value, tangent)) : value
  }
  const free = dynamics.map((body, i) => project(body.acceleration, i))
  const inverseMass = (value: Point, i: number) => scale(project(value, i), 1 / dynamics[i].mass)
  const rate = (row: RopeState, values: Point[]) => row.gradient.reduce((sum, value, i) => sum + dot(value, values[i]), 0)

  function measure(positions: Point[], velocities: Point[]): RopeState[] | undefined {
    const state: RopeState[] = []
    for (const route of routes) {
      const row: RopeState = { length: 0, gradient: bodies.map(() => zero), curvature: 0, angles: {} }
      for (const [leg, [from, to]] of route.runs.entries()) {
        const delta = sub(pointAt(to, positions), pointAt(from, positions))
        const length = Math.hypot(delta.x, delta.y)
        if (length < epsilon || !Number.isFinite(length)) return
        const direction = scale(delta, 1 / length)
        const relative = sub(velocities[to.bodyIndex] ?? zero, velocities[from.bodyIndex] ?? zero)
        const along = dot(relative, direction)
        row.length += length
        row.curvature += Math.max(0, dot(relative, relative) - along * along) / length
        row.angles[leg] = Math.atan2(-direction.y, direction.x) * 180 / Math.PI
        if (from.bodyIndex >= 0) row.gradient[from.bodyIndex] = sub(row.gradient[from.bodyIndex], direction)
        if (to.bodyIndex >= 0) row.gradient[to.bodyIndex] = add(row.gradient[to.bodyIndex], direction)
      }
      state.push(row)
    }
    return state
  }

  // Differentiating L(q) = L₀ twice gives J·a + dJ/dt·v = 0.
  const solve = (rows: RopeState[], rhs: number[]) => {
    const weighted = rows.map(row => row.gradient.map(inverseMass))
    return solveRopeSystem(rows.map(row => weighted.map(column => rate(row, column))), rhs)
  }
  const reaction = (rows: RopeState[], multipliers: number[], i: number) =>
    rows.reduce((sum, row, j) => add(sum, scale(row.gradient[i], -multipliers[j])), zero)
  const correct = (values: Point[], rows: RopeState[], errors: number[]) => {
    if (errors.every(error => Math.abs(error) < epsilon)) return values
    const multipliers = solve(rows, errors)
    return multipliers && values.map((value, i) => add(value, inverseMass(reaction(rows, multipliers, i), i)))
  }

  function dynamicsAt(rows: RopeState[]) {
    const tensions = solve(rows, rows.map(row => rate(row, free) + row.curvature))
    if (!tensions) return { stop: 'The rope constraints are dependent or have no free direction of motion.' }
    const slack = tensions.findIndex(value => value < -epsilon)
    if (slack >= 0) return { stop: `${routes[slack].name} goes slack.` }
    const reactions = bodies.map((_, i) => reaction(rows, tensions, i))
    const lifted = dynamics.findIndex(({ surface, normal, acceleration, mass }, i) =>
      surface && dot(add(acceleration, scale(reactions[i], 1 / mass)), normal) > epsilon)
    if (lifted >= 0) return { stop: `${partName(bodies[lifted])} loses contact with its surface.` }
    return { tensions: tensions.map(value => Math.max(0, value)),
      accelerations: free.map((value, i) => add(value, inverseMass(reactions[i], i))) }
  }

  let positions = starts
  let velocities = dynamics.map(body => scale(body.velocityAxis, body.speed))
  let state = measure(positions, velocities)
  if (!state) return fail('Separate consecutive rope attachments.')
  if (state.some(row => Math.abs(rate(row, velocities)) > 1e-7)) return fail('Initial velocities must preserve each rope length. Try starting the bodies at rest.')
  const lengths = state.map(row => row.length)
  let motion = dynamicsAt(state)
  if (!motion.accelerations) return fail(motion.stop)

  const bounds = previewBoundaries(parts, bodies, viewport)
  const trackIds = bodies.map(body => body.surfaceId)
  const supported = Object.fromEntries(dynamics.map(({ surface }, i) => [bodies[i].id, Boolean(surface)]))
  const worldToCanvas = (point: Point) => scale(point, unitsPerMeter)
  const markers = parts.flatMap(part => {
    if (part.kind !== 'event') return []
    const index = indexById.get(part.bodyId), distance = readNumber(part.distance, distanceBounds)
    return index === undefined || distance === null ? [] : [{ id: part.id, index, distance }]
  })
  const events = Object.fromEntries(parts.flatMap(part => part.kind === 'event' ? [[part.id, null]] : [])) as Record<string, number | null>
  for (const marker of markers) if (marker.distance === 0) events[marker.id] = 0

  const frames: SimulationFrame[] = []
  let time = 0
  let stop: string | undefined
  function recordCrossings(next: Point[], step: number) {
    for (const { id, index, distance } of markers) {
      if (events[id] !== null) continue
      const { start, velocityAxis } = dynamics[index]
      const from = dot(sub(positions[index], start), velocityAxis)
      const to = dot(sub(next[index], start), velocityAxis)
      if ((distance > 0 && from < distance && to >= distance) || (distance < 0 && from > distance && to <= distance)) {
        events[id] = time + step * (distance - from) / (to - from)
      }
    }
  }
  function saveFrame(at: number, points: Point[], rows: RopeState[], force: number[]) {
    frames.push({
      time: at, positions: Object.fromEntries(points.map((point, i) => [bodies[i].id, worldToCanvas(point)])), supported,
      ropeForces: {
        tensions: Object.fromEntries(routes.map((route, i) => [route.id, force[i]])),
        ropeDirections: Object.fromEntries(routes.map((route, i) => [route.id, rows[i].angles])),
      },
    })
  }
  saveFrame(0, positions, state, motion.tensions)
  while (time + epsilon < duration) {
    if (velocities.every(v => Math.hypot(v.x, v.y) < epsilon)
      && motion.accelerations.every(a => Math.hypot(a.x, a.y) < epsilon)) {
      stop = 'All objects remain in the same position.'
      break
    }
    const dt = Math.min(1 / 240, duration - time)
    const previousAcc = motion.accelerations
    let predicted = positions.map((point, i) => add(point, scale(add(velocities[i], scale(previousAcc[i], dt / 2)), dt)))
    const halfStep = velocities.map((value, i) => add(value, scale(previousAcc[i], dt / 2)))
    let nextState = measure(predicted, halfStep)
    // Correct numerical drift along the same movable directions used for the tension solve.
    for (let attempt = 0; nextState && attempt < 5; attempt++) {
      const error = nextState.map((row, i) => row.length - lengths[i])
      if (error.every(value => Math.abs(value) < epsilon)) break
      const corrected = correct(predicted, nextState, error)
      if (!corrected) { nextState = undefined; break }
      predicted = corrected
      nextState = measure(predicted, halfStep)
    }
    if (!nextState || nextState.some((row, i) => Math.abs(row.length - lengths[i]) >= epsilon)) {
      stop = 'The rope route can no longer maintain its length.'
      break
    }
    const collision = bounds.firstCollision(positions.map(worldToCanvas), predicted.map(worldToCanvas), trackIds)
    let fraction = Math.min(1, collision.fraction)
    let stepStop = collision.stop
    for (const [i, body] of dynamics.entries()) {
      if (!body.surface || body.length === null) continue
      const start = scale(body.surface.point, 1 / unitsPerMeter)
      const from = dot(sub(positions[i], start), body.tangent)
      const to = dot(sub(predicted[i], start), body.tangent)
      const edge = to < 0 ? 0 : body.length
      if (to >= -epsilon && to <= body.length + epsilon) continue
      const at = Math.max(0, (edge - from) / (to - from))
      if (at > fraction) continue
      fraction = at
      stepStop = `${partName(bodies[i])} reaches the end of ${partName(body.surface)}.`
    }
    const next = fraction < 1 ? positions.map((point, i) => add(point, scale(sub(predicted[i], point), fraction))) : predicted
    if (stepStop) {
      recordCrossings(next, dt * fraction)
      if (fraction > epsilon) saveFrame(time + dt * fraction, next, measure(next, velocities) ?? state, motion.tensions)
      stop = stepStop
      break
    }

    const provisional = dynamicsAt(nextState)
    if (!provisional.accelerations) { stop = provisional.stop; break }
    const predictedVelocity = halfStep.map((value, i) => add(value, scale(provisional.accelerations[i], dt / 2)))
    const nextVelocity = correct(predictedVelocity, nextState, nextState.map(row => rate(row, predictedVelocity)))
    const updated = nextVelocity && measure(next, nextVelocity)
    if (!nextVelocity || !updated) { stop = 'The rope route can no longer maintain its length.'; break }
    const nextMotion = dynamicsAt(updated)
    if (!nextMotion.accelerations) { stop = nextMotion.stop; break }
    recordCrossings(next, dt)
    positions = next
    velocities = nextVelocity
    state = updated
    motion = nextMotion
    time += dt
    if (time - frames.at(-1)!.time + epsilon >= 1 / 60) saveFrame(time, positions, state, motion.tensions)
    if (bounds.allOffscreen(positions.map(worldToCanvas))) { stop = 'All objects have left the preview area.'; break }
  }
  if (time > frames.at(-1)!.time) saveFrame(time, positions, state, motion.tensions)
  return {
    status: 'ready', frames, events, stop, ...frames[0].ropeForces,
    ropeWraps: Object.fromEntries(routes.map(route => [route.id, route.wraps])),
  }
}
