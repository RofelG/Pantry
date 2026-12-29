import type { Bit, RecipePosResolved, ShoppingItem } from './types.ts'

export interface MealNeedsInput {
  /** Resolved ingredients of every planned recipe meal; amounts are in stock units. */
  rows: (Pick<RecipePosResolved, 'recipe_pos_id' | 'product_id' | 'recipe_amount' | 'stock_amount'> & { only_check_single_unit_in_stock: Bit })[]
  /** Ingredient ids that are never checked against stock. */
  unchecked: Set<number>
  products: { productId: number; amount: number }[]
  stock: Map<number, number>
  list: Pick<ShoppingItem, 'product_id' | 'amount'>[]
}

/** What to buy so that all the meals together can be made, in stock units. */
export function mealNeeds({ rows, unchecked, products, stock, list }: MealNeedsInput) {
  const total = new Map<number, number>()
  const single = new Set<number>()
  const have = new Map(stock)
  const add = (id: number, n: number) => total.set(id, (total.get(id) ?? 0) + n)
  for (const r of rows) {
    if (unchecked.has(r.recipe_pos_id)) continue
    // Includes the stock of sub products, which the plain stock figure of a parent may not.
    have.set(r.product_id, r.stock_amount)
    if (r.only_check_single_unit_in_stock) single.add(r.product_id)
    else add(r.product_id, r.recipe_amount)
  }
  for (const p of products) add(p.productId, p.amount)

  const listed = new Map<number, number>()
  for (const i of list) if (i.product_id) listed.set(i.product_id, (listed.get(i.product_id) ?? 0) + i.amount)

  return [...new Set([...total.keys(), ...single])].flatMap((productId) => {
    const available = (have.get(productId) ?? 0) + (listed.get(productId) ?? 0)
    const wanted = total.get(productId)
    const missing = wanted === undefined ? (available > 0 ? 0 : 1) : Math.round((wanted - available) * 1e6) / 1e6
    return missing > 0 ? [{ productId, amount: missing }] : []
  })
}
