import rawSocialProofConfig from '../../seo/social-proof.config.json'
import { getProductByHandle, products } from '@/lib/data'
import { getActiveSeasonalPromo } from '@/lib/promo'
import { getCountryName } from '@/lib/countries'
import type { WholesaleOrderRecord } from '@/lib/wholesale-server'

export interface SocialProofConfig {
  enabled: boolean
  displaySeconds: number
  startDelaySeconds: number
  intervalSeconds: number
  maxPerSession: number
  dataWindowDays: number
  minimumDelayMinutes: number
  minOrdersToEnablePurchases: number
  kThreshold: number
  showQuantity: boolean
  productKindsEnabled: {
    retail: boolean
    wholesale: boolean
    promo: boolean
  }
  excludeCategories: string[]
  excludeProducts: string[]
  excludePages: string[]
  fallbackTypesEnabled: {
    deliveryInfo: boolean
    shippingSpeed: boolean
    labVerified: boolean
  }
  previewMode: boolean
}

export interface SocialProofNotice {
  type: 'purchase' | 'delivery_info' | 'shipping_speed' | 'lab_verified'
  productId: string
  productName: string
  productImage: string
  productUrl: string
  productKind: 'retail' | 'wholesale' | 'promo'
  locationLabel: string
  timeBucket: string
  promoName?: string
  quantityLabel?: string
}

export function getSocialProofConfig(): SocialProofConfig {
  const cfg = rawSocialProofConfig as SocialProofConfig
  if (
    process.env.SOCIAL_PROOF_ENABLED === 'false' ||
    process.env.NEXT_PUBLIC_SOCIAL_PROOF_ENABLED === 'false'
  ) {
    return { ...cfg, enabled: false, previewMode: false }
  }
  // Never allow previewMode in production builds
  const safePreview = process.env.NODE_ENV === 'production' ? false : Boolean(cfg.previewMode)
  return { ...cfg, previewMode: safePreview }
}

const QUALIFYING_STATUSES = new Set(['paid', 'processing', 'shipped'])

function isTestEmail(email: string): boolean {
  const lower = (email || '').trim().toLowerCase()
  return (
    !lower ||
    lower.endsWith('@example.com') ||
    lower.endsWith('@test.com') ||
    lower.startsWith('test+') ||
    lower.startsWith('test@')
  )
}

export function formatTimeBucket(createdAtIso: string, nowMs: number = Date.now()): string {
  const createdMs = Date.parse(createdAtIso)
  if (!Number.isFinite(createdMs)) return 'recently'
  const diffMin = Math.max(15, Math.floor((nowMs - createdMs) / 60_000))
  if (diffMin < 60) {
    return `${diffMin} minutes ago`
  }
  const diffHours = Math.floor(diffMin / 60)
  if (diffHours < 24) {
    return diffHours === 1 ? '1 hour ago' : `${diffHours} hours ago`
  }
  const diffDays = Math.floor(diffHours / 24)
  return diffDays === 1 ? '1 day ago' : `${diffDays} days ago`
}

