/** Something put on a page by hand. x and y are its top left corner, in points from the top left corner a reader sees. */
export type Item = { id: number; page: number; x: number; y: number } & (
  | { kind: 'text'; text: string; size: number; colour: string }
  | { kind: 'tick' | 'cross'; size: number; colour: string }
  | { kind: 'picture'; picture: File; width: number; height: number }
)

/** Drawn the same way on screen and in the file, on a 24 by 24 grid. */
export const SHAPES = { tick: 'M4.5 12.5l5 5 10-11', cross: 'M5 5l14 14M19 5L5 19' }
export const SHAPE_LINE = 2.4

type Paper = { width: number; height: number }

/** Smallest and biggest size of letters, of ticks and crosses, and of the width of a picture. */
const LIMITS = { text: [6, 72], tick: [6, 200], cross: [6, 200], picture: [20, 1200] } as const

const between = (value: number, [low, high]: readonly [number, number]) => Math.min(high, Math.max(low, value))

/** Moves it, but never so far off the paper that it cannot be taken hold of. */
export function moveItem(item: Item, x: number, y: number, paper: Paper): Item {
  const [w, h] = item.kind === 'picture' ? [item.width, item.height] : [item.size, item.size]
  return { ...item, x: between(x, [Math.min(0, 12 - w), paper.width - 12]), y: between(y, [Math.min(0, 12 - h), paper.height - 12]) }
}

export function resizeItem(item: Item, factor: number): Item {
  const limits = LIMITS[item.kind]
  if (item.kind !== 'picture') return { ...item, size: Math.round(between(item.size * factor, limits) * 2) / 2 }
  const width = between(item.width * factor, limits)
  return { ...item, width, height: (item.height * width) / item.width }
}

/** What has nothing in it is not kept. */
export const isBlank = (item: Item) => item.kind === 'text' && !item.text.trim()
