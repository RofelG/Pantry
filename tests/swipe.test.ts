import { describe, expect, it } from 'vitest'
import { clampOffset, directionLock, releaseAction, REVEAL } from '../src/lib/swipe.ts'

describe('direction lock', () => {
  it('stays undecided for small movement, so a tap is still a tap', () => {
    expect(directionLock(4, 3)).toBe('pending')
    expect(directionLock(0, -9)).toBe('pending')
  })
  it('locks horizontal only when clearly sideways', () => {
    expect(directionLock(-20, 5)).toBe('horizontal')
    expect(directionLock(30, -10)).toBe('horizontal')
  })
  it('locks vertical for a drift that is not clearly sideways', () => {
    expect(directionLock(10, 8)).toBe('vertical')
    expect(directionLock(12, 30)).toBe('vertical')
  })
})

describe('clamping', () => {
  it('keeps the offset between rest and the far edge', () => {
    expect(clampOffset(-15, 288)).toBe(0)
    expect(clampOffset(120, 288)).toBe(120)
    expect(clampOffset(400, 288)).toBe(288)
  })
})

describe('release', () => {
  const W = 288
  it('opens the confirmation at 60% of the row or more', () => {
    expect(releaseAction(0.6 * W, 0, W)).toBe('delete')
    expect(releaseAction(W, REVEAL, W)).toBe('delete')
  })
  it('rests revealed from half the button width', () => {
    expect(releaseAction(48, 0, W)).toBe('reveal')
    expect(releaseAction(100, REVEAL, W)).toBe('reveal')
  })
  it('closes a short pull', () => {
    expect(releaseAction(40, 0, W)).toBe('close')
    expect(releaseAction(0, 0, W)).toBe('close')
  })
  it('a right swipe from revealed closes it, even past half', () => {
    expect(releaseAction(60, REVEAL, W)).toBe('close')
  })
  it('dragging back under 60% cancels the delete', () => {
    expect(releaseAction(150, 0, W) === 'delete').toBe(false)
  })
})
