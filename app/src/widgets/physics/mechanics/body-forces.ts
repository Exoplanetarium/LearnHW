import {
  attachedPoint, bodyHeight, canAttach, describeForces, findSurface, offset, partName, readNumber, surfaceAngle, unitsPerMeter,
  type AppliedForce, type Body, type DiagramForce, type Point, type Setup,
} from './model'
import type { RopeForces, SimulationFrame } from './simulation'

export function describeBodyForces(
  { parts, gravity }: Setup, body: Body, frame?: SimulationFrame, solved?: Partial<RopeForces>,
) {
  const positions = frame?.positions
  const ropeForces = frame?.ropeForces ?? solved
  const surface = findSurface(parts, body.surfaceId)
  const byId = new Map(parts.map(part => [part.id, part]))
  const linked: DiagramForce[] = []

  function endpoint(id: string): Point | undefined {
    const part = byId.get(id)
    if (!part) return
    if (part.kind === 'body') {
      const track = findSurface(parts, part.surfaceId)
      if (track && surfaceAngle(track) === null) return
      const point = positions?.[id] ?? attachedPoint(part, track)
      return offset(point, 90 - (track ? surfaceAngle(track) ?? 0 : 0), bodyHeight(part))
    }
    if (part.kind === 'pulley') {
      const mount = byId.get(part.mountId ?? '')
      if (mount?.kind === 'body' && positions?.[mount.id]) {
        const release = attachedPoint(mount, findSurface(parts, mount.surfaceId))
        const point = positions[mount.id]
        return { x: part.point.x + point.x - release.x, y: part.point.y + point.y - release.y }
      }
      return part.point
    }
    if (canAttach(part)) return part.point
  }

  let springs = 0
  let tensions = 0
  for (const part of parts) {
    if (part.kind === 'spring' && (part.fromId === body.id || part.toId === body.id)) {
      const own = endpoint(body.id)
      const other = endpoint(part.fromId === body.id ? part.toId : part.fromId)
      const rest = readNumber(part.length, { min: 0 })
      const stiffness = readNumber(part.stiffness, { min: 0 })
      const length = own && other ? Math.hypot(other.x - own.x, other.y - own.y) / unitsPerMeter : null
      const extension = length !== null && rest !== null ? length - rest : null
      const relaxed = extension !== null && Math.abs(extension) < 1e-8
      const magnitude = relaxed ? 0 : extension !== null && stiffness && length ? stiffness * Math.abs(extension) : null
      const angle = own && other && length && extension !== null && !relaxed
        ? direction(own, other) + (extension < 0 ? 180 : 0) : null
      linked.push({
        id: part.id, name: `Spring force (${partName(part)})`, symbol: `Fₛ${++springs}`, kind: 'spring', angle, magnitude,
        note: magnitude === 0 ? 'At rest length' : magnitude === null ? 'Check the endpoints, rest length, and spring constant' : undefined,
      })
    } else if (part.kind === 'rope') {
      const route = [part.fromId, ...[part.pulleyId, ...(part.via ?? [])].filter(Boolean), part.toId]
      for (const [index, id] of route.entries()) {
        const node = byId.get(id)
        if (id !== body.id && (node?.kind !== 'pulley' || node.mountId !== body.id)) continue
        for (const neighbor of [index - 1, index + 1]) {
          if (neighbor < 0 || neighbor >= route.length) continue
          const own = endpoint(id)
          const other = endpoint(route[neighbor])
          const leg = Math.min(index, neighbor)
          const solvedAngle = ropeForces?.ropeDirections?.[part.id]?.[leg]
          const angle = solvedAngle !== undefined ? solvedAngle + (neighbor < index ? 180 : 0)
            : own && other && (own.x !== other.x || own.y !== other.y) ? direction(own, other) : null
          const magnitude = ropeForces?.tensions?.[part.id] ?? null
          linked.push({
            id: `${part.id}-${index}-${neighbor}`, name: `Tension (${partName(part)})`, symbol: `T${++tensions}`,
            kind: 'tension', angle, magnitude,
            note: magnitude === null ? 'If taut' : node?.kind === 'pulley' ? `Via ${partName(node)}` : undefined,
          })
        }
      }
    } else if (part.kind === 'pivot' && part.bodyId === body.id) {
      linked.push({
        id: part.id, name: `Pivot reaction (${partName(part)})`, symbol: 'R', kind: 'pivot',
        angle: null, magnitude: null,
      })
    }
  }

  const applied = parts.filter((part): part is AppliedForce => part.kind === 'force' && part.bodyId === body.id)
  const contactSurface = frame?.supported?.[body.id] === false ? undefined : surface
  return describeForces(gravity, body, contactSurface, applied, linked)
}

function direction(from: Point, to: Point) {
  return Math.atan2(from.y - to.y, to.x - from.x) * 180 / Math.PI
}
