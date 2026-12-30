import { describe, expect, it } from 'vitest'
import { isAllowed } from '../server/allowlist.ts'
import { Limiter } from '../server/limiter.ts'
import { buildDigest, isDue, type DigestPrefs } from '../server/digest.ts'

describe('proxy allowlist', () => {
  it.each([
    ['GET', '/stock'], ['GET', '/objects/products/12'], ['POST', '/stock/products/3/consume'],
    ['GET', '/stock/products/by-barcode/ABC%2012'], ['GET', '/files/productpictures/Y29va2llcy5qcGc%3D'],
    ['PUT', '/stock/entry/9'], ['GET', '/objects/recipes/-96'],
    ['GET', '/objects/stock_current_locations'],
    ['POST', '/recipes/4/consume'], ['POST', '/stock/shoppinglist/add-product'],
  ])('allows %s %s', (m, p) => expect(isAllowed(m, p)).toBe(true))

  it.each([
    ['GET', '/objects/api_keys'], ['POST', '/objects/api_keys'], ['GET', '/objects/sessions'], ['GET', '/system/config'],
    ['POST', '/users'], ['DELETE', '/users/1'], ['PUT', '/user/settings/x'], ['DELETE', '/stock'],
    ['GET', '/objects/products/../api_keys'], ['GET', '/stock/products/by-barcode/..%2F..%2Fusers'],
    ['GET', '/stock/products/by-barcode/%2e%2e'], ['GET', '/files/productpictures/..%2F..%2Fgrocy.db'],
    ['GET', '/stock/products/by-barcode/a%2Fb'], ['GET', '/stock/products/by-barcode/%ZZ'], ['GET', '/stock\\x'],
    ['POST', '/objects/stock_log'],
    ['POST', '/objects/stock_current_locations'], ['PUT', '/objects/stock_current_locations/1'],
    ['DELETE', '/objects/stock_current_locations/1'],
    ['POST', '/recipes/4/add-not-fulfilled-products-to-shoppinglist'],
  ])('refuses %s %s', (m, p) => expect(isAllowed(m, p)).toBe(false))
})

describe('sign-in limiter', () => {
  it('blocks after the limit and recovers after the window', () => {
    const l = new Limiter(2, 1000)
    l.fail('a', 0); expect(l.retryAfter('a', 1)).toBe(0)
    l.fail('a', 1); expect(l.retryAfter('a', 2)).toBe(1)
    expect(l.retryAfter('b', 2)).toBe(0)
    expect(l.retryAfter('a', 1001)).toBe(0)
  })
})

describe('daily reminder', () => {
  const prefs: DigestPrefs = { time: '08:00', timezone: 'America/Toronto', expiry: true, missing: false, chores: true, tasks: true, batteries: true }
  const none = { expired: [], dueSoon: [], missing: [], chores: [], tasks: [], batteries: [] }
  it('stays silent when nothing is due or the topic is off', () => {
    expect(buildDigest(none, prefs)).toBeNull()
    expect(buildDigest({ ...none, missing: ['Milk'] }, prefs)).toBeNull()
  })
  it('summarises long lists', () => {
    expect(buildDigest({ ...none, dueSoon: ['A', 'B', 'C', 'D', 'E'] }, prefs))
      .toEqual({ title: '5 items need using', body: 'Use soon: A, B, C and 2 more' })
  })
  it('uses the device timezone and fires once a day', () => {
    const at = (iso: string) => new Date(iso)
    expect(isDue(prefs, undefined, at('2026-12-29T12:59:00Z'))).toBe(false)
    expect(isDue(prefs, undefined, at('2026-12-29T13:00:00Z'))).toBe(true)
    expect(isDue(prefs, '2026-12-29', at('2026-12-29T20:00:00Z'))).toBe(false)
    expect(isDue(prefs, '2026-12-29', at('2026-12-30T13:00:00Z'))).toBe(true)
  })
})
