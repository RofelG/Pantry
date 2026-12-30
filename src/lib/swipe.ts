/** Width of the Delete button, which is what a short swipe reveals. Must match `.stock-delete` in stock.css. */
export const REVEAL = 96

/** Movement under this is not yet a direction: a tap or a small wobble must not lock anything. */
const LOCK_DISTANCE = 10

export type Rest = 'closed' | 'short' | 'full'

/** The offset, in pixels, that each rest point stands for. `full` is the whole row. */
export const restOffset = (rest: Rest, width: number) => (rest === 'closed' ? 0 : rest === 'short' ? REVEAL : width)

/**
 * Decides what a pointer gesture is, from its total movement so far. Horizontal only when clearly sideways, so a
 * vertical scroll that drifts a little is left to the page.
 */
export function directionLock(dx: number, dy: number): 'pending' | 'horizontal' | 'vertical' {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < LOCK_DISTANCE) return 'pending'
  return Math.abs(dx) > 1.5 * Math.abs(dy) ? 'horizontal' : 'vertical'
}

/**
 * Where the content is while the finger is down. `from` is the rest it started at and `dx` the movement since the
 * lock, leftwards negative. Pulling right past closed gives a little resistance, so it feels stretched, not free.
 */
export function dragOffset(from: number, dx: number, width: number): number {
  const raw = from - dx
  return raw < 0 ? raw * 0.25 : Math.min(raw, width)
}

/**
 * The rest point a release settles to. It is the nearest of closed, short and full, by distance only: a release
 * must pass halfway to the next point, otherwise it returns.
 */
export function snapTo(offset: number, width: number): Rest {
  if (offset < REVEAL / 2) return 'closed'
  if (offset < (REVEAL + width) / 2) return 'short'
  return 'full'
}

/**
 * Past the full threshold the label leaves the button slot and rides the leading edge of the red area, showing that
 * a release will delete.
 */
export const labelAtEdge = (offset: number, width: number) => offset >= (REVEAL + width) / 2
