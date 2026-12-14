import rawPromoConfig from '../../seo/promo.config.json'

export interface SeasonalPromoRules {
  spendMinMinor: number
  spendDiscountPercent: number
  freeUsShippingMinMinor: number
  freeShippingCountry: string
  freeShippingMethod: 'standard' | 'express'
  maxDiscountPercent: number
  stackWithWholesale: boolean
  stackWithSale: boolean
  stackWithCrypto: boolean
}

export interface SeasonalPromoConfig {
  enabled: boolean
  campaignId: string
  slug: string
  occasionName: string
  badgeLabel: string
  headline: string
  subheadline: string
  timezone: string
  startAt: string
  endAt: string
  rules: SeasonalPromoRules
  featuredHandles: string[]
  nextCampaignTeaser: string
}

export function getSeasonalPromoRaw(): SeasonalPromoConfig {
  return rawPromoConfig as SeasonalPromoConfig
}

export function getActiveSeasonalPromo(now: Date = new Date()): SeasonalPromoConfig | null {
  if (
    process.env.PROMO_AUTOMATION_ENABLED === 'false' ||
    process.env.NEXT_PUBLIC_PROMO_AUTOMATION_ENABLED === 'false'
  ) {
    return null
  }
  const cfg = getSeasonalPromoRaw()
  if (!cfg.enabled) return null
  const startMs = Date.parse(cfg.startAt)
  const endMs = Date.parse(cfg.endAt)
  const nowMs = now.getTime()
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return null
  if (nowMs < startMs || nowMs > endMs) return null
  return cfg
}

export interface SeasonalCartPromoInput {
  retailSubtotalMinor: number
  wholesaleSubtotalMinor: number
  country?: string
  deliveryMethod?: 'standard' | 'express'
  baseDeliveryCostMinor?: number
}

export interface SeasonalCartPromoResult {
  promoApplied: boolean
  campaignId: string | null
  appliedLabel: string | null
  promoDiscountMinor: number
  effectiveSubtotalMinor: number
  totalSavingsMinor: number
  freeUsShippingApplied: boolean
  effectiveDeliveryCostMinor: number
  amountToSpendTierMinor: number
  amountToFreeUsShippingMinor: number
}

export function calculateSeasonalCartPromo(
  input: SeasonalCartPromoInput,
  promo: SeasonalPromoConfig | null = getActiveSeasonalPromo(),
): SeasonalCartPromoResult {
  const retail = Math.max(0, Math.round(input.retailSubtotalMinor))
  const wholesale = Math.max(0, Math.round(input.wholesaleSubtotalMinor))
  const baseDelivery = Math.max(0, Math.round(input.baseDeliveryCostMinor ?? 0))
  const country = (input.country || 'US').trim().toUpperCase()
  const deliveryMethod = input.deliveryMethod === 'express' ? 'express' : 'standard'

  if (!promo) {
    return {
      promoApplied: false,
      campaignId: null,
      appliedLabel: null,
      promoDiscountMinor: 0,
      effectiveSubtotalMinor: wholesale,
      totalSavingsMinor: Math.max(0, retail - wholesale),
      freeUsShippingApplied: false,
      effectiveDeliveryCostMinor: baseDelivery,
      amountToSpendTierMinor: 0,
      amountToFreeUsShippingMinor: 0,
    }
  }

  const cappedPercent = Math.max(
    0,
    Math.min(promo.rules.maxDiscountPercent, promo.rules.spendDiscountPercent),
  )
  const qualifiesSpend = retail >= promo.rules.spendMinMinor && cappedPercent > 0
  const promoCandidateSubtotal = qualifiesSpend
    ? Math.round((retail * (10000 - cappedPercent * 100)) / 10000)
    : retail

  // Best-of rule: never double-stack seasonal spend discount on top of wholesale/sale prices
  const promoBeatsWholesale = qualifiesSpend && promoCandidateSubtotal < wholesale
  const effectiveSubtotalMinor = promoBeatsWholesale ? promoCandidateSubtotal : wholesale
  const promoDiscountMinor = promoBeatsWholesale ? wholesale - promoCandidateSubtotal : 0
  const totalSavingsMinor = Math.max(0, retail - effectiveSubtotalMinor)

  const freeUsShippingApplied =
    country === promo.rules.freeShippingCountry.toUpperCase() &&
    deliveryMethod === promo.rules.freeShippingMethod &&
    effectiveSubtotalMinor >= promo.rules.freeUsShippingMinMinor

  const effectiveDeliveryCostMinor = freeUsShippingApplied ? 0 : baseDelivery

  return {
    promoApplied: promoBeatsWholesale,
    campaignId: promo.campaignId,
    appliedLabel: promoBeatsWholesale
      ? `${promo.occasionName} (${cappedPercent}% off $150+)`
      : null,
    promoDiscountMinor,
    effectiveSubtotalMinor,
    totalSavingsMinor,
    freeUsShippingApplied,
    effectiveDeliveryCostMinor,
    amountToSpendTierMinor: Math.max(0, promo.rules.spendMinMinor - retail),
    amountToFreeUsShippingMinor: Math.max(
      0,
      promo.rules.freeUsShippingMinMinor - effectiveSubtotalMinor,
    ),
  }
}
