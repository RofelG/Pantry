/** Width of the Delete button, which is what a swipe reveals. Must match `.stock-delete` in stock.css. */
export const REVEAL = 96

/** Movement under this is not yet a direction: a tap or a small wobble must not lock anything. */
const LOCK_DISTANCE = 10

/**
 * Decides what a pointer gesture is, from its total movement so far. Horizontal only when clearly sideways, so a
 * vertical scroll that drifts a little is left to the page.
 */
export function directionLock(dx: number, dy: number): 'pending' | 'horizontal' | 'vertical' {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < LOCK_DISTANCE) return 'pending'
  return Math.abs(dx) > 1.5 * Math.abs(dy) ? 'horizontal' : 'vertical'
}

/** How far the content has moved left: never past the row's edges. */
export const clampOffset = (offset: number, width: number) => Math.min(width, Math.max(0, offset))

/**
 * What a release does. `left` is how far the content is pulled at release, `from` where the gesture began, and
 * `width` the row width. At least 60% of the row opens the confirmation. Otherwise half the button or more rests
 * revealed, unless the finger moved back towards the right, which closes it.
 */
export function releaseAction(left: number, from: number, width: number): 'delete' | 'reveal' | 'close' {
  if (left >= width * 0.6) return 'delete'
  return left >= REVEAL / 2 && left >= from ? 'reveal' : 'close'
}
