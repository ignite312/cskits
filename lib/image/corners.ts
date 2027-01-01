/** As shares of the photo's width and height. */
export type Point = [number, number]
/** Top left, top right, bottom right, bottom left, as they will be on the finished page. */
export type Corners = [Point, Point, Point, Point]

export const WHOLE: Corners = [[0, 0], [1, 0], [1, 1], [0, 1]]

/** Turning the page is only a matter of which corner comes first. */
export function turnCorners([a, b, c, d]: Corners, way: 'left' | 'right'): Corners {
  return way === 'right' ? [d, a, b, c] : [b, c, d, a]
}

/** True when the corners still make a page: in order, and with no corner folded inwards. */
export function isPage(corners: Corners): boolean {
  return corners.every((p, i) => {
    const q = corners[(i + 1) % 4]
    const r = corners[(i + 2) % 4]
    return (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]) > 0.0005
  })
}
