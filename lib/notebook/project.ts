import { LOOK, newId, SIZES, type Node, type Notebook } from './model'

const KIND = 'contest-notebook'

type Kept = { name: string; off?: true; path?: string } & ({ items: Kept[] } | { ext: string; text: string })

/** The whole notebook as one small file, to keep and open again later. */
export function writeProject({ items, ...rest }: Notebook): string {
  const keep = (node: Node): Kept => ({
    name: node.name,
    ...(node.off && { off: true as const }),
    ...(node.path && { path: node.path }),
    ...(node.kind === 'section' ? { items: node.items.map(keep) } : { ext: node.ext, text: node.text }),
  })
  return JSON.stringify({ kind: KIND, version: 1, ...rest, items: items.map(keep) }, null, 1)
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')

/** Checks every field, because people can edit the file or open a different one by mistake. */
export function readProject(json: string): Notebook | null {
  let data: Record<string, unknown>
  try {
    data = JSON.parse(json)
  } catch {
    return null
  }
  if (data?.kind !== KIND || !Array.isArray(data.items)) return null
  const open = (list: unknown[], depth = 0): Node[] =>
    list.flatMap((value): Node[] => {
      const node = (value ?? {}) as Record<string, unknown>
      const shared = { id: newId(), name: text(node.name), ...(node.off === true && { off: true }), ...(node.path ? { path: text(node.path) } : {}) }
      if (Array.isArray(node.items)) return depth < 40 ? [{ ...shared, kind: 'section', items: open(node.items, depth + 1) }] : []
      return typeof node.text === 'string' ? [{ ...shared, kind: 'entry', ext: text(node.ext), text: node.text }] : []
    })
  const look = (data.look ?? {}) as Record<string, unknown>
  const number = (key: 'columns' | 'size' | 'spacing', min: number, max: number) => (typeof look[key] === 'number' ? Math.min(max, Math.max(min, look[key])) : LOOK[key])
  const flag = (key: 'wide' | 'color' | 'numbers' | 'contents' | 'cover') => (typeof look[key] === 'boolean' ? look[key] : LOOK[key])
  return {
    team: text(data.team),
    school: text(data.school),
    members: text(data.members),
    look: {
      columns: Math.round(number('columns', 1, 4)),
      size: number('size', SIZES.min, SIZES.max),
      spacing: number('spacing', 1, 1.4),
      paper: look.paper === 'letter' ? 'letter' : 'a4',
      wide: flag('wide'),
      color: flag('color'),
      numbers: flag('numbers'),
      contents: flag('contents'),
      cover: flag('cover'),
    },
    items: open(data.items),
  }
}
