import { describe, expect, it } from 'vitest'
import { isFullSwipe } from '../src/lib/swipe.ts'

describe('full swipe', () => {
  // A 288 px row, with a 96 px button revealed: the midway point is 192 px.
  it('a row at rest or with the button revealed is not a full swipe', () => {
    expect(isFullSwipe(0, 96, 288)).toBe(false)
    expect(isFullSwipe(96, 96, 288)).toBe(false)
  })
  it('just short of the midway point is not a full swipe', () => {
    expect(isFullSwipe(191, 96, 288)).toBe(false)
  })
  it('at or past the midway point is a full swipe', () => {
    expect(isFullSwipe(192, 96, 288)).toBe(true)
    expect(isFullSwipe(288, 96, 288)).toBe(true)
  })
  it('does nothing when there is nothing to reveal beyond the button', () => {
    expect(isFullSwipe(96, 96, 96)).toBe(false)
  })
})
