import { describe, expect, it } from 'vitest'
import { matchPlace } from '../src/lib/places.ts'

const places = [
  { id: 1, name: 'Fridge', active: 1 as const },
  { id: 2, name: 'Garage freezer', active: 0 as const },
]

describe('matching a typed place name', () => {
  it('a new name is new', () => {
    expect(matchPlace('Pantry', places)).toEqual({ kind: 'new' })
  })
  it('ignores case and surrounding spaces', () => {
    expect(matchPlace('  fRIDGE ', places)).toEqual({ kind: 'active', id: 1 })
  })
  it('a hidden place is reported as hidden, not as new', () => {
    expect(matchPlace('garage freezer', places)).toEqual({ kind: 'hidden', id: 2 })
  })
  it('an empty name matches nothing', () => {
    expect(matchPlace('   ', places)).toEqual({ kind: 'new' })
  })
})
