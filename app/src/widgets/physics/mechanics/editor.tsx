import {
  attachedPoint, canAttach, distanceBounds, findSurface, isConnector, layoutBounds, lengthBounds, partName, positionPart,
  readNumber, surfaceBounds, surfaceLength, type Bounds, type Diagram, type Part,
} from './model'

export function NumberField({ label, value, onChange, min, max, positive }: Bounds & {
  label: string
  value: string | number
  onChange: (value: string) => void
  positive?: boolean
}) {
  const invalid = value !== '' && (readNumber(String(value), { min, max }) === null || (positive && Number(value) <= 0))
  return (
    <label className="mechanics-field">
      {label}
      <input className="input" type="number" step="any" min={min} max={max} value={value} placeholder="Unknown"
        aria-invalid={invalid || undefined} onChange={event => onChange(event.target.value)} />
      {invalid && <small className="mechanics-field-error">{positive ? 'Enter a number above zero.' : 'Enter a value in the allowed range.'}</small>}
    </label>
  )
}

function PositionField({ axis, part, onChange }: { axis: 'x' | 'y'; part: Part; onChange: (part: Part) => void }) {
  return <label className="mechanics-field">
    Canvas {axis.toUpperCase()}
    <input key={`${part.id}-${axis}-${part.point[axis]}`} className="input" type="number" step="any" {...layoutBounds} defaultValue={Math.round(part.point[axis])}
      onBlur={event => {
        const next = readNumber(event.currentTarget.value, layoutBounds)
        if (next !== null && next !== Math.round(part.point[axis])) onChange(positionPart(part, { ...part.point, [axis]: next }, []))
        else event.currentTarget.value = String(Math.round(part.point[axis]))
      }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} />
  </label>
}

