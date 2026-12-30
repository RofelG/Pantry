import { grocy, where } from './api.ts'
import { mealNeeds, type MealNeedsInput } from './mealNeeds.ts'
import type { RecipePos, ShoppingItem, StockRow } from './types.ts'

export interface ShopFor {
  listId: number
  /** Resolved ingredients of the recipes, amounts in stock units. */
  rows: MealNeedsInput['rows']
  /** Products planned on their own, such as a meal that is a single product. */
  products: { productId: number; amount: number }[]
  stockUnit: (productId: number) => number | undefined
}

/**
 * Adds what the recipes and products need beyond stock and every shopping list, in stock units, to the chosen list. Grocy's own recipe
 * endpoint always uses the first list, so the needs are worked out here. Resolves to the number of products added.
 */
export async function shopFor({ listId, rows, products, stockUnit }: ShopFor): Promise<number> {
  const ids = [...new Set(rows.map((r) => r.recipe_pos_id))]
  const positions = ids.length ? await grocy.get<RecipePos[]>(`/objects/recipes_pos${where(`id§^(${ids.join('|')})$`)}`) : []
  const [stock, list] = await Promise.all([grocy.get<StockRow[]>('/stock'), grocy.get<ShoppingItem[]>('/objects/shopping_list')])
  const onList = list.filter((i) => i.shopping_list_id === listId)
  const needs = mealNeeds({
    rows,
    unchecked: new Set(positions.filter((p) => p.not_check_stock_fulfillment).map((p) => p.id)),
    products,
    stock: new Map(stock.map((s) => [s.product_id, s.amount_aggregated])),
    // Something already on another list is not added again.
    list,
  })
  for (const n of needs) {
    // Grocy overwrites the note of an item that is already on the list, so the existing one is passed back.
    const note = onList.find((i) => i.product_id === n.productId)?.note ?? null
    await grocy.post('/stock/shoppinglist/add-product', { product_id: n.productId, list_id: listId, product_amount: n.amount, qu_id: stockUnit(n.productId), note })
  }
  return needs.length
}
