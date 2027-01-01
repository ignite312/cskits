/** Crop box maths. Everything is in picture pixels, with 0,0 at the top left. */

export type Box = { x: number; y: number; w: number; h: number }
export type Size = { width: number; height: number }
/** Which edges move. 'move' drags the whole box. */
export type Grip = 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

const MIN = 8
const clamp = (v: number, low: number, high: number) => Math.min(Math.max(v, low), Math.max(low, high))

/** The biggest box of this shape, centred. A little above the middle when tall, where faces are. */
export function largestBox(image: Size, ratio: number | null): Box {
  if (!ratio) return { x: 0, y: 0, w: image.width, h: image.height }
  const w = Math.min(image.width, image.height * ratio)
  const h = w / ratio
  return { x: (image.width - w) / 2, y: (image.height - h) * 0.35, w, h }
}

/** Keep the same centre and about the same area, but switch to a new shape. */
export function reshape(box: Box, image: Size, ratio: number | null): Box {
  if (!ratio) return box
  const area = box.w * box.h
  let w = Math.sqrt(area * ratio)
  let h = w / ratio
  const fit = Math.min(1, image.width / w, image.height / h)
  w *= fit
  h *= fit
  return {
    x: clamp(box.x + box.w / 2 - w / 2, 0, image.width - w),
    y: clamp(box.y + box.h / 2 - h / 2, 0, image.height - h),
    w,
    h,
  }
}

export function dragBox(start: Box, grip: Grip, dx: number, dy: number, image: Size, ratio: number | null): Box {
  if (grip === 'move') {
    return { ...start, x: clamp(start.x + dx, 0, image.width - start.w), y: clamp(start.y + dy, 0, image.height - start.h) }
  }
  const west = grip.includes('w')
  const north = grip.includes('n')
  const east = grip.includes('e')
  const south = grip.includes('s')
  let left = start.x
  let top = start.y
  let right = start.x + start.w
  let bottom = start.y + start.h
  if (!ratio) {
    if (west) left = clamp(left + dx, 0, right - MIN)
    if (east) right = clamp(right + dx, left + MIN, image.width)
    if (north) top = clamp(top + dy, 0, bottom - MIN)
    if (south) bottom = clamp(bottom + dy, top + MIN, image.height)
    return { x: left, y: top, w: right - left, h: bottom - top }
  }

  // With a locked shape one number decides the size: the width.
  const fromX = west ? start.w - dx : east ? start.w + dx : 0
  const fromY = (north ? start.h - dy : south ? start.h + dy : 0) * ratio
  const side = west || east
  const upright = north || south
  let w = side && upright ? Math.max(fromX, fromY) : side ? fromX : fromY

  // The opposite corner stays put. On a straight edge the box grows from its middle.
  const centreX = start.x + start.w / 2
  const centreY = start.y + start.h / 2
  const roomX = west ? right : east ? image.width - left : 2 * Math.min(centreX, image.width - centreX)
  const roomY = north ? bottom : south ? image.height - top : 2 * Math.min(centreY, image.height - centreY)
  w = clamp(w, MIN * Math.max(1, ratio), Math.min(roomX, roomY * ratio))
  const h = w / ratio
  return {
    x: west ? right - w : east ? left : centreX - w / 2,
    y: north ? bottom - h : south ? top : centreY - h / 2,
    w,
    h,
  }
}

export type Turn = 'left' | 'right' | 'mirror'

/** Where a box lands after the whole picture is turned. `image` is the size before turning. */
export function turnBox(box: Box, image: Size, turn: Turn): Box {
  if (turn === 'mirror') return { ...box, x: image.width - box.x - box.w }
  if (turn === 'right') return { x: image.height - box.y - box.h, y: box.x, w: box.h, h: box.w }
  return { x: box.y, y: image.width - box.x - box.w, w: box.h, h: box.w }
}

/** The same for one point, as a share of the width and height. */
export function turnPoint([x, y]: [number, number], turn: Turn): [number, number] {
  if (turn === 'mirror') return [1 - x, y]
  return turn === 'right' ? [1 - y, x] : [y, 1 - x]
}
