import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { describeBodyForces } from './body-forces'
import { FreeBodyDiagram } from './diagrams'
import { NumberField, PartEditor } from './editor'
import {
  detachPart, distanceBounds, eventLabel, findSurface, hasCompoundForces, makeDiagram, makePart,
  nextPoint, palette, partName, positionOnSurface, positionPart, readNumber, removePart, surfaceAngle, surfaceLength,
  type Connector, type ConnectorEndpoint, type Diagram, type EventMarker, type PalettePart, type Part, type Point, type Starter,
} from './model'
import { MotionPreview } from './motion-preview'
import { Scene } from './scene'
import { simulateSetup } from './simulation'
import './mechanics.css'

type Workspace = { diagrams: Diagram[]; activeId: string; nextDiagram: number; nextPart: number }
type ClipboardEntry =
  | { diagram: Diagram; part?: never }
  | { diagram: Diagram; part: Part; cut: boolean }
const storageKey = 'learnhw-mechanics-workspace-v1'

function loadWorkspace(): Workspace {
  try {
    const saved = localStorage.getItem(storageKey)
    if (saved) {
      const workspace = JSON.parse(saved) as Workspace
      if (workspace.diagrams.some(diagram => diagram.id === workspace.activeId) && Number.isInteger(workspace.nextPart) && Number.isInteger(workspace.nextDiagram)) return workspace
    }
  } catch {
    // The editor still works when browser storage is unavailable.
  }
  return { diagrams: [makeDiagram('incline', 'diagram-1', 'Diagram 1')], activeId: 'diagram-1', nextDiagram: 2, nextPart: 1 }
}

const exampleNames = { incline: 'Block on a ramp', pull: 'Horizontal pull', spring: 'Cart and spring', pulley: 'Hanging pulley', inclinePulley: 'Ramp and counterweight', movingPulley: 'Movable pulley', coupled: 'Three masses and two ropes' }

function inspectPart(diagram: Diagram, part: Part): Diagram {
  const linkedBody = part.kind === 'body' ? part.id : 'bodyId' in part ? part.bodyId : ''
  const bodyId = linkedBody || diagram.bodyId
  const momentId = part.kind === 'event' && linkedBody ? part.id : diagram.momentId
  return { ...diagram, selectedId: part.id, bodyId, momentId }
}

function withoutPart(diagram: Diagram, id: string): Diagram {
  return {
    ...diagram, parts: removePart(diagram.parts, id),
    selectedId: diagram.selectedId === id ? '' : diagram.selectedId,
    bodyId: diagram.bodyId === id ? '' : diagram.bodyId,
    momentId: diagram.momentId === id ? '' : diagram.momentId,
  }
}

