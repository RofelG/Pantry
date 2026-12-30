import { describe, expect, it } from 'vitest'
import { pickList } from '../src/lib/shopping.ts'

const lists = [{ id: 1 }, { id: 4 }]

describe('which list a shopping button adds to', () => {
  it('keeps the saved list while it exists', () => expect(pickList(lists, 4)).toBe(4))
  it('falls back to the first list when the saved one was deleted', () => expect(pickList(lists, 9)).toBe(1))
  it('falls back to the first list when nothing is saved', () => expect(pickList(lists, null)).toBe(1))
  it('uses the saved choice until the lists load', () => {
    expect(pickList(undefined, 4)).toBe(4)
    expect(pickList(undefined, null)).toBe(1)
  })
})
