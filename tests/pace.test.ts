import { describe, expect, it } from 'vitest'
import { nextPollDelay } from '../src/lib/pace.ts'

describe('how often to ask Grocy for changes', () => {
  it('checks every 15 seconds while the app is in use', () => {
    expect(nextPollDelay(0)).toBe(15_000)
    expect(nextPollDelay(59_999)).toBe(15_000)
  })

  it('slows to every 30 seconds from one minute of idleness', () => {
    expect(nextPollDelay(60_000)).toBe(30_000)
    expect(nextPollDelay(299_999)).toBe(30_000)
  })

  it('slows to every minute from five minutes of idleness', () => {
    expect(nextPollDelay(300_000)).toBe(60_000)
    expect(nextPollDelay(86_400_000)).toBe(60_000)
  })
})
