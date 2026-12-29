import { describe, expect, it } from 'vitest'
import { addMonths, formatShortMonth, formatYears, startYear, zoomCells, zoomKey } from '../src/lib/dates.ts'

describe('moving by months', () => {
  it('stops at the end of a shorter month', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28')
    expect(addMonths('2028-02-29', 12)).toBe('2029-02-28')
  })
})

describe('zoomed-out calendar', () => {
  it('finds the start of a decade and a century', () => {
    expect(startYear('2029-12-31', 10)).toBe(2020)
    expect(startYear('2030-01-01', 10)).toBe(2030)
    expect(formatYears('2026-12-29', 100)).toBe('2000 – 2099')
  })
  it('offers the twelve months of the year', () => {
    const months = zoomCells('2026-01-31', 'months')
    expect(months).toHaveLength(12)
    expect(months.slice(0, 2)).toEqual(['2026-01-31', '2026-02-28'])
    expect(months[11]).toBe('2026-12-31')
  })
  it('offers the years of the decade, keeping the month', () => {
    const years = zoomCells('2028-02-29', 'years')
    expect([years[0], years[8], years[9]]).toEqual(['2020-02-29', '2028-02-29', '2029-02-28'])
  })
  it('offers the decades of the century', () => {
    const decades = zoomCells('2026-12-29', 'decades')
    expect(decades).toHaveLength(10)
    expect([decades[0], decades[2], decades[9]]).toEqual(['2006-12-29', '2026-12-29', '2096-12-29'])
  })
  it('tells whether two dates share a cell', () => {
    expect(zoomKey('2026-12-01', 'months')).toBe(zoomKey('2026-12-31', 'months'))
    expect(zoomKey('2026-12-01', 'years')).not.toBe(zoomKey('2027-12-01', 'years'))
    expect(zoomKey('2020-01-01', 'decades')).toBe(zoomKey('2029-12-31', 'decades'))
  })
  it('names months briefly', () => expect(formatShortMonth('2026-09-15').length).toBeLessThan(6))
})
