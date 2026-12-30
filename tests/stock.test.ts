import { describe, expect, it } from 'vitest'
import { NEVER } from '../src/lib/dates.ts'
import { addAmount, barcodeVariants, consumeBody, countAmount, defaultDueDate, deleteBody, deleteTargets, describeLog, inPlace, periodRange, printedBarcode, snap, spendTotals, unitPrice, usedUp } from '../src/lib/stock.ts'

const jar = { enable_tare_weight_handling: 1 as const, tare_weight: 200 }
const box = { enable_tare_weight_handling: 0 as const, tare_weight: 0 }

describe('used up products', () => {
  const products = [{ id: 1, active: 1 as const }, { id: 2, active: 1 as const }, { id: 3, active: 0 as const }, { id: 4 }]
  it('are the active products that /stock does not list', () => {
    expect(usedUp(products, [{ product_id: 2 }])).toEqual([{ id: 1, active: 1 }, { id: 4 }])
  })
  it('lists nothing when every product is in stock', () => {
    expect(usedUp(products, [{ product_id: 1 }, { product_id: 2 }, { product_id: 4 }])).toEqual([])
  })
})

describe('place of a product', () => {
  const milk = { id: 10, location_id: 1 }
  const stock = [
    { id: 0, product_id: 10, location_id: 2, location_name: 'Freezer' },
    { id: 0, product_id: 11, location_id: 3, location_name: 'Pantry' },
  ]
  it('follows where the stock is, not the usual place', () => {
    expect(inPlace(milk, [], 2, stock)).toBe(true)
    expect(inPlace(milk, [], 1, stock)).toBe(false)
  })
  it('counts the stock of sub products for the parent', () => {
    expect(inPlace(milk, [11], 3, stock)).toBe(true)
  })
  it('falls back to the usual place with no stock anywhere', () => {
    expect(inPlace({ id: 12, location_id: 4 }, [], 4, stock)).toBe(true)
    expect(inPlace({ id: 12, location_id: 4 }, [], 2, stock)).toBe(false)
  })
  it('falls back to the usual place until the locations load', () => {
    expect(inPlace(milk, [], 1, undefined)).toBe(true)
    expect(inPlace(milk, [], 2, undefined)).toBe(false)
  })
})

describe('default date', () => {
  const p = { default_best_before_days: 7, default_best_before_days_after_freezing: 90 }
  it('counts from today', () => expect(defaultDueDate(p, false, '2026-12-29')).toBe('2027-01-05'))
  it('uses the freezer setting in a freezer', () => expect(defaultDueDate(p, true, '2026-12-29')).toBe('2027-03-29'))
  it('keeps the normal default without a freezer setting', () =>
    expect(defaultDueDate({ ...p, default_best_before_days_after_freezing: 0 }, true, '2026-12-29')).toBe('2027-01-05'))
  it('handles never and ask', () => {
    expect(defaultDueDate({ ...p, default_best_before_days: -1 }, false, '2026-12-29')).toBe(NEVER)
    expect(defaultDueDate({ ...p, default_best_before_days: 0 }, false, '2026-12-29')).toBeNull()
  })
})

describe('amounts', () => {
  it('sends the gross weight for weighed products', () => {
    expect(addAmount(jar, 300, 500)).toBe(1000)
    expect(countAmount(jar, 700)).toBe(900)
    expect(consumeBody(jar, 100)).toMatchObject({ amount: 100, exact_amount: true })
  })
  it('leaves other products alone', () => {
    expect(addAmount(box, 3, 5)).toBe(3)
    expect(countAmount(box, 3)).toBe(3)
    expect(consumeBody(box, 1)).not.toHaveProperty('exact_amount')
  })
  it('turns a total price into a price per stock unit', () => {
    expect(unitPrice(6, 20)).toBe(0.3)
    expect(unitPrice(6, 0)).toBeUndefined()
    expect(unitPrice(NaN, 2)).toBeUndefined()
  })
  it('snaps unit rounding to what is there', () => {
    expect(snap(2.9999, 3)).toBe(3)
    expect(snap(2, 3)).toBe(2)
  })
})

