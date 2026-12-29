/** How long to wait before asking Grocy again whether anything changed. */
export function nextPollDelay(idleMs: number): number {
  if (idleMs >= 5 * 60_000) return 60_000
  if (idleMs >= 60_000) return 30_000
  return 15_000
}
