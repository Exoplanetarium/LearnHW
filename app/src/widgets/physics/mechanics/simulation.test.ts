import { describe, expect, it } from 'vitest'
import { makeDiagram, makePart, unitsPerMeter, type Body, type Connector, type Setup } from './model'
import { sampleSimulation, simulateSetup } from './simulation'

function run(setup: Setup, duration?: number) {
  const simulation = simulateSetup(setup, duration)
  if (simulation.status !== 'ready') throw new Error(simulation.issues.join(' '))
  return simulation
}

describe('mechanics motion preview', () => {
  it('reaches the incline marker at the constant-acceleration time before stopping at the track end', () => {
    const result = run(makeDiagram('incline', 'ramp', 'Incline'))
    const marker = result.events['ramp-event']
    expect(marker).toBeCloseTo(Math.sqrt(2 * 4 / 4.9), 3)
    expect(result.stop).toMatch(/reaches the end/)
    const point = sampleSimulation(result.frames, marker!).positions['ramp-body']
    expect(point.x).toBeCloseTo(120 + 5 * unitsPerMeter * Math.cos(Math.PI / 6), 1)
    expect(point.y).toBeCloseTo(110 + 5 * unitsPerMeter * Math.sin(Math.PI / 6), 1)
  })

  it('reaches spring equilibrium after one quarter of the oscillator period', () => {
    const result = run(makeDiagram('spring', 'spring', 'Spring'))
    const marker = result.events['spring-event']
    expect(marker).toBeCloseTo(Math.PI / (2 * Math.sqrt(12 / 2)), 3)
    const point = sampleSimulation(result.frames, marker!).positions['spring-body']
    expect(point.x).toBeCloseTo(240, 1)
    expect(point.y).toBeCloseTo(210, 5)
    expect(result.stop).toBeUndefined()
  })

  it('applies equal and opposite spring forces to two bodies', () => {
    const left = { ...makePart('block', 'left', 'Left', { x: 0, y: 0 }), kind: 'body', shape: 'block', surfaceId: '', along: '0', mass: '1', velocity: '0' } satisfies Body
    const right = { ...left, id: 'right', name: 'Right', point: { x: 120, y: 0 } }
    const spring: Connector = { kind: 'spring', id: 'link', name: 'Spring', point: { x: 0, y: 0 }, fromId: 'left', toId: 'right', pulleyId: '', stiffness: '12', length: '2' }
    const simulation = run({ parts: [left, right, spring], gravity: '0' }, .15)
    const { positions } = simulation.frames.at(-1)!
    expect(positions.left.x).toBeGreaterThan(0)
    expect(positions.right.x).toBeLessThan(120)
    expect(positions.left.x + positions.right.x).toBeCloseTo(120, 6)
  })

  it('stops at release when an upward force would lift a supported body', () => {
    const diagram = makeDiagram('pull', 'pull', 'Pull')
    const parts = diagram.parts.map(part => part.kind === 'force' ? { ...part, angle: '90', magnitude: '50' } : part)
    const result = run({ ...diagram, parts })
    expect(result.frames).toHaveLength(1)
    expect(result.stop).toMatch(/loses contact/)
  })

  it('identifies missing inputs and unsupported rope constraints', () => {
    const diagram = makeDiagram('pull', 'pull', 'Pull')
    const rope: Connector = { kind: 'rope', id: 'rope', name: 'Rope', point: { x: 0, y: 0 }, fromId: 'pull-body', toId: '', pulleyId: '', stiffness: '', length: '' }
    const parts = diagram.parts.map(part => part.kind === 'body' ? { ...part, mass: '' } : part)
    expect(simulateSetup({ ...diagram, parts: [...parts, rope] })).toEqual({ status: 'unavailable', issues: [expect.stringContaining('mass')] })
  })

  it('moves two hanging masses in opposite directions at the Atwood acceleration', () => {
    const result = run(makeDiagram('pulley', 'pulley', 'Pulley'), 0.5)
    const positions = sampleSimulation(result.frames, 0.5).positions
    expect(positions['pulley-left'].y).toBeCloseTo(230 + 0.5 * 4.9 * 0.5 ** 2 * unitsPerMeter, 3)
    expect(positions['pulley-right'].y).toBeCloseTo(230 - 0.5 * 4.9 * 0.5 ** 2 * unitsPerMeter, 3)
  })
})

describe('coupled ideal ropes', () => {
  function block(id: string, x: number, mass: number): Body {
    return { id, kind: 'body', shape: 'block', name: id, point: { x, y: 250 }, mass: String(mass), velocity: '0', surfaceId: '', along: '1' }
  }
  function rope(id: string, fromId: string, toId: string, pulleyId: string): Connector {
    return { id, kind: 'rope', name: id, point: { x: 0, y: 0 }, fromId, toId, pulleyId, length: '', stiffness: '' }
  }
  it('solves the incline and hanging mass together', () => {
    const diagram = makeDiagram('incline', 'd', 'Ramp')
    const hanging = block('weight', 120, 3)
    const pulley = makePart('pulley', 'p', 'P', { x: 110, y: 90 })
    const result = run({ ...diagram, parts: [...diagram.parts, hanging, pulley, rope('r', 'd-body', 'weight', 'p')] }, .1)
    expect(result.accelerations?.weight).toBeCloseTo((3 - 2 * .5) * 9.8 / 5)
    expect(result.accelerations?.['d-body']).toBeCloseTo(-3.92)
  })
  it('counts both supporting legs of a moving pulley', () => {
    const load = block('load', 100, 4), end = block('end', 140, 1)
    const result = run({ gravity: '9.8', parts: [load, end, makePart('anchor','anchor','Anchor',{x:85,y:40}),
      {kind:'pulley', name:'Moving', id:'moving', mountId:'load', point:{x:100,y:180}},
      makePart('pulley','fixed','Fixed',{x:124,y:40}), {...rope('r','anchor','end','moving'), via:['fixed']} ] }, .1)
    expect(result.accelerations?.load).toBeCloseTo(2.45)
    expect(result.accelerations?.end).toBeCloseTo(-4.9)
  })
  it('solves two tensions coupling three masses', () => {
    const result = run({gravity:'9.8', parts:[block('a',80,1),block('b',110,4),block('c',140,1),
      makePart('pulley','p','P',{x:95,y:40}),makePart('pulley','q','Q',{x:125,y:40}),
      rope('r','a','b','p'),rope('s','b','c','q')]}, .1)
    expect(result.accelerations?.b).toBeCloseTo(9.8/3)
    expect(result.tensions?.r).toBeCloseTo(9.8*4/3)
    expect(result.tensions?.s).toBeCloseTo(9.8*4/3)
  })
})
