/**
 * A row swiped and settled past the midway point between "button revealed" and "all the way" counts as a full swipe.
 * `settled` is the scroll position once the gesture has finished; `end` is the furthest it can go.
 */
export function isFullSwipe(settled: number, revealed: number, end: number): boolean {
  return end > revealed && settled >= revealed + (end - revealed) / 2
}
