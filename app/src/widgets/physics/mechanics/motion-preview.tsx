import { useEffect, useId, useRef, useState } from 'react'
import { describeBodyForces } from './body-forces'
import { FreeBodyDiagram } from './diagrams'
import { bodyHeight, eventLabel, findSurface, offset, partName, surfaceAngle, type Body, type Diagram } from './model'
import { releaseViewBox, Scene } from './scene'
import { sampleSimulation, simulateSetup, type SimulationFrame, type SimulationResult } from './simulation'

function MotionPaths({ diagram, frames, viewBox }: { diagram: Diagram; frames: SimulationFrame[]; viewBox: string }) {
  const [left, , width] = viewBox.split(' ').map(Number)
  return (
    <div className="mechanics-canvas">
      <svg className="mechanics-diagram mechanics-scene mechanics-paths" viewBox={viewBox}
        role="img" aria-label={`Object paths for ${diagram.name}`}>
        {diagram.parts.filter(part => part.kind === 'body').map((body, index) => {
          const surface = findSurface(diagram.parts, body.surfaceId)
          const angle = surface ? surfaceAngle(surface) ?? 0 : 0
          const points = frames.map(frame => offset(frame.positions[body.id], 90 - angle, bodyHeight(body)))
          const start = points[0]
          const labelOnLeft = start.x > left + width / 2
          const color = `hsl(${(index * 137 + 215) % 360} 70% 36%)`
          return <g key={body.id} stroke={color} fill={color}>
            <title>{partName(body)}</title>
            <polyline points={points.map(({ x, y }) => `${x},${y}`).join(' ')} fill="none"
              strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            <circle cx={start.x} cy={start.y} r={3} stroke="none" />
            <text className="mechanics-path-label" x={start.x + (labelOnLeft ? -7 : 7)} y={start.y - 7}
              textAnchor={labelOnLeft ? 'end' : 'start'}>{partName(body)}</text>
          </g>
        })}
      </svg>
    </div>
  )
}

function Playback({ diagram, simulation, pathsOnly, viewBox, body }: {
  diagram: Diagram
  simulation: Extract<SimulationResult, { status: 'ready' }>
  pathsOnly: boolean
  viewBox: string
  body?: Body
}) {
  const inputId = useId()
  const { frames, events, stop } = simulation
  const end = frames[frames.length - 1].time
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const clock = useRef(0)

  function seek(to: number) {
    clock.current = to
    setTime(to)
  }

  useEffect(() => {
    if (!playing || pathsOnly) return
    let request: number
    let previous: number | undefined
    function tick(timestamp: number) {
      const elapsed = previous === undefined ? 0 : Math.min(.05, (timestamp - previous) / 1000)
      previous = timestamp
      const next = Math.min(end, clock.current + elapsed)
      clock.current = next
      setTime(next)
      if (next < end) request = requestAnimationFrame(tick)
      else setPlaying(false)
    }
    request = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(request)
  }, [playing, end, pathsOnly])

  if (pathsOnly) return <>
    <MotionPaths diagram={diagram} frames={frames} viewBox={viewBox} />
    {stop && <p className="mechanics-note" role="status">{stop}</p>}
  </>

  const sample = sampleSimulation(frames, time)
  const tensions = sample.ropeForces?.tensions ?? simulation.tensions
  const markers = diagram.parts.filter(part => part.kind === 'event')

  return (
    <>
      <Scene name={`${diagram.name} motion`} parts={diagram.parts} selectedId={body?.id ?? ''} body={undefined} moment={undefined} placeAtMoment={false}
        preview={{ positions: sample.positions, viewBox, ropeWraps: simulation.ropeWraps }} />
      {end > 0 && (
        <div className="mechanics-playback">
          <button className="btn btn--outline btn--sm" type="button" onClick={() => {
            setPlaying(false)
            seek(0)
          }}>First release</button>
          <button className="btn btn--outline btn--sm" type="button" onClick={() => {
            if (!playing && time >= end) seek(0)
            setPlaying(!playing)
          }}>{playing ? 'Pause' : time >= end ? 'Replay' : 'Play'}</button>
          <label className="mechanics-time" htmlFor={inputId}>Preview time</label>
          <input id={inputId} type="range" min={0} max={end} step="any" value={time} aria-valuetext={`${time.toFixed(2)} seconds`}
            onChange={event => { setPlaying(false); seek(Number(event.target.value)) }} />
          <output htmlFor={inputId} aria-live="off">{time.toFixed(2)} / {end.toFixed(2)} s</output>
        </div>
      )}
      {tensions && <ul>{Object.entries(tensions).map(([id, value]) => <li key={id}>{diagram.parts.find(part => part.id === id)?.name} tension · {value.toFixed(2)} N</li>)}</ul>}
      {simulation.accelerations && <ul>{Object.entries(simulation.accelerations).map(([id, value]) => <li key={id}>{diagram.parts.find(part => part.id === id)?.name} acceleration · {value.toFixed(2)} m/s² (positive along surface or downward)</li>)}</ul>}
      {markers.length > 0 && (
        <ul className="mechanics-preview-events" aria-label="Preview events">
          {markers.map(marker => {
            const at = events[marker.id]
            return <li key={marker.id}>
              {at === null ? <span>{eventLabel(marker)} · No crossing in this preview</span> : (
                <button className="btn btn--outline btn--sm" type="button" onClick={() => { setPlaying(false); seek(at) }}>{eventLabel(marker)} · {at.toFixed(2)} s</button>
              )}
            </li>
          })}
        </ul>
      )}
      {stop && <p className="mechanics-note" role="status">{stop}</p>}
      {body && <>
        <h3 className="h6">Forces on {partName(body)} at {time.toFixed(2)} s</h3>
        <FreeBodyDiagram body={body} forces={describeBodyForces(diagram, body, sample, simulation).forces} />
      </>}
    </>
  )
}

