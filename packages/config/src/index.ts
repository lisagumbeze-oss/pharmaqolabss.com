export { brand, type Brand } from './brand.config'
export {
  DEFAULT_WHOLESALE_TIERS,
  defaultWholesaleConfig,
  getDefaultWholesaleConfig,
  type WholesaleTierRule,
  type WholesaleCategoryRule,
  type WholesaleProductOverride,
  type WholesaleConfig,
} from './wholesale.config'

/** Format price in USD (or the brand currency) */
export function formatPrice(amountInCents: number, currency = 'USD', locale = 'en-US'): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
  }).format(amountInCents / 100)
}
