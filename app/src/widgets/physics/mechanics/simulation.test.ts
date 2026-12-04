import { describe, expect, it } from 'vitest'
import { bodyHeight, makeDiagram, makePart, unitsPerMeter, type Body, type Connector, type Setup } from './model'
import { sampleSimulation, simulateSetup } from './simulation'

function run(setup: Setup, duration?: number) {
  const simulation = simulateSetup(setup, duration)
  if (simulation.status !== 'ready') throw new Error(simulation.issues.join(' '))
  return simulation
}

describe('mechanics motion preview', () => {
  it('reaches the incline marker at the constant-acceleration time and continues past the track end', () => {
    const result = run(makeDiagram('incline', 'ramp', 'Incline'))
    const marker = result.events['ramp-event']
    expect(marker).toBeCloseTo(Math.sqrt(2 * 4 / 4.9), 3)
    expect(result.stop).toMatch(/all objects have left/i)
    expect(result.frames.at(-1)?.positions['ramp-body'].x).toBeGreaterThan(120 + 8 * unitsPerMeter * Math.cos(Math.PI / 6))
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
    expect(result.stop).toMatch(/release state twice/)
    expect(result.frames.at(-1)?.time).toBeCloseTo(4 * Math.PI / Math.sqrt(12 / 2), 1)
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

  it('continues in free motion when an upward force lifts a supported body', () => {
    const diagram = makeDiagram('pull', 'pull', 'Pull')
    const parts = diagram.parts.map(part => part.kind === 'force' ? { ...part, angle: '90', magnitude: '50' } : part)
    const result = run({ ...diagram, parts })
    expect(result.frames.at(-1)?.positions['pull-body'].y).toBeLessThan(0)
    expect(result.stop).toMatch(/all objects have left/i)
  })

  it('saves the instant a falling ball touches the floor', () => {
    const ball = makePart('ball', 'ball', 'Ball', { x: 160, y: 100 })
    const floor = makePart('surface', 'floor', 'Floor', { x: 0, y: 300 })
    const result = run({ gravity: '9.8', parts: [ball, floor] })
    const final = result.frames.at(-1)!
    expect(result.stop).toBe('Ball collides with Floor.')
    expect(final.time).toBeCloseTo(Math.sqrt(10 / 9.8), 4)
    expect(final.positions.ball.y).toBeCloseTo(300, 7)
  })

  it('saves first contact between two moving-body outlines even within one integration step', () => {
    const ball = { ...makePart('ball', 'ball', 'Ball', { x: 100, y: 150 }), velocity: '1000' }
    const target = makePart('ball', 'target', 'Target', { x: 220, y: 150 })
    const result = run({ gravity: '0', parts: [ball, target] })
    const final = result.frames.at(-1)!
    expect(result.stop).toBe('Ball collides with Target.')
    expect(final.time).toBeCloseTo(.002, 7)
    expect(final.positions.ball.x).toBeCloseTo(180, 7)
  })

  it('keeps playing when only one body has left the viewport', () => {
    const early = makePart('ball', 'early', 'Early', { x: 100, y: 330 })
    const late = makePart('ball', 'late', 'Late', { x: 300, y: 40 })
    const result = run({ gravity: '9.8', parts: [early, late] })
    const final = result.frames.at(-1)!
    expect(result.stop).toMatch(/all objects have left/i)
    expect(final.positions.late.y).toBeGreaterThan(390)
    expect(final.positions.early.y - final.positions.late.y).toBeCloseTo(290)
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

  it('lets offset hanging masses swing while preserving the length of a fixed pulley route', () => {
    const left = { ...block('left', 190, 3), point: { x: 190, y: 280 } }
    const right = { ...block('right', 525, 2), point: { x: 525, y: 270 } }
    const parts = [left, right, makePart('pulley', 'p', 'Fixed pulley', { x: 350, y: 85 }), rope('r', 'left', 'right', 'p'),
      makePart('rope', 'unused-rope', 'Unused rope', { x: 0, y: 0 }), makePart('spring', 'unused-spring', 'Unused spring', { x: 0, y: 0 })]
    const result = run({ gravity: '9.8', parts }, .5)
    const wrap = result.ropeWraps!.r[0]
    const length = (positions: typeof result.frames[number]['positions']) =>
      Math.hypot(positions.left.x - wrap.entry.x, positions.left.y - bodyHeight(left) - wrap.entry.y)
      + Math.hypot(positions.right.x - wrap.exit.x, positions.right.y - bodyHeight(right) - wrap.exit.y)
    const first = result.frames[0], last = result.frames.at(-1)!
    expect(last.time).toBeCloseTo(.5)
    expect(last.positions.left.x).toBeGreaterThan(first.positions.left.x)
    expect(last.positions.right.x).toBeLessThan(first.positions.right.x)
    expect(last.ropeForces?.tensions.r).not.toBeCloseTo(first.ropeForces!.tensions.r)
    expect(last.ropeForces?.ropeDirections.r[0]).not.toBeCloseTo(first.ropeForces!.ropeDirections.r[0])
    for (const frame of result.frames) expect(length(frame.positions)).toBeCloseTo(length(first.positions), 5)
  })

  it('moves a body along its surface when the rope approaches the fixed pulley at an angle', () => {
    const track = makePart('surface', 's', 'Table', { x: 100, y: 210 })
    const cart = { ...block('cart', 280, 2), surfaceId: track.id, along: '4.5' }
    const load = { ...block('load', 490, 3), point: { x: 490, y: 270 } }
    const pulley = makePart('pulley', 'p', 'Fixed pulley', { x: 425, y: 160 })
    const result = run({ gravity: '9.8', parts: [track, cart, load, pulley, rope('r', cart.id, load.id, pulley.id)] }, .4)
    const last = result.frames.at(-1)!
    expect(last.time).toBeCloseTo(.4)
    expect(last.positions.cart.x).toBeGreaterThan(280)
    expect(last.positions.cart.y).toBeCloseTo(210)
    expect(last.supported?.cart).toBe(true)
    expect(last.ropeForces?.tensions.r).toBeGreaterThan(0)
  })
})
