import { describe, expect, it } from 'vitest'
import { readCode, REPEAT_MS, type Seen } from '../src/lib/scanRepeat.ts'

const none: Seen = { code: '', at: 0 }

describe('reading the same code again', () => {
  it('accepts a new code at once', () => {
    expect(readCode(none, '4006381333931', 1000, false).accept).toBe(true)
  })

  it('ignores the same code within the window', () => {
    const first = readCode(none, '4006381333931', 1000, false)
    expect(readCode(first.seen, '4006381333931', 1000 + REPEAT_MS - 1, false).accept).toBe(false)
  })

  it('accepts a different code inside the window', () => {
    const first = readCode(none, '4006381333931', 1000, false)
    expect(readCode(first.seen, '0049000006346', 1100, false).accept).toBe(true)
  })

  it('keeps a saved code blocked while it stays in view', () => {
    let seen = readCode(none, '4006381333931', 0, false).seen
    for (let t = 250; t <= 10_000; t += 250) {
      const r = readCode(seen, '4006381333931', t, false)
      expect(r.accept).toBe(false)
      seen = r.seen
    }
    expect(readCode(seen, '4006381333931', 10_000 + REPEAT_MS, false).accept).toBe(true)
  })

  it('reads a cancelled code again after the window, even if it never left the view', () => {
    const cancelledAt = 5000
    const seen: Seen = { code: '4006381333931', at: cancelledAt }
    let s = seen
    for (let t = cancelledAt + 250; t < cancelledAt + REPEAT_MS; t += 250) {
      const r = readCode(s, '4006381333931', t, true)
      expect(r.accept).toBe(false)
      s = r.seen
    }
    expect(readCode(s, '4006381333931', cancelledAt + REPEAT_MS, true).accept).toBe(true)
  })
})