export function MotionPreview({ diagram, body }: { diagram: Diagram; body?: Body }) {
  const titleId = useId()
  const [pathsOnly, setPathsOnly] = useState(false)
  const [attempt, setAttempt] = useState<{ diagram: Diagram; result: SimulationResult; viewBox: string } | null>(null)
  const valid = attempt?.diagram.parts === diagram.parts && attempt.diagram.gravity === diagram.gravity

  return (
    <section className="mechanics-card mechanics-motion" aria-labelledby={titleId}>
      <div className="mechanics-view-header">
        <div><h2 className="h5" id={titleId}>Motion preview</h2><p className="mechanics-note">Playback stops at contact, when all objects leave view, or when motion repeats.</p></div>
        <button type="button" className="btn btn--outline btn--sm" onClick={() => {
          if (valid) {
            setAttempt(null)
            return
          }
          const viewBox = releaseViewBox(diagram.parts)
          const [x, y, width, height] = viewBox.split(' ').map(Number)
          setAttempt({ diagram, viewBox, result: simulateSetup(diagram, undefined, { x, y, width, height }) })
        }}>
          {valid ? 'Close preview' : attempt ? 'Run updated preview' : 'Preview motion'}
        </button>
      </div>
      {attempt && !valid && <p className="mechanics-note">The diagram changed. Run the preview again to use the new setup.</p>}
      {valid && attempt.result.status === 'unavailable' && (
        <div className="mechanics-note" role="status">
          <strong>Preview unavailable</strong>
          <ul>{attempt.result.issues.map(issue => <li key={issue}>{issue}</li>)}</ul>
        </div>
      )}
      {valid && attempt.result.status === 'ready' && <>
        <label className="mechanics-paths-toggle">
          <input type="checkbox" checked={pathsOnly} onChange={event => setPathsOnly(event.target.checked)} />
          Paths only
        </label>
        <Playback diagram={diagram} simulation={attempt.result} pathsOnly={pathsOnly} viewBox={attempt.viewBox} body={body} />
      </>}
    </section>
  )
}
