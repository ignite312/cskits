/** A notebook is a tree: sections hold entries and other sections. Nothing here is changed in place, so undo is a list of old trees. */

export type Entry = { id: string; kind: 'entry'; name: string; ext: string; text: string; /** Where it came from, so adding the folder again updates it. */ path?: string; off?: boolean }
export type Section = { id: string; kind: 'section'; name: string; items: Node[]; path?: string; off?: boolean }
export type Node = Entry | Section

export type Look = {
  columns: number
  /** Code size in points. */
  size: number
  spacing: number
  paper: 'a4' | 'letter'
  wide: boolean
  color: boolean
  numbers: boolean
  contents: boolean
  cover: boolean
}

export type Notebook = { team: string; school: string; members: string; look: Look; items: Node[] }

/** The look of a printed contest notebook: wide A4, three columns, small code. */
export const LOOK: Look = { columns: 3, size: 8.5, spacing: 1, paper: 'a4', wide: true, color: true, numbers: false, contents: true, cover: false }

export const SIZES = { min: 5, max: 12, step: 0.25 }

let serial = 0
export const newId = () => `n${++serial}`

export const newEntry = (name: string, ext: string, text: string, path?: string): Entry => ({ id: newId(), kind: 'entry', name, ext, text, path })
export const newSection = (name: string, items: Node[] = [], path?: string): Section => ({ id: newId(), kind: 'section', name, items, path })

export type Row = { node: Node; depth: number; parent: Section | null; /** Left out itself, or inside something left out. */ off: boolean }

export function rowsOf(items: Node[], depth = 0, parent: Section | null = null, off = false): Row[] {
  return items.flatMap((node) => {
    const row: Row = { node, depth, parent, off: off || !!node.off }
    return node.kind === 'section' ? [row, ...rowsOf(node.items, depth + 1, node, row.off)] : [row]
  })
}

export const entriesOf = (items: Node[]): Entry[] => rowsOf(items).flatMap(({ node }) => (node.kind === 'entry' ? [node] : []))
export const printedOf = (items: Node[]): Entry[] => rowsOf(items).flatMap(({ node, off }) => (node.kind === 'entry' && !off ? [node] : []))

export function findNode(items: Node[], id: string): Node | null {
  for (const node of items) {
    if (node.id === id) return node
    const inside = node.kind === 'section' ? findNode(node.items, id) : null
    if (inside) return inside
  }
  return null
}

/** Replace one node with any number of nodes. Branches that don't hold it stay the same objects. */
function swap(items: Node[], id: string, next: (node: Node) => Node[]): Node[] {
  let changed = false
  const after = items.flatMap((node) => {
    if (node.id === id) {
      changed = true
      return next(node)
    }
    if (node.kind === 'entry') return [node]
    const inside = swap(node.items, id, next)
    if (inside === node.items) return [node]
    changed = true
    return [{ ...node, items: inside }]
  })
  return changed ? after : items
}

export const editNode = (items: Node[], id: string, change: Partial<Entry> | Partial<Section>): Node[] => swap(items, id, (node) => [{ ...node, ...change } as Node])
export const removeNode = (items: Node[], id: string): Node[] => swap(items, id, () => [])

export type Place = { id: string; where: 'before' | 'after' | 'into' }

/** Move a node next to another, or to the end of a section. A section can't go inside itself. */
export function moveNode(items: Node[], id: string, place: Place): Node[] {
  const node = findNode(items, id)
  if (!node || id === place.id || (node.kind === 'section' && findNode(node.items, place.id))) return items
  const without = removeNode(items, id)
  return swap(without, place.id, (target) => {
    if (place.where === 'before') return [node, target]
    if (place.where === 'after' || target.kind === 'entry') return [target, node]
    return [{ ...target, items: [...target.items, node] }]
  })
}

/** Move to the end of a section, or to the end of the notebook when there is none. */
export function moveInto(items: Node[], id: string, section: string | null): Node[] {
  if (section) return moveNode(items, id, { id: section, where: 'into' })
  const node = findNode(items, id)
  return node ? [...removeNode(items, id), node] : items
}

/** One step up or down among its neighbours. */
export function nudge(items: Node[], id: string, by: 1 | -1): Node[] {
  const row = rowsOf(items).find((r) => r.node.id === id)
  if (!row) return items
  const near = row.parent ? row.parent.items : items
  const next = near[near.findIndex((n) => n.id === id) + by]
  return next ? moveNode(items, id, { id: next.id, where: by < 0 ? 'before' : 'after' }) : items
}

const byName = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

/** Sections first, then entries, both by name: the order a folder would print in. */
export function sortNodes(items: Node[]): Node[] {
  return items
    .map((node) => (node.kind === 'section' ? { ...node, items: sortNodes(node.items) } : node))
    .sort((a, b) => Number(a.kind === 'entry') - Number(b.kind === 'entry') || byName.compare(a.name, b.name))
}

/**
 * Put read files into the tree. A file that is already there, from the same place, gets its new text and keeps
 * its name, its place and whether it is left out.
 */
export function mergeNodes(now: Node[], fresh: Node[]): { items: Node[]; added: number; updated: number } {
  const here = new Map(entriesOf(now).flatMap((e) => (e.path ? [[e.path, e] as const] : [])))
  const changed = new Map<string, string>()
  const unseen = (nodes: Node[]): Node[] =>
    nodes.flatMap((node): Node[] => {
      if (node.kind === 'section') {
        const items = unseen(node.items)
        return items.length ? [{ ...node, items }] : []
      }
      const old = node.path ? here.get(node.path) : undefined
      if (!old) return [node]
      if (old.text !== node.text) changed.set(old.id, node.text)
      return []
    })
  const more = unseen(fresh)
  const update = (nodes: Node[]): Node[] =>
    nodes.map((node) => (node.kind === 'section' ? { ...node, items: update(node.items) } : changed.has(node.id) ? { ...node, text: changed.get(node.id)! } : node))
  const merge = (old: Node[], add: Node[]): Node[] => {
    const out = [...old]
    for (const node of add) {
      const at = node.kind === 'section' ? out.findIndex((o) => o.kind === 'section' && (o.path ? o.path === node.path : o.name === node.name)) : -1
      const match = out[at]
      if (node.kind === 'section' && match?.kind === 'section') out[at] = { ...match, items: merge(match.items, node.items) }
      else out.push(node)
    }
    return out
  }
  return { items: merge(changed.size ? update(now) : now, more), added: entriesOf(more).length, updated: changed.size }
}
