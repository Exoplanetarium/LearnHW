import { useRef, useState } from 'react'
import { FreeBodyDiagram, SceneDiagram } from './diagrams'
import {
  describeForces, eventLabel, makePart, makeSetup, partLabels, partName, readNumber, removePart, surfaceAngle, surfaceBounds,
  type AppliedForce, type Body, type Bounds, type EventMarker, type Part, type Starter, type Surface,
} from './model'
import './mechanics.css'

function NumberField({ label, value, onChange, min, max, positive }: Bounds & {
  label: string
  value: string
  onChange: (value: string) => void
  positive?: boolean
}) {
  const invalid = value !== '' && (readNumber(value, { min, max }) === null || (positive && Number(value) <= 0))
  return (
    <label className="mechanics-field">
      {label}
      <input className="input" type="number" step="any" min={min} max={max} value={value} placeholder="Unknown"
        aria-invalid={invalid || undefined} onChange={event => onChange(event.target.value)} />
      {invalid && <small className="mechanics-field-error">{positive ? 'Enter a number above zero.' : 'Enter a value in the allowed range.'}</small>}
    </label>
  )
}

function ConnectionField({ label, empty, choices, value, onChange }: {
  label: string
  empty: string
  choices: (Body | Surface)[]
  value: string
  onChange: (value: string) => void
}) {
  return (
    <label className="mechanics-field">
      {label}
      <select className="select" value={value} onChange={event => onChange(event.target.value)}>
        <option value="">{empty}</option>
        {choices.map(part => <option key={part.id} value={part.id}>{partName(part)}</option>)}
      </select>
    </label>
  )
}

function PartEditor({ part, bodies, surfaces, onChange, onRemove }: {
  part: Part
  bodies: Body[]
  surfaces: Surface[]
  onChange: (part: Part) => void
  onRemove: () => void
}) {
  return (
    <section className="mechanics-properties" aria-label="Part properties">
      <h3 className="h6">{partLabels[part.kind]} properties</h3>
      <label className="mechanics-field">
        Name
        <input className="input" type="text" maxLength={24} value={part.name} placeholder={partName(part)}
          onChange={event => onChange({ ...part, name: event.target.value })} />
      </label>
      {part.kind === 'body' && (
        <>
          <ConnectionField label="On surface" empty="No surface" choices={surfaces} value={part.surfaceId} onChange={surfaceId => onChange({ ...part, surfaceId })} />
          <NumberField label="Mass (kg)" min={0} positive value={part.mass} onChange={mass => onChange({ ...part, mass })} />
          <NumberField label="Initial velocity along x (m/s)" value={part.velocity} onChange={velocity => onChange({ ...part, velocity })} />
        </>
      )}
      {part.kind === 'surface' && (
        <>
          <NumberField label="Surface angle (°)" {...surfaceBounds} value={part.angle} onChange={angle => onChange({ ...part, angle })} />
          <p className="mechanics-note">−89° to 89°. A positive angle slopes down to the right.</p>
          <p className="mechanics-note"><strong>Friction</strong> · Frictionless</p>
        </>
      )}
      {part.kind === 'force' && (
        <>
          <ConnectionField label="Applies to" empty="No body" choices={bodies} value={part.bodyId} onChange={bodyId => onChange({ ...part, bodyId })} />
          <NumberField label="Force magnitude (N)" min={0} value={part.magnitude} onChange={magnitude => onChange({ ...part, magnitude })} />
          <NumberField label="Force direction (°)" value={part.angle} onChange={angle => onChange({ ...part, angle })} />
          <p className="mechanics-note">0° points horizontally right. 90° points straight up.</p>
        </>
      )}
      {part.kind === 'event' && (
        <>
          <ConnectionField label="Tracks body" empty="No body" choices={bodies} value={part.bodyId} onChange={bodyId => onChange({ ...part, bodyId })} />
          <NumberField label="Displacement along x (m)" value={part.distance} onChange={distance => onChange({ ...part, distance })} />
        </>
      )}
      <button type="button" className="btn btn--ghost btn--sm" onClick={onRemove}>Remove {partLabels[part.kind].toLowerCase()}</button>
    </section>
  )
}

const starters: { id: Starter; label: string }[] = [
  { id: 'ramp', label: 'Block on a ramp' }, { id: 'pull', label: 'Horizontal pull' }, { id: 'empty', label: 'Empty setup' },
]

function partConnection(part: Part, bodies: Body[], surfaces: Surface[]) {
  if (part.kind === 'surface') return 'Frictionless surface'
  if (part.kind === 'body') {
    const surface = surfaces.find(surface => surface.id === part.surfaceId)
    return surface ? `On ${partName(surface)}` : 'No surface'
  }
  const body = bodies.find(body => body.id === part.bodyId)
  if (!body) return 'No body connected'
  return part.kind === 'force' ? `Acts on ${partName(body)}` : `Tracks ${partName(body)}`
}

