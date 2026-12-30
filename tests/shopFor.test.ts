import { beforeEach, describe, expect, it, vi } from 'vitest'

const grocy = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock('../src/lib/api.ts', () => ({ grocy, where: (...q: string[]) => `?${q.join('&')}` }))

import { shopFor } from '../src/lib/shopFor.ts'

const row = (recipe_pos_id: number, product_id: number, recipe_amount: number) =>
  ({ recipe_pos_id, product_id, recipe_amount, stock_amount: 0, only_check_single_unit_in_stock: 0 as const })
const unit = () => 7

beforeEach(() => {
  grocy.get.mockReset()
  grocy.post.mockReset().mockResolvedValue({})
})

/** Answers the reads shopFor makes: the recipe positions, the stock and the shopping list. */
function answer(list: object[], stock: object[] = []) {
  grocy.get.mockImplementation(async (path: string) => {
    if (path.startsWith('/objects/recipes_pos?')) return []
    if (path === '/stock') return stock
    if (path === '/objects/shopping_list') return list
    throw new Error(`unexpected ${path}`)
  })
}

describe('shared shopping', () => {
  it('adds each need to the chosen list, in stock units', async () => {
    answer([])
    const added = await shopFor({ listId: 4, rows: [row(1, 7, 3)], products: [{ productId: 8, amount: 2 }], stockUnit: unit })
    expect(added).toBe(2)
    expect(grocy.post).toHaveBeenCalledWith('/stock/shoppinglist/add-product', { product_id: 7, list_id: 4, product_amount: 3, qu_id: 7, note: null })
    expect(grocy.post).toHaveBeenCalledWith('/stock/shoppinglist/add-product', { product_id: 8, list_id: 4, product_amount: 2, qu_id: 7, note: null })
  })

  it('passes back the note of an item already on that list', async () => {
    answer([{ id: 1, product_id: 7, note: 'the organic one', amount: 1, shopping_list_id: 4 }])
    await shopFor({ listId: 4, rows: [row(1, 7, 3)], products: [], stockUnit: unit })
    expect(grocy.post).toHaveBeenCalledWith('/stock/shoppinglist/add-product', expect.objectContaining({ list_id: 4, note: 'the organic one' }))
  })

  it('counts an item on another list as listed, so it is not added twice', async () => {
    answer([{ id: 1, product_id: 7, note: 'elsewhere', amount: 5, shopping_list_id: 1 }])
    const added = await shopFor({ listId: 4, rows: [row(1, 7, 3)], products: [], stockUnit: unit })
    expect(added).toBe(0)
    expect(grocy.post).not.toHaveBeenCalled()
  })

  it('does not copy the note of an item on another list', async () => {
    answer([{ id: 1, product_id: 7, note: 'elsewhere', amount: 1, shopping_list_id: 1 }])
    await shopFor({ listId: 4, rows: [row(1, 7, 3)], products: [], stockUnit: unit })
    expect(grocy.post).toHaveBeenCalledWith('/stock/shoppinglist/add-product', { product_id: 7, list_id: 4, product_amount: 2, qu_id: 7, note: null })
  })

  it('adds nothing when the list already covers it', async () => {
    answer([{ id: 1, product_id: 7, note: null, amount: 3, shopping_list_id: 4 }])
    expect(await shopFor({ listId: 4, rows: [row(1, 7, 3)], products: [], stockUnit: unit })).toBe(0)
    expect(grocy.post).not.toHaveBeenCalled()
  })
})