export function buildSanitizedSocialProofNotices(
  orders: WholesaleOrderRecord[],
  config: SocialProofConfig = getSocialProofConfig(),
  nowMs: number = Date.now(),
): { mode: 'purchases' | 'fallback' | 'off'; items: SocialProofNotice[] } {
  if (!config.enabled) {
    return { mode: 'off', items: [] }
  }

  const windowMs = Math.max(1, config.dataWindowDays) * 24 * 60 * 60 * 1000
  const minDelayMs = Math.max(15, config.minimumDelayMinutes) * 60 * 1000
  const kWindowMs = 30 * 24 * 60 * 60 * 1000

  const excludedCats = new Set(config.excludeCategories.map((c) => c.toLowerCase()))
  const excludedProds = new Set(config.excludeProducts.map((p) => p.toLowerCase()))

  // Count country & city occurrences over 30-day window for k-anonymity
  const countryCounts = new Map<string, number>()
  const cityCounts = new Map<string, number>()

  for (const ord of orders) {
    if (!ord || !ord.status || !QUALIFYING_STATUSES.has(ord.status)) continue
    if (ord.socialProofOptOut) continue
    if (isTestEmail(ord.customerEmail)) continue
    const createdMs = Date.parse(ord.createdAt)
    if (!Number.isFinite(createdMs) || nowMs - createdMs > kWindowMs) continue
    const cc = (ord.country || 'US').trim().toUpperCase()
    const cityKey = `${cc}:${(ord.city || '').trim().toLowerCase()}`
    countryCounts.set(cc, (countryCounts.get(cc) || 0) + 1)
    if (ord.city && ord.city.trim().length > 1) {
      cityCounts.set(cityKey, (cityCounts.get(cityKey) || 0) + 1)
    }
  }

  const qualifyingOrders = orders
    .filter((ord) => {
      if (!ord || !ord.status || !QUALIFYING_STATUSES.has(ord.status)) return false
      if (ord.socialProofOptOut) return false
      if (isTestEmail(ord.customerEmail)) return false
      const createdMs = Date.parse(ord.createdAt)
      if (!Number.isFinite(createdMs)) return false
      const age = nowMs - createdMs
      return age >= minDelayMs && age <= windowMs
    })
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))

  const notices: SocialProofNotice[] = []
  const k = Math.max(1, config.kThreshold)

  if (qualifyingOrders.length >= config.minOrdersToEnablePurchases) {
    for (const ord of qualifyingOrders) {
      if (notices.length >= 30) break
      const cc = (ord.country || 'US').trim().toUpperCase()
      const countryCount = countryCounts.get(cc) || 0
      if (countryCount < k) continue

      const cityClean = (ord.city || '').trim()
      const cityKey = `${cc}:${cityClean.toLowerCase()}`
      const cityCount = cityCounts.get(cityKey) || 0
      const countryLabel = getCountryName(cc)
      const locationLabel = cc === 'GB' && cityClean && cityCount >= k ? cityClean : countryLabel

      const timeBucket = formatTimeBucket(ord.createdAt, nowMs)
      const promoUsed = Boolean(ord.promoDiscountMinor && ord.promoDiscountMinor > 0)

      // One notice per qualifying order (pick first eligible product)
      for (const line of ord.lines || []) {
        const prod =
          getProductByHandle(line.productId) || products.find((p) => p.id === line.productId)
        if (!prod) continue
        if (prod.stock === 0) continue
        if (
          excludedProds.has(prod.id.toLowerCase()) ||
          excludedProds.has(prod.handle.toLowerCase())
        ) {
          continue
        }
        if (
          excludedCats.has(prod.categorySlug.toLowerCase()) ||
          excludedCats.has(prod.category.toLowerCase())
        ) {
          continue
        }

        const isWholesale =
          Boolean(line.tierSnapshot) &&
          line.tierSnapshot.tierId !== 'retail' &&
          line.tierSnapshot.effectiveDiscountPercent > 0
        const productKind: 'retail' | 'wholesale' | 'promo' = promoUsed
          ? 'promo'
          : isWholesale
            ? 'wholesale'
            : 'retail'

        if (!config.productKindsEnabled[productKind]) continue

        notices.push({
          type: 'purchase',
          productId: prod.id,
          productName: prod.name,
          productImage: prod.image || '/images/logo-square.png',
          productUrl: `/product/${prod.handle}`,
          productKind,
          locationLabel,
          timeBucket,
          ...(promoUsed ? { promoName: 'Year-End & New Year Kickoff' } : {}),
          ...(config.showQuantity && line.quantity > 1
            ? { quantityLabel: `${line.quantity} units` }
            : {}),
        })
        break
      }
    }
  }

  if (notices.length > 0) {
    return { mode: 'purchases', items: notices }
  }

  // Truthful fallbacks when real qualifying order count is below threshold
  const fallbackItems: SocialProofNotice[] = []
  const activePromo = getActiveSeasonalPromo(new Date(nowMs))

  if (config.fallbackTypesEnabled.deliveryInfo && activePromo) {
    fallbackItems.push({
      type: 'delivery_info',
      productId: 'promo-free-us-shipping',
      productName: 'Free USA Standard Shipping on orders $175+',
      productImage: '/images/logo-square.png',
      productUrl: '/deals',
      productKind: 'promo',
      locationLabel: 'United States',
      timeBucket: activePromo.occasionName,
    })
  }

  if (config.fallbackTypesEnabled.shippingSpeed) {
    fallbackItems.push({
      type: 'shipping_speed',
      productId: 'us-dispatch-cutoff',
      productName: 'Same-day USA dispatch on orders before 2:00 pm EST',
      productImage: '/images/logo-square.png',
      productUrl: '/shipping',
      productKind: 'retail',
      locationLabel: 'Wilmington, DE',
      timeBucket: 'Tracked USPS & UPS',
    })
  }

  if (config.fallbackTypesEnabled.labVerified) {
    fallbackItems.push({
      type: 'lab_verified',
      productId: 'iso-lab-reports',
      productName: 'Public ISO/IEC 17025 lab certificates & batch lookup',
      productImage: '/images/logo-square.png',
      productUrl: '/lab-test',
      productKind: 'retail',
      locationLabel: 'Independent QA',
      timeBucket: '101 verified SKUs',
    })
  }

  return {
    mode: fallbackItems.length > 0 ? 'fallback' : 'off',
    items: fallbackItems,
  }
}
