export const REPEAT_MS = 2500

export interface Seen { code: string; at: number }

/**
 * Decides whether a reading is a new scan. A code read again within REPEAT_MS is ignored. After a saved scan the
 * code is kept in view-hold: each reading restarts the window, so it must leave the view first. After a cancelled
 * scan the window is not restarted, so the code is read again once it runs out, even if it never left.
 */
export function readCode(seen: Seen, code: string, now: number, cancelled: boolean): { accept: boolean; seen: Seen } {
  if (code === seen.code && now - seen.at < REPEAT_MS) {
    return { accept: false, seen: cancelled ? seen : { code, at: now } }
  }
  return { accept: true, seen: { code, at: now } }
}
