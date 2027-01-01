'use client'

import { memo, useMemo, useState } from 'react'
import { useWords } from '@/components/shell/Language'
import { Act, Icon } from '@/components/ui/Icon'
import type { Issue } from '@/lib/notebook/layout'
import { editNode, entriesOf, moveInto, moveNode, nudge, removeNode, rowsOf, type Node, type Row } from '@/lib/notebook/model'
import type { Words } from '@/lib/words'
import { useTreeDrag } from './useTreeDrag'

type Props = {
  items: Node[]
  selected: string | null
  pageOf: Record<string, number>
  issues: Record<string, Issue[]>
  onSelect: (id: string | null) => void
  onChange: (items: Node[]) => void
  onEdit: (node: Node) => void
}

/** With more entries than this, the sections start closed. */
const LONG = 40

const describe = (w: Words, { kind, list }: Issue) => w.notebook[kind === 'letters' ? 'letters' : kind === 'commands' ? 'commands' : 'formula'](list.join(kind === 'letters' ? ' ' : ', '))

/** Sections and entries in the order they print. One row at a time shows what can be done with it. */
export const Tree = memo(function Tree({ items, selected, pageOf, issues, onSelect, onChange, onEdit }: Props) {
  const w = useWords()
  const t = w.notebook
  const [closed, setClosed] = useState<ReadonlySet<string>>(() => new Set(entriesOf(items).length > LONG ? items.filter((n) => n.kind === 'section').map((n) => n.id) : []))
  const rows = useMemo(() => rowsOf(items), [items])
  const { drag, grip } = useTreeDrag((id, place) => onChange(moveNode(items, id, place)))

  const shown = useMemo(() => {
    const out: Row[] = []
    let under = Infinity
    for (const row of rows) {
      if (row.depth > under) continue
      under = closed.has(row.node.id) ? row.depth : Infinity
      out.push(row)
    }
    return out
  }, [rows, closed])

  const wrong = rows.filter((row) => issues[row.node.id] && !row.off)
  const checkNext = () => {
    const next = wrong[(wrong.findIndex((row) => row.node.id === selected) + 1) % wrong.length]
    // Open everything around it, so that it can be seen.
    const open = new Set(closed)
    for (let up = next.parent; up; up = rows.find((r) => r.node === up)?.parent ?? null) open.delete(up.id)
    setClosed(open)
    onSelect(next.node.id)
    setTimeout(() => document.querySelector(`[data-row="${next.node.id}"]`)?.scrollIntoView?.({ block: 'center' }))
  }

  const fold = (id: string) =>
    setClosed((was) => {
      const now = new Set(was)
      if (!now.delete(id)) now.add(id)
      return now
    })

  return (
    <>
      {wrong.length > 0 && (
        <Act icon="eye" className="tree-check" onClick={checkNext}>
          {t.check(wrong.length)}
        </Act>
      )}
      <ul className="tree" aria-label={t.tree}>
        {shown.map(({ node, depth, off, parent }) => {
          const on = node.id === selected
          const near = parent ? parent.items : items
          const place = drag?.place?.id === node.id ? ` drop-${drag.place.where}` : ''
          const name = node.name || t.untitled
          return (
            <li key={node.id} className={`${node.kind}${on ? ' on' : ''}${off ? ' off' : ''}${drag?.id === node.id ? ' lifted' : ''}${place}`} style={{ paddingLeft: Math.min(depth, 6) * 22 }}>
              <div className="tree-row" data-row={node.id} data-kind={node.kind}>
                <span className="tree-grip" aria-hidden="true" {...grip(node.id)}>
                  <Icon name="dots" size={22} />
                </span>
                {node.kind === 'section' && (
                  <button type="button" className={closed.has(node.id) ? 'tree-fold closed' : 'tree-fold'} aria-expanded={!closed.has(node.id)} aria-label={t.fold(name)} onClick={() => fold(node.id)}>
                    <Icon name="down" size={18} />
                  </button>
                )}
                <button type="button" className="tree-name" aria-expanded={on} onClick={() => onSelect(on ? null : node.id)}>
                  <span>{name}</span>
                  {node.kind === 'section' && <small>{w.digits(entriesOf(node.items).length)}</small>}
                </button>
                {!off && issues[node.id] && (
                  <span className="tree-mark">
                    <span className="hidden">{t.issue}</span>!
                  </span>
                )}
                <small className="tree-page">{node.off ? t.offRow : !off && pageOf[node.id] ? t.onPage(pageOf[node.id]) : ''}</small>
              </div>
              {on && (
                <div className="tree-open">
                  {!off && issues[node.id]?.map((issue) => (
                    <p key={issue.kind} className="notice">
                      {describe(w, issue)}
                    </p>
                  ))}
                  <div className="acts" role="group" aria-label={t.selected(name)}>
                    <Act icon="edit" onClick={() => onEdit(node)}>
                      {t.edit}
                    </Act>
                    <Act icon="earlier" className="upright" disabled={near[0] === node} onClick={() => onChange(nudge(items, node.id, -1))}>
                      {t.up}
                    </Act>
                    <Act icon="later" className="upright" disabled={near[near.length - 1] === node} onClick={() => onChange(nudge(items, node.id, 1))}>
                      {t.down}
                    </Act>
                    <Act icon={node.off ? 'undo' : 'none'} onClick={() => onChange(editNode(items, node.id, { off: node.off ? undefined : true }))}>
                      {node.off ? t.putBack : t.leaveOut}
                    </Act>
                    <Act icon="trash" red onClick={() => onChange(removeNode(items, node.id))}>
                      {w.ui.remove}
                    </Act>
                  </div>
                  <MoveTo node={node} parent={parent?.id ?? ''} rows={rows} onMove={(to) => onChange(moveInto(items, node.id, to || null))} />
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
})

function MoveTo({ node, parent, rows, onMove }: { node: Node; parent: string; rows: Row[]; onMove: (section: string) => void }) {
  const { notebook: t } = useWords()
  // A section can't go inside itself.
  const inside = new Set(node.kind === 'section' ? [node.id, ...rowsOf(node.items).map((row) => row.node.id)] : [])
  const sections = rows.filter((row) => row.node.kind === 'section' && !inside.has(row.node.id))
  if (!sections.length) return null
  return (
    <label className="field">
      <span>{t.moveTo}</span>
      <select className="input" value={parent} onChange={(e) => onMove(e.target.value)}>
        <option value="">{t.top}</option>
        {sections.map((row) => (
          <option key={row.node.id} value={row.node.id}>
            {'\u2003'.repeat(row.depth) + (row.node.name || t.untitled)}
          </option>
        ))}
      </select>
    </label>
  )
}
