/** Allows `max` failures per key within a fixed window. */
export class Limiter {
  private hits = new Map<string, { count: number; until: number }>()
  private max: number
  private windowMs: number
  constructor(max: number, windowMs: number) {
    this.max = max
    this.windowMs = windowMs
  }

  /** Seconds to wait, or 0 when the key may try. */
  retryAfter(key: string, now = Date.now()): number {
    const h = this.hits.get(key)
    if (!h || h.until <= now) return 0
    return h.count >= this.max ? Math.ceil((h.until - now) / 1000) : 0
  }

  fail(key: string, now = Date.now()) {
    if (this.hits.size > 10_000) for (const [k, h] of this.hits) if (h.until <= now) this.hits.delete(k)
    const h = this.hits.get(key)
    if (h && h.until > now) h.count++
    else this.hits.set(key, { count: 1, until: now + this.windowMs })
  }

  reset(key: string) {
    this.hits.delete(key)
  }
}
