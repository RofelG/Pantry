import { describe, expect, it } from 'vitest'
import { directionLock, dragOffset, labelAtEdge, restOffset, REVEAL, snapTo } from '../src/lib/swipe.ts'

const W = 288 // midway between short and full is (96 + 288) / 2 = 192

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

describe('rest points', () => {
  it('closed, short and full map to 0, 96 and the row width', () => {
    expect([restOffset('closed', W), restOffset('short', W), restOffset('full', W)]).toEqual([0, REVEAL, W])
  })
})

describe('following the finger', () => {
  it('starts exactly where the content rests, so there is no jump', () => {
    expect(dragOffset(96, 0, W)).toBe(96)
  })
  it('moves one to one with the finger, leftwards adding to the offset', () => {
    expect(dragOffset(0, -50, W)).toBe(50)
    expect(dragOffset(96, 30, W)).toBe(66)
  })
  it('stops at the row width', () => {
    expect(dragOffset(0, -400, W)).toBe(W)
  })
  it('gives small resistance when pulled right past closed', () => {
    expect(dragOffset(0, 40, W)).toBe(-10)
  })
})

describe('snapping on release, by distance only', () => {
  it('closed up to 48 px, then short', () => {
    expect(snapTo(47.9, W)).toBe('closed')
    expect(snapTo(48, W)).toBe('short')
  })
  it('short up to the halfway point to full, then full', () => {
    expect(snapTo(191.9, W)).toBe('short')
    expect(snapTo(192, W)).toBe('full')
  })
  it('a release that falls back short of half returns to closed', () => {
    expect(snapTo(20, W)).toBe('closed')
  })
  it('a right swipe from short that falls below half returns to closed', () => {
    expect(snapTo(40, W)).toBe('closed')
  })
  it('negative (pulled right past closed) settles to closed', () => {
    expect(snapTo(-5, W)).toBe('closed')
  })
})

describe('label position', () => {
  it('stays in the button slot until the full threshold', () => {
    expect(labelAtEdge(191, W)).toBe(false)
    expect(labelAtEdge(192, W)).toBe(true)
  })
})