export default function Mechanics() {
  const [setup, setSetup] = useState(() => makeSetup('ramp'))
  const [selectedId, setSelectedId] = useState('2')
  const [momentId, setMomentId] = useState('')
  const nextPartId = useRef(5)
  const { parts, gravity } = setup
  const bodies = parts.filter(part => part.kind === 'body')
  const surfaces = parts.filter(part => part.kind === 'surface')
  const selected = parts.find(part => part.id === selectedId)
  let body: Body | undefined = bodies[0]
  if (selected?.kind === 'body') body = selected
  if (selected?.kind === 'surface') body = bodies.find(body => body.surfaceId === selected.id)
  if (selected?.kind === 'force' || selected?.kind === 'event') body = bodies.find(body => body.id === selected.bodyId)
  const surface = selected?.kind === 'surface' ? selected : surfaces.find(surface => surface.id === body?.surfaceId)
  const events = parts.filter((part): part is EventMarker => part.kind === 'event' && part.bodyId === body?.id)
  const applied = parts.filter((part): part is AppliedForce => part.kind === 'force' && part.bodyId === body?.id)
  const moment = events.find(event => event.id === momentId)
  const analysis = body ? describeForces(gravity, body, surface, applied) : undefined

  function selectPart(part: Part) {
    setSelectedId(part.id)
    if (part.kind === 'event') setMomentId(part.id)
  }

  function addPart(kind: Part['kind']) {
    const id = String(nextPartId.current++)
    let number = 1
    while (parts.some(part => partName(part) === `${partLabels[kind]} ${number}`)) number++
    const part = makePart(kind, id, kind === 'event' ? '' : `${partLabels[kind]} ${number}`, body?.id ?? '')
    setSetup(previous => ({ ...previous, parts: [...previous.parts, part] }))
    selectPart(part)
  }

  function loadStarter(starter: Starter) {
    setSetup(makeSetup(starter))
    setSelectedId(starter === 'empty' ? '' : '2')
    setMomentId('')
    nextPartId.current = 5
  }

  return (
    <main className="page">
      <div className="container container--wide mechanics">
        <header className="mechanics-header">
          <p className="eyebrow">AP Physics C · Mechanics</p>
          <h1 className="h1">Mechanics Helper</h1>
        </header>
        <div className="mechanics-starters" role="group" aria-label="Load a setup">
          <strong>Load a setup</strong>
          {starters.map(starter => <button key={starter.id} type="button" className="btn btn--outline btn--sm" onClick={() => loadStarter(starter.id)}>{starter.label}</button>)}
        </div>

        <div className="mechanics-workspace">
          <section className="mechanics-editor" aria-labelledby="mechanics-parts">
            <h2 className="h5" id="mechanics-parts">Parts</h2>
            <div className="mechanics-palette" role="group" aria-label="Add a part">
              {(Object.keys(partLabels) as Part['kind'][]).map(kind => (
                <button type="button" className="btn btn--outline btn--sm" key={kind} onClick={() => addPart(kind)} aria-label={`Add ${partLabels[kind].toLowerCase()}`}>
                  <span aria-hidden="true">+</span> {partLabels[kind]}
                </button>
              ))}
            </div>
            {parts.length > 0 && (
              <ul className="mechanics-parts">
                {parts.map(part => (
                  <li key={part.id}>
                    <button type="button" aria-pressed={part.id === selectedId} onClick={() => selectPart(part)}>
                      <span><strong>{partName(part)}</strong><small>{partConnection(part, bodies, surfaces)}</small></span>
                      <span aria-hidden="true">›</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {selected && <PartEditor key={selected.id} part={selected} bodies={bodies} surfaces={surfaces}
              onChange={part => setSetup(previous => ({ ...previous, parts: previous.parts.map(current => current.id === part.id ? part : current) }))}
              onRemove={() => {
                setSetup(previous => ({ ...previous, parts: removePart(previous.parts, selected.id) }))
                setSelectedId('')
              }} />}
            <div className="mechanics-assumptions">
              <NumberField label="Gravity, downward (m/s²)" min={0} value={gravity} onChange={gravity => setSetup(previous => ({ ...previous, gravity }))} />
            </div>
          </section>

          <div className="mechanics-inspection">
            <div className="mechanics-view-header">
              <div>
                <h2 className="h5">Inspect the setup</h2>
                {body && <p className="mechanics-note">{partName(body)}{surface && ` on ${partName(surface)}`}</p>}
              </div>
              {body && <label className="mechanics-moment mechanics-field">
                Moment
                <select className="select" value={moment?.id ?? ''} onChange={event => setMomentId(event.target.value)}>
                  <option value="">Release</option>
                  {events.map(event => <option key={event.id} value={event.id}>{eventLabel(event)}</option>)}
                </select>
              </label>}
            </div>
            {body && (
              <dl className="mechanics-givens">
                <div><dt>Mass</dt><dd>{readNumber(body.mass, { min: 0 }) ? `${body.mass} kg` : 'Unknown'}</dd></div>
                <div><dt>Initial velocity</dt><dd>{readNumber(body.velocity) === null ? 'Unknown' : `${body.velocity} m/s`}</dd></div>
                {moment && <div><dt>Displacement</dt><dd>{readNumber(moment.distance) === null ? 'Unknown' : `${moment.distance} m`}</dd></div>}
              </dl>
            )}
            <div className="mechanics-diagrams">
              <section className="mechanics-card" aria-labelledby="mechanics-scene">
                <h3 className="h6" id="mechanics-scene">Side view</h3>
                <SceneDiagram body={body} surface={surface} events={events} moment={moment} separates={analysis?.contact === 'separates'} />
                {(body || surface) && <p className="mechanics-note">
                  {surface && surfaceAngle(surface) === null ? 'Enter a surface angle to place the axes and position markers.' : 'Schematic · outlined dot marks release. Gold dots mark events.'}
                </p>}
                {moment && readNumber(moment.distance) === null && <p className="mechanics-note">Enter a displacement to place this event.</p>}
                {analysis?.contact === 'separates' && <p className="mechanics-note" role="status">The applied forces lift the body off the surface. Its position is schematic.</p>}
              </section>
              <section className="mechanics-card" aria-labelledby="mechanics-forces">
                <h3 className="h6" id="mechanics-forces">Free-body diagram</h3>
                <FreeBodyDiagram body={body} forces={analysis?.forces ?? []} />
                {body && analysis?.forces.some(force => force.angle !== null) && <p className="mechanics-note">Arrows show directions. Lengths are schematic.</p>}
              </section>
            </div>
          </div>
        </div>
      </div>
    </main>
  )
}