function ConnectionField({ label, empty, choices, value, onChange }: {
  label: string
  empty: string
  choices: Part[]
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

export function PartEditor({ part, diagram, destinations, onChange, onRemove, onTransfer }: {
  part: Part
  diagram: Diagram
  destinations: Diagram[]
  onChange: (part: Part) => void
  onRemove: () => void
  onTransfer: (diagramId: string) => void
}) {
  const { parts } = diagram
  const bodies = parts.filter(part => part.kind === 'body')
  const surfaces = parts.filter(part => part.kind === 'surface')
  const endpoints = parts.filter(canAttach)
  const surface = part.kind === 'body' ? findSurface(parts, part.surfaceId) : undefined
  const connected = Boolean(surface)
    || ((part.kind === 'force' || part.kind === 'event') && Boolean(part.bodyId))
    || (isConnector(part) && Boolean(part.fromId || part.toId))

  return (
    <section className="mechanics-properties" aria-label="Part properties">
      <h3 className="h6">Part properties</h3>
      <label className="mechanics-field">
        Name
        <input className="input" type="text" maxLength={28} value={part.name} placeholder={partName(part)}
          onChange={event => onChange({ ...part, name: event.target.value })} />
      </label>
      {!connected && <div className="mechanics-position">
        <PositionField axis="x" part={part} onChange={onChange} />
        <PositionField axis="y" part={part} onChange={onChange} />
      </div>}
      {part.kind === 'body' && (
        <>
          <ConnectionField label="On surface" empty="No surface" choices={surfaces} value={part.surfaceId} onChange={surfaceId => {
            const point = attachedPoint(part, surface)
            onChange(positionPart({ ...part, surfaceId }, point, parts))
          }} />
          {surface && <NumberField label="Position from surface start (m)" min={0} max={surfaceLength(surface)} value={part.along} onChange={along => onChange({ ...part, along })} />}
          <NumberField label="Mass (kg)" min={0} positive value={part.mass} onChange={mass => onChange({ ...part, mass })} />
          <NumberField label="Initial velocity along x (m/s)" value={part.velocity} onChange={velocity => onChange({ ...part, velocity })} />
        </>
      )}
      {part.kind === 'surface' && (
        <>
          <NumberField label="Surface angle (°)" {...surfaceBounds} value={part.angle} onChange={angle => onChange({ ...part, angle })} />
          <NumberField label="Surface length (m)" {...lengthBounds} value={part.length} onChange={length => onChange({ ...part, length })} />
          <p className="mechanics-note">Frictionless. A positive angle slopes down to the right.</p>
        </>
      )}
      {part.kind === 'force' && (
        <>
          <ConnectionField label="Applies to" empty="No body" choices={bodies} value={part.bodyId} onChange={bodyId => onChange({ ...part, bodyId })} />
          <NumberField label="Force magnitude (N)" min={0} value={part.magnitude} onChange={magnitude => onChange({ ...part, magnitude })} />
          <NumberField label="Force direction (°)" value={part.angle} onChange={angle => onChange({ ...part, angle })} />
          <p className="mechanics-note">0° points right. 90° points up.</p>
        </>
      )}
      {part.kind === 'event' && (
        <>
          <ConnectionField label="Tracks body" empty="No body" choices={bodies} value={part.bodyId} onChange={bodyId => onChange({ ...part, bodyId })} />
          <NumberField label="Displacement along x (m)" {...distanceBounds} value={part.distance} onChange={distance => onChange({ ...part, distance })} />
        </>
      )}
      {part.kind === 'pivot' && <ConnectionField label="Supports body" empty="No body" choices={bodies} value={part.bodyId} onChange={bodyId => onChange({ ...part, bodyId })} />}
      {part.kind === 'pulley' && <ConnectionField label="Moves with body" empty="Fixed pulley" choices={bodies} value={part.mountId ?? ''} onChange={mountId => onChange({ ...part, mountId })} />}
      {isConnector(part) && (
        <>
          <ConnectionField label="First endpoint" empty="Free end" choices={endpoints.filter(item => item.id !== part.toId)} value={part.fromId} onChange={fromId => onChange({ ...part, fromId })} />
          <ConnectionField label="Second endpoint" empty="Free end" choices={endpoints.filter(item => item.id !== part.fromId)} value={part.toId} onChange={toId => onChange({ ...part, toId })} />
          {part.kind === 'rope' && <ConnectionField label="Route over pulley" empty="Direct" choices={parts.filter(item => item.kind === 'pulley')} value={part.pulleyId} onChange={pulleyId => onChange({ ...part, pulleyId, via: pulleyId ? part.via : [] })} />}
          {part.kind === 'rope' && part.pulleyId && <>
            {(part.via ?? []).map((id, index) => <ConnectionField key={index} label={`Next pulley ${index + 1}`} empty="Remove from route" choices={parts.filter(item => item.kind === 'pulley')} value={id} onChange={value => onChange({ ...part, via: part.via?.flatMap((entry, i) => i !== index ? [entry] : value ? [value] : []) })} />)}
            <ConnectionField label="Extend route" empty="Choose another pulley" choices={parts.filter(item => item.kind === 'pulley')} value="" onChange={id => onChange({ ...part, via: [...(part.via ?? []), id] })} />
          </>}
          {part.kind === 'spring' && <NumberField label="Spring constant (N/m)" min={0} positive value={part.stiffness} onChange={stiffness => onChange({ ...part, stiffness })} />}
          <NumberField label={part.kind === 'spring' ? 'Rest length (m)' : 'Rope length (m)'} min={0} positive value={part.length} onChange={length => onChange({ ...part, length })} />
        </>
      )}
      {destinations.length > 0 && (
        <label className="mechanics-field">
          Move to diagram
          <select className="select" value="" onChange={event => { if (event.target.value) onTransfer(event.target.value) }}>
            <option value="">Choose diagram</option>
            {destinations.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <small className="mechanics-note">Moving this part clears its diagram connections.</small>
        </label>
      )}
      <button type="button" className="btn btn--ghost btn--sm" onClick={onRemove}>Remove part</button>
    </section>
  )
}
