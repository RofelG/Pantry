import { addDays, addMonths, NEVER } from './dates.ts'
import type { LogRow, Product, StockLocation } from './types.ts'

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

/**
 * Deleting all stock sets the amount to zero through Grocy's inventory, which books a correction. It is not
 * counted as used or spoiled. A weighed product is set to its empty container, as in a stock count.
 */
export const deleteBody = (p: Tare) => ({ new_amount: countAmount(p, 0) })

export interface StockLine { amount: number; product: Pick<Product, 'id' | 'parent_product_id'> }
/**
 * The stock rows that "delete all" must empty, the product asked about first. Grocy keeps a parent's own stock and
 * each sub product's stock apart, and refuses to set a parent to zero while its sub products hold stock, so every
 * product that holds stock of its own is emptied separately. `amount` is the product's own stock, not the total.
 */
export function deleteTargets<T extends StockLine>(rows: T[], id: number): T[] {
  return rows
    .filter((r) => r.amount > 0 && (r.product.id === id || r.product.parent_product_id === id))
    .sort((a, b) => Number(b.product.id === id) - Number(a.product.id === id))
}

/**
 * Grocy's /stock leaves a product out once nothing is left, so used-up products are the active ones it does not list.
 * A parent whose sub products hold stock is listed, so it is not used up.
 */
export function usedUp<T extends Pick<Product, 'id' | 'active'>>(products: Iterable<T>, stock: { product_id: number }[]): T[] {
  const inStock = new Set(stock.map((r) => r.product_id))
  return [...products].filter((p) => p.active !== 0 && !inStock.has(p.id))
}

/**
 * Whether a product is in a place. Its stock counts wherever it is, and so does its sub products' stock, since the
 * parent is what the list shows. A product with no stock anywhere is filed under its usual place, and so is any
 * product while the locations have not loaded.
 */
export function inPlace(product: Pick<Product, 'id' | 'location_id'>, subIds: number[], place: number, stock: StockLocation[] | undefined): boolean {
  const own = stock?.filter((r) => r.product_id === product.id || subIds.includes(r.product_id)) ?? []
  if (!own.length) return product.location_id === place
  return own.some((r) => r.location_id === place)
}

const upcACheck = (eleven: string) => {
  let odd = 0
  let even = 0
  for (let i = 0; i < 11; i++) {
    if (i % 2 === 0) odd += Number(eleven[i])
    else even += Number(eleven[i])
  }
  return String((10 - ((odd * 3 + even) % 10)) % 10)
}

/** A small UPC-E code printed on the package expands to a 12 digit UPC-A code. Null when the code is not UPC-E. */
export function expandUpcE(code: string): string | null {
  if (!/^[01]\d{7}$/.test(code)) return null
  const [n, a, b, c, d, e, f, g] = code
  const body = f <= '2' ? `${a}${b}${f}0000${c}${d}${e}`
    : f === '3' ? `${a}${b}${c}00000${d}${e}`
      : f === '4' ? `${a}${b}${c}${d}00000${e}`
        : `${a}${b}${c}${d}${e}0000${f}`
  const twelve = `${n}${body}${g}`
  return upcACheck(twelve.slice(0, 11)) === g ? twelve : null
}

/**
 * Every eight digit form that stands for a 12 digit UPC-A code. Usually one; a few codes can be printed two ways,
 * and a lookup must try them all. Empty when UPC-E cannot represent the code.
 */
export function upcEForms(twelve: string): string[] {
  if (!/^[01]\d{11}$/.test(twelve) || upcACheck(twelve.slice(0, 11)) !== twelve[11]) return []
  const [n, a1, a2, a3, a4, a5, b1, b2, b3, b4, b5, g] = twelve
  const forms: string[] = []
  if (a4 === '0' && a5 === '0' && b1 === '0' && b2 === '0' && a3 <= '2') forms.push(`${n}${a1}${a2}${b3}${b4}${b5}${a3}${g}`)
  if (a4 === '0' && a5 === '0' && b1 === '0' && b2 === '0' && b3 === '0') forms.push(`${n}${a1}${a2}${a3}${b4}${b5}3${g}`)
  if (a5 === '0' && b1 === '0' && b2 === '0' && b3 === '0' && b4 === '0') forms.push(`${n}${a1}${a2}${a3}${a4}${b5}4${g}`)
  if (b1 === '0' && b2 === '0' && b3 === '0' && b4 === '0' && b5 >= '5') forms.push(`${n}${a1}${a2}${a3}${a4}${a5}${b5}${g}`)
  return forms
}

/** The first printed eight digit form of a 12 digit UPC-A code, or null. */
export const compressUpcA = (twelve: string): string | null => upcEForms(twelve)[0] ?? null

/** Some readers report a small UPC-E code expanded to 12 or 13 digits, but the package prints the eight digits. */
export function readerBarcode(value: string, format?: string): string {
  if (format !== 'upc_e') return value
  const twelve = value.length === 13 && value.startsWith('0') ? value.slice(1) : value
  return compressUpcA(twelve) ?? value
}

/**
 * Codes to try in Grocy, most likely first. A UPC-A code is 12 digits, but some readers report it with a leading
 * zero, and a UPC-E code is printed in 8. Grocy may hold any of these forms.
 */
export function barcodeVariants(code: string): string[] {
  const out = [code]
  const add = (c: string | null) => {
    if (c && !out.includes(c)) out.push(c)
  }
  if (/^\d{8}$/.test(code)) {
    const twelve = expandUpcE(code)
    if (twelve) {
      add(twelve)
      add(`0${twelve}`)
      upcEForms(twelve).forEach(add)
    }
    return out
  }
  if (/^\d{12}$/.test(code) || /^0\d{12}$/.test(code)) {
    const twelve = code.length === 12 ? code : code.slice(1)
    add(twelve)
    add(`0${twelve}`)
    upcEForms(twelve).forEach(add)
  }
  return out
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
