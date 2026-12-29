import { daysUntil, isNever } from './dates.ts'

export interface UrgencyInput {
  /** Days until the date on the package. Negative = already past. */
  daysLeft: number
  /** true: "expires on" (a safety date). false: "best before" (a quality date). */
  isSafetyDate: boolean
  /** How many units are already opened. */
  opened: number
  amount: number
}

/** Higher = shown nearer the top of "Use first" on the home screen. */
export function urgencyScore({ daysLeft }: UrgencyInput): number {
  // TODO(human): decide what should be used first. Right now only the date counts.
  return -daysLeft
}

export type Tone = 'bad' | 'warn' | 'ok' | 'none'
export function tone(date: string | null | undefined, dueType: 1 | 2, soonDays: number): Tone {
  if (!date || isNever(date)) return 'none'
  const n = daysUntil(date)
  if (n < 0) return dueType === 2 ? 'bad' : 'warn'
  return n <= soonDays ? 'warn' : 'ok'
}
