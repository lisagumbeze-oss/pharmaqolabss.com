import { describe, it, expect } from 'vitest'
import {
  DEFAULT_WHOLESALE_CONFIG,
  priceCart,
  getTiers,
  formatMinorCurrency,
  scaleMinorPriceByBps,
  type WholesaleProductInput,
} from '../src/wholesale'

describe('Wholesale End-to-End Smoke Suite', () => {
  const catalog: Record<string, WholesaleProductInput> = {
    'testosterone-e-300-test-e-pharmaqo-labs': {
      id: 'testosterone-e-300-test-e-pharmaqo-labs',
      name: 'Testosterone-E 300',
      categorySlug: 'injectable-steroids',
      price: 4199,
    },
    'anavar-10mg-pharmaqo-labs': {
      id: 'anavar-10mg-pharmaqo-labs',
      name: 'Anavar 10mg',
      categorySlug: 'oral-steroids',
      price: 4699,
    },
  }

  it('prices a multi-SKU wholesale bulk order accurately and produces audit snapshots', () => {
    const result = priceCart(
      [
        { productId: 'testosterone-e-300-test-e-pharmaqo-labs', quantity: 10 },
        { productId: 'anavar-10mg-pharmaqo-labs', quantity: 50 },
      ],
      (id) => catalog[id],
      DEFAULT_WHOLESALE_CONFIG,
    )

    // wholeCart mix-and-match: 10 + 50 = 60 units -> Bulk 4 (25% off)
    expect(result.totalUnits).toBe(60)
    expect(result.hasBulkDiscount).toBe(true)
    expect(result.lines).toHaveLength(2)

    expect(result.lines[0]?.snapshot.tierId).toBe('bulk-4')
    expect(result.lines[0]?.unitPriceMinor).toBe(3149)
    expect(result.lines[0]?.lineTotalMinor).toBe(31490)

    expect(result.lines[1]?.snapshot.tierId).toBe('bulk-4')
    expect(result.lines[1]?.unitPriceMinor).toBe(3524)
    expect(result.lines[1]?.lineTotalMinor).toBe(176200)

    expect(result.subtotalMinor).toBe(31490 + 176200)
    expect(result.totalSavingsMinor).toBe(41990 - 31490 + (234950 - 176200))
    expect(formatMinorCurrency(result.subtotalMinor)).toBe('$2,076.90')
  })

  it('computes variant basis-point scaling without float drift and respects disabled config', () => {
    const scaled = scaleMinorPriceByBps(4199, 6000)
    expect(scaled).toBe(2519)

    const disabledTiers = getTiers(catalog['testosterone-e-300-test-e-pharmaqo-labs']!, {
      ...DEFAULT_WHOLESALE_CONFIG,
      enabled: false,
    })
    expect(disabledTiers).toHaveLength(1)
    expect(disabledTiers[0]?.discountPercent).toBe(0)
  })
})