function DiagramTree({ diagrams, activeId, selectedId, onOpen, onSelect }: {
  diagrams: Diagram[]
  activeId: string
  selectedId: string
  onOpen: (id: string) => void
  onSelect: (id: string, part: Part) => void
}) {
  const [expanded, setExpanded] = useState<string[]>([])
  const [collapsed, setCollapsed] = useState<string[]>([])
  const tree = useRef<HTMLElement>(null)

  useEffect(() => {
    const container = tree.current
    const row = container?.querySelector<HTMLElement>('[data-current-part], [data-current-folder]')
    if (!container || !row) return
    const view = container.getBoundingClientRect()
    const item = row.getBoundingClientRect()
    if (item.bottom > view.bottom) container.scrollTop += item.bottom - view.bottom
    else if (item.top < view.top) container.scrollTop -= view.top - item.top
  }, [activeId, selectedId])

  function openFolder(id: string) {
    setCollapsed(previous => previous.filter(item => item !== id))
    onOpen(id)
  }

  return (
    <nav className="mechanics-tree" aria-label="Diagram folders" ref={tree}>
      <ul className="mechanics-tree-folders">
        {diagrams.map(diagram => {
          const active = diagram.id === activeId
          const open = !collapsed.includes(diagram.id) && (active || expanded.includes(diagram.id))
          return (
            <li key={diagram.id}>
              <div className={`mechanics-folder${active ? ' is-active' : ''}`}>
                <button className="mechanics-disclosure" type="button" aria-label={`${open ? 'Collapse' : 'Expand'} ${diagram.name}`}
                  aria-expanded={open} onClick={() => {
                    if (open) setCollapsed(previous => [...previous, diagram.id])
                    else {
                      setCollapsed(previous => previous.filter(item => item !== diagram.id))
                      setExpanded(previous => previous.includes(diagram.id) ? previous : [...previous, diagram.id])
                    }
                  }}><span aria-hidden="true">{open ? '⌄' : '›'}</span></button>
                <button className="mechanics-folder-name" type="button" aria-current={active || undefined}
                  data-diagram-id={diagram.id}
                  data-current-folder={active && !selectedId ? '' : undefined} onClick={() => openFolder(diagram.id)}>
                  <span className="mechanics-folder-icon" aria-hidden="true" />
                  <span>{diagram.name}</span>
                  <small>{diagram.parts.length}</small>
                </button>
              </div>
              {open && (
                <ul className="mechanics-parts">
                  {diagram.parts.map(part => {
                    const selected = active && selectedId === part.id
                    return <li key={part.id}>
                      <button type="button" aria-pressed={selected} data-diagram-id={diagram.id} data-part-id={part.id} data-current-part={selected ? '' : undefined} onClick={() => onSelect(diagram.id, part)}>{partName(part)}</button>
                    </li>
                  })}
                  {diagram.parts.length === 0 && <li className="mechanics-folder-empty">Empty diagram</li>}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

export default function Mechanics() {
  const [workspace, setWorkspace] = useState(loadWorkspace)
  const [drawing, setDrawing] = useState<Connector['kind']>()
  const clipboard = useRef<ClipboardEntry | null>(null)
  const { diagrams, activeId } = workspace
  const diagram = diagrams.find(item => item.id === activeId) ?? diagrams[0]
  const { parts, gravity } = diagram
  const selected = parts.find(part => part.id === diagram.selectedId)
  const bodies = parts.filter(part => part.kind === 'body')
  const body = bodies.find(body => body.id === diagram.bodyId) ?? bodies[0]
  const events = parts.filter((part): part is EventMarker => part.kind === 'event' && bodies.some(body => body.id === part.bodyId))
  const moment = events.find(event => event.id === diagram.momentId)
  const trackedBody = bodies.find(item => item.id === moment?.bodyId)
  const trackedSurface = trackedBody ? findSurface(parts, trackedBody.surfaceId) : undefined
  const release = useMemo(() => parts.some(part => part.kind === 'rope' && (part.fromId || part.toId))
    ? simulateSetup({ gravity, parts }, 0) : undefined, [gravity, parts])
  const solved = release?.status === 'ready' ? release : undefined
  const analysis = body ? describeBodyForces(diagram, body, undefined, solved) : undefined
  const trackPartial = Boolean(trackedBody && hasCompoundForces(trackedBody.id, parts))
  const trackSeparates = trackedBody && !trackPartial
    && describeBodyForces(diagram, trackedBody).contact === 'separates'
  const displacement = moment ? readNumber(moment.distance, distanceBounds) : null
  const alongAtMoment = trackedBody && trackedSurface && displacement !== null ? positionOnSurface(trackedBody, trackedSurface) + displacement : null
  const beyondSurface = Boolean(trackedSurface && alongAtMoment !== null && (alongAtMoment < 0 || alongAtMoment > surfaceLength(trackedSurface)))

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(workspace))
    } catch {
      // Edits remain available for this session when browser storage is full or blocked.
    }
  }, [workspace])

  function updateDiagram(update: (diagram: Diagram) => Diagram) {
    setWorkspace(previous => ({ ...previous, diagrams: previous.diagrams.map(item => item.id === activeId ? update(item) : item) }))
  }

  function openDiagram(id: string, part?: Part) {
    setDrawing(undefined)
    setWorkspace(previous => ({
      ...previous, activeId: id, diagrams: previous.diagrams.map(item => {
        if (item.id !== id) return item
        return part ? inspectPart(item, part) : { ...item, selectedId: '' }
      }),
    }))
  }

  function addPart(choice: PalettePart, endpoints?: [ConnectorEndpoint, ConnectorEndpoint]) {
    setDrawing(undefined)
    setWorkspace(previous => {
      const diagrams = previous.diagrams.map(item => {
        if (item.id !== activeId) return item
        const label = palette[choice]
        let name = label
        for (let n = 2; item.parts.some(part => partName(part) === name); n++) name = `${label} ${n}`
        const [start, end] = endpoints ?? []
        const part = makePart(choice, `part-${previous.nextPart}`, choice === 'event' && name === label ? '' : name, start?.point ?? nextPoint(item.parts), body?.id)
        if ((part.kind === 'spring' || part.kind === 'rope') && start && end) {
          part.fromId = start.partId ?? ''
          part.toId = end.partId ?? ''
          part.endPoint = end.point
        }
        return inspectPart({ ...item, parts: [...item.parts, part] }, part)
      })
      return { ...previous, diagrams, nextPart: previous.nextPart + 1 }
    })
  }

  function addDiagram(starter: Starter) {
    setDrawing(undefined)
    setWorkspace(previous => {
      const id = `diagram-${previous.nextDiagram}`
      const name = starter === 'empty' ? `Diagram ${previous.nextDiagram}` : exampleNames[starter]
      return { ...previous, diagrams: [...previous.diagrams, makeDiagram(starter, id, name)], activeId: id, nextDiagram: previous.nextDiagram + 1 }
    })
  }

  function transferPart(part: Part, destination: string) {
    setWorkspace(previous => {
      const source = previous.diagrams.find(item => item.id === activeId)
      if (!source || destination === activeId || !previous.diagrams.some(item => item.id === destination)) return previous
      const moved = detachPart(part)
      return {
        ...previous, activeId: destination, diagrams: previous.diagrams.map(item => {
          if (item.id === activeId) return withoutPart(item, part.id)
          if (item.id === destination) {
            const placed = positionPart(moved, nextPoint(item.parts), item.parts)
            return inspectPart({ ...item, parts: [...item.parts, placed] }, placed)
          }
          return item
        }),
      }
    })
  }

  function workspaceKey(event: KeyboardEvent<HTMLElement>) {
    if (event.defaultPrevented || event.nativeEvent.isComposing || event.altKey) return
    if (drawing && event.key === 'Escape') {
      event.preventDefault()
      setDrawing(undefined)
      return
    }
    const element = event.target as Element
    const button = element.closest<HTMLButtonElement>('button[data-diagram-id]')
    const canvas = element.closest('[data-editor-canvas]')
    if (!button && !canvas) return
    const target = button ? diagrams.find(item => item.id === button.dataset.diagramId) : diagram
    if (!target) return
    const part = button ? target.parts.find(item => item.id === button.dataset.partId) : selected
    const key = event.key.toLowerCase()
    const modifier = event.ctrlKey || event.metaKey
    const workspaceElement = event.currentTarget
    function focusSelection() {
      requestAnimationFrame(() => {
        if (canvas?.isConnected) return
        const row = button
          ? workspaceElement.querySelector<HTMLElement>('[data-current-part]')
            ?? workspaceElement.querySelector<HTMLElement>('.mechanics-folder-name[aria-current="true"]')
          : workspaceElement.querySelector<HTMLElement>('[data-editor-canvas]')
        row?.focus()
      })
    }

    if (button && !modifier && (key === 'arrowdown' || key === 'arrowup' || key === 'home' || key === 'end')) {
      event.preventDefault()
      const rows = [...workspaceElement.querySelectorAll<HTMLButtonElement>('button[data-diagram-id]')]
      const index = key === 'home' ? 0 : key === 'end' ? rows.length - 1 : rows.indexOf(button) + (key === 'arrowdown' ? 1 : -1)
      rows[index]?.focus()
    } else if (!modifier && key === 'escape' && part) {
      event.preventDefault()
      openDiagram(target.id)
      focusSelection()
    } else if (!modifier && key === 'f2') {
      event.preventDefault()
      openDiagram(target.id, part)
      requestAnimationFrame(() => {
        const input = workspaceElement.querySelector<HTMLInputElement>(part ? '[aria-label="Part properties"] input[type="text"]' : '[aria-label="Diagram properties"] input[type="text"]')
        input?.focus()
        input?.select()
      })
    } else if (modifier && !event.shiftKey && (key === 'c' || key === 'x')) {
      if (key === 'x' && !part) return
      event.preventDefault()
      clipboard.current = part ? { diagram: target, part, cut: key === 'x' } : { diagram: target }
    } else if (modifier && !event.shiftKey && (key === 'd' || (key === 'v' && clipboard.current))) {
      event.preventDefault()
      if (event.repeat) return
      const copied = key === 'd' ? (part ? { diagram: target, part, cut: false } : { diagram: target }) : clipboard.current
      if (!copied) return
      setWorkspace(previous => {
        if (!copied.part) {
          const source = copied.diagram
          const id = `diagram-${previous.nextDiagram}`
          const ids = new Map(source.parts.map((item, index) => [item.id, `part-${previous.nextPart + index}`]))
          const remap = (value: string) => ids.get(value) ?? ''
          const parts = source.parts.map(item => {
            const copy = { ...item, id: remap(item.id) }
            if (copy.kind === 'pulley') return { ...copy, mountId: remap(copy.mountId ?? '') }
            if (copy.kind === 'body') return { ...copy, surfaceId: remap(copy.surfaceId) }
            if (copy.kind === 'force' || copy.kind === 'event' || copy.kind === 'pivot') return { ...copy, bodyId: remap(copy.bodyId) }
            if (copy.kind === 'rope' || copy.kind === 'spring') return { ...copy, fromId: remap(copy.fromId), toId: remap(copy.toId), pulleyId: remap(copy.pulleyId), via: copy.via?.map(remap) }
            return copy
          })
          const clone = { ...source, id, name: `${source.name} copy`, parts, selectedId: '', bodyId: remap(source.bodyId), momentId: remap(source.momentId) }
          return { ...previous, diagrams: [...previous.diagrams, clone], activeId: id, nextDiagram: previous.nextDiagram + 1, nextPart: previous.nextPart + parts.length }
        }
        const source = previous.diagrams.find(item => item.id === copied.diagram.id)
        const destination = previous.diagrams.find(item => item.id === target.id)
        if (!destination) return previous
        const livePart = source?.parts.find(item => item.id === copied.part.id)
        if (copied.cut && (!livePart || source === destination)) return previous
        const original = copied.cut ? livePart ?? copied.part : copied.part
        const moved = {
          ...positionPart(detachPart(original), nextPoint(destination.parts), destination.parts),
          id: copied.cut ? original.id : `part-${previous.nextPart}`,
          name: copied.cut ? original.name : `${partName(original)} copy`,
        }
        const updated = previous.diagrams.map(item => {
          if (copied.cut && item === source) return withoutPart(item, original.id)
          return item === destination ? inspectPart({ ...item, parts: [...item.parts, moved] }, moved) : item
        })
        return { ...previous, diagrams: updated, activeId: target.id, nextPart: previous.nextPart + Number(!copied.cut) }
      })
      if (copied.part && copied.cut && copied.diagram.id !== target.id) clipboard.current = null
      focusSelection()
    } else if (!modifier && (key === 'delete' || key === 'backspace')) {
      event.preventDefault()
      if (event.repeat || (!button && !part)) return
      if (part) setWorkspace(previous => ({ ...previous, activeId: target.id, diagrams: previous.diagrams.map(item => item.id === target.id ? withoutPart(item, part.id) : item) }))
      else if (diagrams.length > 1 && window.confirm(`Delete ${target.name} and its components?`)) setWorkspace(previous => {
        const remaining = previous.diagrams.filter(item => item.id !== target.id)
        return { ...previous, diagrams: remaining, activeId: previous.activeId === target.id ? remaining[0].id : previous.activeId }
      })
      focusSelection()
    }
  }

  return (
    <main className="page" onKeyDown={workspaceKey}>
      <div className="container container--wide mechanics">
        <header className="mechanics-header">
          <div><p className="eyebrow">AP Physics C · Mechanics</p><h1 className="h1">Mechanics Helper</h1></div>
          <label className="mechanics-field mechanics-examples">
            Add example
            <select className="select" value="" onChange={event => {
              const example = event.target.value
              if (Object.hasOwn(exampleNames, example)) addDiagram(example as keyof typeof exampleNames)
            }}>
              <option value="">Choose a setup</option>
              {Object.entries(exampleNames).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        </header>

        <div className="mechanics-workspace">
          <aside className="mechanics-editor" aria-labelledby="mechanics-diagrams">
            <div className="mechanics-editor-header">
              <h2 className="h5" id="mechanics-diagrams">Diagrams</h2>
              <button type="button" className="btn btn--outline btn--sm" onClick={() => addDiagram('empty')} aria-label="Add diagram">+ Diagram</button>
            </div>
            <div><DiagramTree diagrams={diagrams} activeId={activeId} selectedId={diagram.selectedId} onOpen={openDiagram} onSelect={openDiagram} /></div>

            <section className="mechanics-add" aria-labelledby="mechanics-add-heading">
              <h3 className="h6" id="mechanics-add-heading">Add components</h3>
              <div className="mechanics-palette" role="group" aria-label={`Add components to ${diagram.name}`}>
                {(Object.keys(palette) as PalettePart[]).map(choice => (
                  <button className="btn btn--outline btn--sm" type="button" key={choice}
                    aria-pressed={choice === 'spring' || choice === 'rope' ? drawing === choice : undefined}
                    onClick={() => {
                      if (choice === 'spring' || choice === 'rope') setDrawing(drawing === choice ? undefined : choice)
                      else addPart(choice)
                    }} aria-label={`Add ${palette[choice].toLowerCase()}`}>
                    <span aria-hidden="true">+</span> {palette[choice]}
                  </button>
                ))}
              </div>
            </section>

            {selected ? <PartEditor key={selected.id} part={selected} diagram={diagram} destinations={diagrams.filter(item => item.id !== activeId)}
              onChange={part => updateDiagram(item => {
                const updated = { ...item, parts: item.parts.map(current => current.id === part.id ? part : current) }
                return 'bodyId' in part && part.bodyId ? inspectPart(updated, part) : updated
              })}
              onRemove={() => updateDiagram(item => withoutPart(item, selected.id))}
              onTransfer={destination => transferPart(selected, destination)} /> : (
              <section className="mechanics-properties" aria-label="Diagram properties" key={activeId}>
                <h3 className="h6">Diagram properties</h3>
                <label className="mechanics-field">
                  Diagram name
                  <input className="input" type="text" maxLength={36} defaultValue={diagram.name} onBlur={event => {
                    const name = event.currentTarget.value.trim() || diagram.name
                    event.currentTarget.value = name
                    if (name !== diagram.name) updateDiagram(item => ({ ...item, name }))
                  }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} />
                </label>
                <NumberField label="Gravity, downward (m/s²)" min={0} value={gravity} onChange={gravity => updateDiagram(item => ({ ...item, gravity }))} />
              </section>
            )}
          </aside>

          <div className="mechanics-inspection">
            <section className="mechanics-card" aria-labelledby="mechanics-scene">
              <div className="mechanics-view-header">
                <div><h2 className="h5" id="mechanics-scene">{diagram.name}</h2><p className="mechanics-note">{drawing
                  ? `Draw ${drawing} between two points. Escape cancels.`
                  : 'Drag parts to position them.'}</p></div>
                {bodies.length > 0 && <div className="mechanics-moment-controls">
                  <button className="btn btn--outline btn--sm" type="button" disabled={!moment}
                    onClick={() => updateDiagram(item => ({ ...item, momentId: '' }))}>First release</button>
                  <label className="mechanics-moment mechanics-field">
                    Moment
                    <select className="select" value={moment?.id ?? ''} onChange={event => {
                      const marker = events.find(item => item.id === event.target.value)
                      updateDiagram(item => ({ ...item, momentId: marker?.id ?? '', bodyId: marker?.bodyId ?? item.bodyId }))
                    }}>
                      <option value="">Release</option>
                      {events.map(event => {
                        const tracked = bodies.find(body => body.id === event.bodyId)
                        return <option key={event.id} value={event.id}>{bodies.length > 1 && tracked ? `${partName(tracked)} · ` : ''}{eventLabel(event)}</option>
                      })}
                    </select>
                  </label>
                </div>}
              </div>
              <Scene key={`${activeId}-${drawing ?? 'select'}`} name={diagram.name} parts={parts} selectedId={diagram.selectedId} body={body} moment={moment} placeAtMoment={!trackPartial && !trackSeparates && !beyondSurface}
                drawing={drawing} onConnect={(from, to) => { if (drawing) addPart(drawing, [from, to]) }}
                onSelect={part => openDiagram(activeId, part)}
                onMove={(id: string, point: Point) => updateDiagram(item => ({ ...item, parts: item.parts.map(part => part.id === id ? positionPart(part, point, item.parts) : part) }))} />
              {moment && displacement === null && <p className="mechanics-note">Enter a displacement to place this event.</p>}
              {moment && trackedSurface && surfaceAngle(trackedSurface) === null && <p className="mechanics-note">Enter a surface angle to place this event.</p>}
              {beyondSurface && <p className="mechanics-note">This marker is past the end of the surface. Its body remains at release.</p>}
              {trackSeparates && <p className="mechanics-note" role="status">The applied forces lift the event’s body off the surface. The canvas shows its authored placement.</p>}
              {trackPartial && <p className="mechanics-note">The linked body stays at release in this still diagram.</p>}
            </section>

            <section className="mechanics-card mechanics-forces" aria-labelledby="mechanics-forces-heading">
              <div className="mechanics-view-header">
                <h2 className="h5" id="mechanics-forces-heading">Free-body diagram</h2>
                {bodies.length > 0 && <label className="mechanics-field mechanics-moment">
                  Inspect body
                  <select className="select" value={body?.id ?? ''} onChange={event => {
                    const id = event.target.value
                    updateDiagram(item => ({ ...item, bodyId: id }))
                  }}>{bodies.map(body => <option key={body.id} value={body.id}>{partName(body)}</option>)}</select>
                </label>}
              </div>
              {body && <dl className="mechanics-givens">
                <div><dt>Mass</dt><dd>{readNumber(body.mass, { min: 0 }) ? `${body.mass} kg` : 'Unknown'}</dd></div>
                <div><dt>Initial velocity</dt><dd>{readNumber(body.velocity) === null ? 'Unknown' : `${body.velocity} m/s`}</dd></div>
                <div><dt>Gravity</dt><dd>{readNumber(gravity, { min: 0 }) === null ? 'Unknown' : `${gravity} m/s²`}</dd></div>
              </dl>}
              <FreeBodyDiagram body={body} forces={analysis?.forces ?? []} />
              {analysis?.contact === 'separates' && <p className="mechanics-note">The forces lift this body off the surface.</p>}
            </section>
            <MotionPreview key={activeId} diagram={diagram} body={body} />
          </div>
        </div>
      </div>
    </main>
  )
}
