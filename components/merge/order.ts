/** Changes to the order of pages. Each function returns a new list. */

export type Item = {
  id: string
  file: File
  /** Page number in the PDF, or null for a picture. */
  page: number | null
  turn: number
}

type Own = { id: string }

export function moveBefore<T extends Own>(items: T[], ids: Set<string>, beforeId: string | null): T[] {
  const moving = items.filter((i) => ids.has(i.id))
  // Dropping onto one of the moved pages means "before the next page that stays".
  let at = beforeId === null ? items.length : items.findIndex((i) => i.id === beforeId)
  if (at < 0) return items
  while (at < items.length && ids.has(items[at].id)) at++
  const anchor = items[at]?.id
  const rest = items.filter((i) => !ids.has(i.id))
  const target = anchor === undefined ? rest.length : rest.findIndex((i) => i.id === anchor)
  return [...rest.slice(0, target), ...moving, ...rest.slice(target)]
}

export function shift<T extends Own>(items: T[], ids: Set<string>, by: 1 | -1): T[] {
  const out = [...items]
  const order = by === 1 ? [...out.keys()].reverse() : [...out.keys()]
  for (const i of order) {
    const j = i + by
    if (!ids.has(out[i].id) || j < 0 || j >= out.length || ids.has(out[j].id)) continue
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** Move the chosen pages so the first of them lands at this place, counting from 1. */
export function moveToPlace(items: Item[], ids: Set<string>, place: number): Item[] {
  const moving = items.filter((i) => ids.has(i.id))
  const rest = items.filter((i) => !ids.has(i.id))
  const at = Math.min(rest.length, Math.max(0, Math.round(place) - 1))
  return [...rest.slice(0, at), ...moving, ...rest.slice(at)]
}

export function filesInOrder(items: Item[]): File[] {
  return [...new Set(items.map((i) => i.file))]
}

/** Gather one file's pages and move them past the file above or below. */
export function moveFile(items: Item[], file: File, by: 1 | -1): Item[] {
  const files = filesInOrder(items)
  const neighbour = files[files.indexOf(file) + by]
  if (!neighbour) return items
  const block = items.filter((i) => i.file === file)
  const rest = items.filter((i) => i.file !== file)
  const at = by === -1 ? rest.findIndex((i) => i.file === neighbour) : rest.findLastIndex((i) => i.file === neighbour) + 1
  return [...rest.slice(0, at), ...block, ...rest.slice(at)]
}

/** A, B, ... Z, AA, AB. Shows which file a page came from. */
export function letter(index: number): string {
  const rest = Math.floor(index / 26)
  return (rest ? letter(rest - 1) : '') + String.fromCharCode(65 + (index % 26))
}
