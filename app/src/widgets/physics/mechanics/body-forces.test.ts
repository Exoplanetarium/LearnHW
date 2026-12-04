import { describe, expect, it } from 'vitest'
import { describeBodyForces } from './body-forces'
import { makeDiagram, type Body } from './model'
import { simulateSetup } from './simulation'

describe('free-body forces', () => {
  it('pulls toward the spring anchor when stretched, pushes away when compressed, and is zero at rest length', () => {
    const diagram = makeDiagram('spring', 'd', 'Spring')
    const cart = diagram.parts.find((part): part is Body => part.kind === 'body')!
    const at = (x: number) => describeBodyForces(diagram, cart, { time: 0, positions: { [cart.id]: { x, y: 210 } } })
      .forces.find(force => force.kind === 'spring')
    expect(at(280)).toMatchObject({ angle: 180, magnitude: 12 })
    expect(at(200)).toMatchObject({ angle: 360, magnitude: 12 })
    expect(at(240)).toMatchObject({ angle: null, magnitude: 0 })
  })

  it('includes a spring’s perpendicular component in the normal reaction', () => {
    const diagram = makeDiagram('spring', 'd', 'Spring')
    const cart = diagram.parts.find((part): part is Body => part.kind === 'body')!
    const anchor = diagram.parts.find(part => part.kind === 'anchor')!
    anchor.point = { x: 280, y: 314 }
    const result = describeBodyForces(diagram, cart)
    expect(result.contact).toBe('maintained')
    expect(result.forces.find(force => force.kind === 'normal')?.magnitude).toBeCloseTo(31.6)
    anchor.point = { x: 280, y: 34 }
    const lifted = describeBodyForces(diagram, cart)
    expect(lifted.contact).toBe('separates')
    expect(lifted.forces.some(force => force.kind === 'normal')).toBe(false)
  })

  it('shows both supporting tensions on a movable pulley and one on the counterweight', () => {
    const diagram = makeDiagram('movingPulley', 'd', 'Movable pulley')
    const result = simulateSetup(diagram, 0)
    if (result.status !== 'ready') throw new Error(result.issues.join(', '))
    const bodies = diagram.parts.filter(part => part.kind === 'body')
    const forces = bodies.map(body => describeBodyForces(diagram, body, undefined, result)
      .forces.filter(force => force.kind === 'tension'))
    expect(forces.map(list => list.length)).toEqual([2, 1])
    for (const force of forces.flat()) {
      expect(Math.sin((force.angle ?? 0) * Math.PI / 180)).toBeCloseTo(1)
      expect(force.magnitude).toBeCloseTo(14.7)
    }
  })

  it('keeps the ramp reaction with a rope parallel to the incline', () => {
    const diagram = makeDiagram('inclinePulley', 'd', 'Ramp with counterweight')
    const block = diagram.parts.find((part): part is Body => part.kind === 'body' && part.id === diagram.bodyId)!
    const result = simulateSetup(diagram, 0)
    if (result.status !== 'ready') throw new Error(result.issues.join(', '))
    const { forces } = describeBodyForces(diagram, block, undefined, result)
    expect(forces.find(force => force.kind === 'tension')?.magnitude).toBeGreaterThan(0)
    expect(forces.find(force => force.kind === 'normal')?.magnitude).toBeCloseTo(19.6 * Math.cos(Math.PI / 6))
  })

  it('omits the track reaction once the body moves beyond the surface', () => {
    const diagram = makeDiagram('incline', 'd', 'Ramp')
    const block = diagram.parts.find((part): part is Body => part.kind === 'body')!
    const result = simulateSetup(diagram)
    if (result.status !== 'ready') throw new Error(result.issues.join(', '))
    const start = describeBodyForces(diagram, block, result.frames[0])
    const end = describeBodyForces(diagram, block, result.frames.at(-1))
    expect(start.forces.map(force => force.kind)).toEqual(['gravity', 'normal'])
    expect(end.forces.map(force => force.kind)).toEqual(['gravity'])
  })
})
