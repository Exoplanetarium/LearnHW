import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { eventLabel, type Diagram, type Point } from './model'
import { Scene } from './scene'
import { sampleSimulation, simulateSetup, type SimulationFrame, type SimulationResult } from './simulation'

function previewExtent(frames: SimulationFrame[]): Point[] {
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const frame of frames) {
    for (const { x, y } of Object.values(frame.positions)) {
      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x)
      bottom = Math.max(bottom, y)
    }
  }
  return [{ x: left - 58, y: top - 58 }, { x: right + 58, y: bottom + 58 }]
}

function Playback({ diagram, simulation }: { diagram: Diagram; simulation: Extract<SimulationResult, { status: 'ready' }> }) {
  const inputId = useId()
  const { frames, events, stop } = simulation
  const end = frames[frames.length - 1].time
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const clock = useRef(0)
  const extent = useMemo(() => previewExtent(frames), [frames])
  const sample = sampleSimulation(frames, time)
  const markers = diagram.parts.filter(part => part.kind === 'event')

  function seek(to: number) {
    clock.current = to
    setTime(to)
  }

  useEffect(() => {
    if (!playing) return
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
  }, [playing, end])

  return (
    <>
      <Scene name={`${diagram.name} motion`} parts={diagram.parts} selectedId="" body={undefined} moment={undefined} placeAtMoment={false}
        preview={{ positions: sample.positions, extent }} />
      {end > 0 && (
        <div className="mechanics-playback">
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
      {simulation.tensions && <ul>{Object.entries(simulation.tensions).map(([id, value]) => <li key={id}>{diagram.parts.find(part => part.id === id)?.name} tension · {value.toFixed(2)} N</li>)}</ul>}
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
    </>
  )
}

export function MotionPreview({ diagram }: { diagram: Diagram }) {
  const titleId = useId()
  const [attempt, setAttempt] = useState<{ diagram: Diagram; result: SimulationResult } | null>(null)
  const valid = attempt?.diagram.parts === diagram.parts && attempt.diagram.gravity === diagram.gravity

  return (
    <section className="mechanics-card mechanics-motion" aria-labelledby={titleId}>
      <div className="mechanics-view-header">
        <div><h2 className="h5" id={titleId}>Motion preview</h2><p className="mechanics-note">Models translation, springs, and taut ropes routed over fixed or moving pulleys. Pulley rope length comes from the drawn placement. Rotation and body-to-body collisions are outside this preview.</p></div>
        <button type="button" className="btn btn--outline btn--sm" onClick={() => setAttempt(valid ? null : { diagram, result: simulateSetup(diagram) })}>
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
      {valid && attempt.result.status === 'ready' && <Playback diagram={diagram} simulation={attempt.result} />}
    </section>
  )
}