describe('spending', () => {
  it('covers whole periods', () => {
    expect(periodRange('month', '2026-03-15')).toEqual(['2026-03-01', '2026-03-15'])
    expect(periodRange('last', '2026-03-15')).toEqual(['2026-02-01', '2026-02-28'])
    expect(periodRange('quarter', '2026-03-15')).toEqual(['2025-12-15', '2026-03-15'])
  })
  it('totals and ranks, ignoring rows without a price', () => {
    const rows = [{ product_id: 1, amount: 2, price: 3 }, { product_id: 2, amount: 10, price: 1 }, { product_id: 1, amount: 1, price: null }]
    expect(spendTotals(rows, (r) => String(r.product_id))).toEqual({ total: 16, parts: [['2', 10], ['1', 6]] })
  })
})

it('knows both ways a UPC-A is read', () => {
  expect(barcodeVariants('036000291452')).toEqual(['036000291452', '0036000291452'])
  expect(barcodeVariants('0036000291452')).toEqual(['0036000291452', '036000291452'])
  expect(barcodeVariants('4006381333931')).toEqual(['4006381333931'])
  expect(barcodeVariants('grcy:p:1')).toEqual(['grcy:p:1'])
  expect(printedBarcode('0036000291452')).toBe('036000291452')
  expect(printedBarcode('4006381333931')).toBe('4006381333931')
})

it('words the journal plainly', () => {
  expect(describeLog({ transaction_type: 'consume', amount: -2, spoiled: 0 }, 'Eggs', '2 Pieces')).toBe('Used 2 Pieces of Eggs')
  expect(describeLog({ transaction_type: 'consume', amount: -1, spoiled: 1 }, 'Milk', '1 Bottle')).toBe('Threw away 1 Bottle of Milk')
})

describe('delete all stock', () => {
  it('sets the amount to zero, so nothing is booked as used', () => {
    expect(deleteBody({ enable_tare_weight_handling: 0, tare_weight: 0 })).toEqual({ new_amount: 0 })
  })
  it('sets a weighed product to its empty container, as a stock count does', () => {
    expect(deleteBody({ enable_tare_weight_handling: 1, tare_weight: 350 })).toEqual({ new_amount: 350 })
  })
})

describe('delete targets', () => {
  const line = (id: number, amount: number, parent: number | null = null, tare = 0) =>
    ({ amount, product: { id, parent_product_id: parent, enable_tare_weight_handling: (tare ? 1 : 0) as 0 | 1, tare_weight: tare } })
  it('a plain product is its own target', () => {
    expect(deleteTargets([line(1, 3)], 1).map((r) => r.product.id)).toEqual([1])
  })
  it('a parent with stock only in sub products is emptied through the sub products', () => {
    const rows = [line(1, 0), line(2, 4, 1)]
    expect(deleteTargets(rows, 1).map((r) => r.product.id)).toEqual([2])
  })
  it('a parent with its own and sub product stock empties both, the parent first', () => {
    const rows = [line(2, 4, 1), line(1, 2)]
    expect(deleteTargets(rows, 1).map((r) => r.product.id)).toEqual([1, 2])
  })
  it('a product with zero own amount is skipped', () => {
    expect(deleteTargets([line(1, 0), line(2, 0, 1)], 1)).toEqual([])
  })
  it('a weighed sub product is set to its own empty container', () => {
    const [child] = deleteTargets([line(2, 500, 1, 350)], 1)
    expect(deleteBody(child.product)).toEqual({ new_amount: 350 })
  })
  it('ignores unrelated products', () => {
    expect(deleteTargets([line(1, 2), line(5, 9, 4)], 1).map((r) => r.product.id)).toEqual([1])
  })
})
