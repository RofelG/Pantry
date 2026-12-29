import { describe, expect, it } from 'vitest'
import { mealNeeds, type MealNeedsInput } from '../src/lib/mealNeeds.ts'

const row = (recipe_pos_id: number, product_id: number, recipe_amount: number, stock_amount = 0, only: 0 | 1 = 0) =>
  ({ recipe_pos_id, product_id, recipe_amount, stock_amount, only_check_single_unit_in_stock: only })
const run = (input: Partial<MealNeedsInput>) =>
  mealNeeds({ rows: [], unchecked: new Set(), products: [], stock: new Map(), list: [], ...input })

describe('mealNeeds', () => {
  it('adds up an ingredient shared by two days', () => {
    expect(run({ rows: [row(1, 7, 2, 1), row(2, 7, 3, 1)], products: [{ productId: 7, amount: 1 }] })).toEqual([{ productId: 7, amount: 5 }])
  })
  it('subtracts what is already on a list', () => {
    expect(run({ rows: [row(1, 7, 5)], list: [{ product_id: 7, amount: 2 }, { product_id: 7, amount: 1 }] })).toEqual([{ productId: 7, amount: 2 }])
  })
  it('buys nothing when there is enough stock', () => {
    expect(run({ rows: [row(1, 7, 2, 4), row(2, 7, 2, 4)], products: [{ productId: 8, amount: 1 }], stock: new Map([[8, 1]]) })).toEqual([])
  })
  it('asks for one unit at most for single unit checks', () => {
    expect(run({ rows: [row(1, 7, 20, 0, 1), row(2, 7, 20, 0, 1), row(3, 8, 20, 0.5, 1)] })).toEqual([{ productId: 7, amount: 1 }])
  })
  it('skips ingredients that are not checked', () => {
    expect(run({ rows: [row(1, 7, 2)], unchecked: new Set([1]) })).toEqual([])
  })
})
