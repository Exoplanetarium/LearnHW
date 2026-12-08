import { attachedPoint, findSurface, partName, pulleyRadius, radians, surfaceAngle, surfaceLength, unitsPerMeter, type Body, type Part, type Point } from './model'

export type PreviewViewport = Point & { width: number; height: number }

const rectangle = (left: number, top: number, width: number, height: number) =>
  [{ x: left, y: top }, { x: left + width, y: top }, { x: left + width, y: top + height }, { x: left, y: top + height }]

function wheel(x: number, y: number, radius: number) {
  return Array.from({ length: 32 }, (_, i) => ({
    x: x + radius * Math.cos(i * Math.PI / 16),
    y: y + radius * Math.sin(i * Math.PI / 16),
  }))
}

function bodyOutline(body: Body) {
  switch (body.shape) {
    case 'ball': return [wheel(0, -20, 20)]
    case 'beam': return [rectangle(-50, -18, 100, 18)]
    case 'cart': return [rectangle(-30, -32, 60, 22), wheel(-19, -7, 7), wheel(19, -7, 7)]
    case 'block': return [rectangle(-25, -38, 50, 38)]
  }
}

function polygon(points: Point[], angle: number) {
  const theta = radians(angle)
  const cos = Math.cos(theta)
  const sin = Math.sin(theta)
  const vertices = points.map(({ x, y }) => ({ x: x * cos - y * sin, y: x * sin + y * cos }))
  const axes = vertices.map((point, i) => {
    const next = vertices[(i + 1) % vertices.length]
    return { x: point.y - next.y, y: next.x - point.x }
  })
  return { vertices, axes }
}

type Polygon = ReturnType<typeof polygon>
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y
const difference = (a: Point, b: Point) => ({ x: a.x - b.x, y: a.y - b.y })

// Sweep translating polygons through the step using their separating axes.
function impact(a: Polygon, b: Polygon, start: Point, end: Point) {
  let entry = -Infinity
  let exit = Infinity
  const movement = difference(end, start)
  for (const axis of [...a.axes, ...b.axes]) {
    const pa = a.vertices.map(point => dot(point, axis))
    const pb = b.vertices.map(point => dot(point, axis))
    const offset = dot(start, axis)
    const min = Math.min(...pb) - Math.max(...pa) - offset
    const max = Math.max(...pb) - Math.min(...pa) - offset
    const speed = dot(movement, axis)
    if (Math.abs(speed) < 1e-9) {
      if (min > 1e-8 || max < -1e-8) return Infinity
    } else {
      entry = Math.max(entry, Math.min(min / speed, max / speed))
      exit = Math.min(exit, Math.max(min / speed, max / speed))
      if (entry > exit + 1e-8) return Infinity
    }
  }
  // Existing overlaps in authored setups are ignored until the objects separate.
  return exit > 1e-8 && entry >= -1e-8 && entry <= 1 + 1e-8 ? Math.max(0, Math.min(1, entry)) : Infinity
}

export function previewBoundaries(parts: Part[], bodies: Body[], viewport: PreviewViewport) {
  const shapes = bodies.map(body => {
    const surface = findSurface(parts, body.surfaceId)
    const outlines = bodyOutline(body)
    const contact = outlines.flat().filter(point => Math.abs(point.y) < 1e-8)
    const polygons = outlines.map(points => polygon(points, surface ? surfaceAngle(surface) ?? 0 : 0))
    const points = polygons.flatMap(shape => shape.vertices)
    return {
      polygons,
      support: { left: Math.min(...contact.map(point => point.x)) / unitsPerMeter,
        right: Math.max(...contact.map(point => point.x)) / unitsPerMeter },
      left: Math.min(...points.map(point => point.x)), right: Math.max(...points.map(point => point.x)),
      top: Math.min(...points.map(point => point.y)), bottom: Math.max(...points.map(point => point.y)),
    }
  })
  const surfaces = parts.filter(part => part.kind === 'surface').map(part => ({
    part, shape: polygon(rectangle(0, 0, unitsPerMeter * surfaceLength(part), 15), surfaceAngle(part) ?? 0),
  }))
  const pulleys = parts.flatMap(part => part.kind === 'pulley' ? [{
    part, shape: polygon(wheel(0, 0, pulleyRadius), 0), mount: bodies.findIndex(body => body.id === part.mountId),
  }] : [])
  const releasePoints = bodies.map(body => attachedPoint(body, findSurface(parts, body.surfaceId)))

  function allOffscreen(positions: Point[]) {
    return positions.every(({ x, y }, i) => {
      const shape = shapes[i]
      return x + shape.right < viewport.x || x + shape.left > viewport.x + viewport.width
        || y + shape.bottom < viewport.y || y + shape.top > viewport.y + viewport.height
    })
  }

  function firstCollision(from: Point[], to: Point[], tracks: (string | undefined)[]) {
    let fraction = Infinity
    let stop: string | undefined
    for (const [i, body] of bodies.entries()) {
      for (const { part, shape } of surfaces) {
        if (part.id === tracks[i]) continue
        for (const outline of shapes[i].polygons) {
          const at = impact(outline, shape, difference(from[i], part.point), difference(to[i], part.point))
          if (at >= fraction) continue
          fraction = at
          stop = `${partName(body)} collides with ${partName(part)}.`
        }
      }
      for (const { part, shape, mount } of pulleys) {
        if (mount === i) continue
        const fromCenter = mount < 0 ? part.point : difference(part.point, difference(releasePoints[mount], from[mount]))
        const toCenter = mount < 0 ? part.point : difference(part.point, difference(releasePoints[mount], to[mount]))
        for (const outline of shapes[i].polygons) {
          const at = impact(outline, shape, difference(from[i], fromCenter), difference(to[i], toCenter))
          if (at >= fraction) continue
          fraction = at
          stop = `${partName(body)} collides with ${partName(part)}.`
        }
      }
      for (let j = i + 1; j < bodies.length; j++) {
        const start = difference(from[i], from[j])
        const end = difference(to[i], to[j])
        const a = shapes[i], b = shapes[j]
        if (Math.min(start.x, end.x) + a.left > b.right || Math.max(start.x, end.x) + a.right < b.left
          || Math.min(start.y, end.y) + a.top > b.bottom || Math.max(start.y, end.y) + a.bottom < b.top) continue
        for (const outline of a.polygons) for (const other of b.polygons) {
          const at = impact(outline, other, start, end)
          if (at >= fraction) continue
          fraction = at
          stop = `${partName(body)} collides with ${partName(bodies[j])}.`
        }
      }
    }
    return { fraction, stop }
  }

  return { allOffscreen, firstCollision, support: shapes.map(shape => shape.support) }
}
