import { addDays, addMonths, NEVER } from './dates.ts'
import type { LogRow, Product } from './types.ts'

export const round = (n: number) => Math.round(n * 10_000) / 10_000

/** Unit rounding (a third of a pack) must not leave a crumb behind or ask for more than there is. */
export const snap = (amount: number, max: number) => (Math.abs(amount - max) < 0.005 ? max : amount)

export const isTare = (p: Pick<Product, 'enable_tare_weight_handling'>) => p.enable_tare_weight_handling === 1

type Shelf = Pick<Product, 'default_best_before_days' | 'default_best_before_days_after_freezing'>
/** The date to suggest when adding. Null means there is no default, so the person must choose. */
export function defaultDueDate(p: Shelf, freezer: boolean, from: string): string | null {
  const frozen = p.default_best_before_days_after_freezing
  const days = freezer && (frozen > 0 || frozen === -1) ? frozen : p.default_best_before_days
  if (days === -1) return NEVER
  return days > 0 ? addDays(from, days) : null
}

/** Prices are stored per stock unit. */
export const unitPrice = (total: number, stockAmount: number) =>
  total >= 0 && stockAmount > 0 ? round(total / stockAmount) : undefined

type Tare = Pick<Product, 'enable_tare_weight_handling' | 'tare_weight'>
/** Grocy wants the scale reading (container and what is already in it) when adding to a weighed product. */
export const addAmount = (p: Tare, net: number, inStock: number) => (isTare(p) ? round(net + p.tare_weight + inStock) : net)
export const countAmount = (p: Tare, net: number) => (isTare(p) ? round(net + p.tare_weight) : net)

export function consumeBody(p: Tare, amount: number, opts: { spoiled?: boolean; entry?: string } = {}) {
  return {
    amount, spoiled: !!opts.spoiled, transaction_type: 'consume', allow_subproduct_substitution: true,
    ...(opts.entry && { stock_entry_id: opts.entry }), ...(isTare(p) && { exact_amount: true }),
  }
}

/** A UPC-A code is 12 digits, but some readers report it as 13 with a leading zero. */
export function barcodeVariants(code: string): string[] {
  if (/^\d{12}$/.test(code)) return [code, `0${code}`]
  return /^0\d{12}$/.test(code) ? [code, code.slice(1)] : [code]
}
/** The form printed on the package, which is what gets saved. */
export const printedBarcode = (code: string) => (/^0\d{12}$/.test(code) ? code.slice(1) : code)

export type Period = 'month' | 'last' | 'quarter' | 'year'
export function periodRange(period: Period, today: string): [string, string] {
  const first = `${today.slice(0, 7)}-01`
  if (period === 'month') return [first, today]
  if (period === 'last') return [addMonths(first, -1), addDays(first, -1)]
  return [addMonths(today, period === 'quarter' ? -3 : -12), today]
}

export function spendTotals(rows: Pick<LogRow, 'amount' | 'price' | 'product_id'>[], key: (row: { product_id: number }, index: number) => string) {
  const totals = new Map<string, number>()
  let total = 0
  rows.forEach((r, i) => {
    const cost = r.amount * (r.price ?? 0)
    if (!cost) return
    total += cost
    const k = key(r, i)
    totals.set(k, (totals.get(k) ?? 0) + cost)
  })
  return { total, parts: [...totals].sort((a, b) => b[1] - a[1]) }
}

export function describeLog(row: Pick<LogRow, 'transaction_type' | 'amount' | 'spoiled'>, name: string, amount: string, place?: string): string {
  const what = `${amount} of ${name}`
  switch (row.transaction_type) {
    case 'purchase': return `Added ${what}`
    case 'consume': return `${row.spoiled ? 'Threw away' : 'Used'} ${what}`
    case 'inventory-correction': return `Corrected ${name}: ${row.amount < 0 ? '−' : '+'}${amount}`
    case 'product-opened': return `Opened ${what}`
    case 'transfer_from': return `Moved ${what}${place ? ` out of ${place}` : ''}`
    case 'transfer_to': return `Moved ${what}${place ? ` into ${place}` : ''}`
    case 'self-production': return `Made ${what}`
    case 'stock-edit-new': return `Edited ${name}: now ${amount}`
    default: return `Changed ${what}`
  }
}
