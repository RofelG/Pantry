import { describe, expect, it } from 'vitest'
import { barcodeVariants, expandUpcE, readerBarcode, upcEForms } from '../src/lib/stock.ts'

// The UPC-A check digit, worked out here rather than taken from the code under test.
const check = (eleven: string) => {
  let sum = 0
  for (let i = 0; i < 11; i++) sum += Number(eleven[i]) * (i % 2 === 0 ? 3 : 1)
  return String((10 - (sum % 10)) % 10)
}

// Each case: the six digits printed in the small code, and the UPC-A they stand for (number system, manufacturer, item).
const cases = [
  { name: 'last digit 0', printed: '496340', n: '0', mfr: '49000', item: '00634' },
  { name: 'last digit 1', printed: '127891', n: '0', mfr: '12100', item: '00789' },
  { name: 'last digit 2', printed: '335672', n: '0', mfr: '33200', item: '00567' },
  { name: 'last digit 3', printed: '123453', n: '0', mfr: '12300', item: '00045' },
  { name: 'last digit 4', printed: '678914', n: '0', mfr: '67890', item: '00001' },
  { name: 'last digit 5', printed: '123455', n: '0', mfr: '12345', item: '00005' },
  { name: 'last digit 9', printed: '987659', n: '0', mfr: '98765', item: '00009' },
  { name: 'number system 1', printed: '248707', n: '1', mfr: '24870', item: '00007' },
]

describe('UPC-E codes', () => {
  for (const c of cases) {
    it(`expands and compresses: ${c.name}`, () => {
      const twelveNoCheck = `${c.n}${c.mfr}${c.item}`
      const twelve = `${twelveNoCheck}${check(twelveNoCheck)}`
      const eight = `${c.n}${c.printed}${check(twelveNoCheck)}`
      expect(expandUpcE(eight)).toBe(twelve)
      // Some codes print two ways; every printed form must expand back to the same code.
      expect(upcEForms(twelve)).toContain(eight)
      for (const form of upcEForms(twelve)) expect(expandUpcE(form)).toBe(twelve)
      expect(barcodeVariants(twelve)).toContain(eight)
    })
  }

  it('matches the codes seen on real packages', () => {
    expect(expandUpcE('04963406')).toBe('049000006346')
    expect(expandUpcE('07831504')).toBe('078000003154')
    expect(upcEForms('078000003154')).toEqual(['07831504'])
  })

  it('does not expand an ordinary EAN-8 whose check digit does not match', () => {
    expect(expandUpcE('04963407')).toBeNull()
    expect(expandUpcE('26340123')).toBeNull()
  })

  it('leaves codes that UPC-E cannot represent alone', () => {
    expect(upcEForms('036000291452')).toEqual([])
    expect(upcEForms('036000291453')).toEqual([])
  })
})

describe('which codes to try in Grocy', () => {
  it('tries the printed eight digits and both expanded forms of a small code', () => {
    expect(barcodeVariants('04963406')).toEqual(['04963406', '049000006346', '0049000006346'])
  })

  it('tries the eight digit form of a 12 or 13 digit code that UPC-E can represent', () => {
    expect(barcodeVariants('078000003154')).toEqual(['078000003154', '0078000003154', '07831504'])
    expect(barcodeVariants('0078000003154')).toEqual(['0078000003154', '078000003154', '07831504'])
  })

  it('keeps the usual forms of other codes', () => {
    expect(barcodeVariants('036000291452')).toEqual(['036000291452', '0036000291452'])
    expect(barcodeVariants('4006381333931')).toEqual(['4006381333931'])
    expect(barcodeVariants('23456789')).toEqual(['23456789'])
  })
})

describe('what a reader reports', () => {
  it('gives the printed eight digits for a small code, however the reader expanded it', () => {
    expect(readerBarcode('0078000003154', 'upc_e')).toBe('07831504')
    expect(readerBarcode('078000003154', 'upc_e')).toBe('07831504')
    expect(readerBarcode('07831504', 'upc_e')).toBe('07831504')
  })

  it('leaves other formats alone', () => {
    expect(readerBarcode('0078000003154', 'upc_a')).toBe('0078000003154')
    expect(readerBarcode('4006381333931', 'ean_13')).toBe('4006381333931')
  })
})
