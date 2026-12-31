import rawConfig from '../../contact-channels.config.json'

export type ContactChannel = 'whatsapp' | 'telegram'

export type ContactLocation =
  | 'product_page'
  | 'shop_card'
  | 'dock'
  | 'cart'
  | 'contact_page'
  | 'wholesale'
  | 'order'
  | 'crypto_guide'
  | 'footer'
  | 'not_found'
  | 'empty_search'
  | 'email'

export type ContactIconStyle = 'brand' | 'mono' | 'themed'

export interface ContactChannelsConfig {
  enabled: boolean
  linkMode: 'server' | 'direct'
  whatsapp: { enabled: boolean }
  telegram: { enabled: boolean }
  dock: {
    side: 'left' | 'right'
    backToTop: boolean
    showAfterScrollPx: number
  }
  iconStyle: ContactIconStyle
  showPriceInMessage: boolean
  messageTemplates: {
    product: { greeting: string; closing: string }
    cart: { greeting: string }
    wholesale: { greeting: string; empty: string }
    order: { greeting: string }
    crypto: { greeting: string }
    general: { greeting: string }
  }
  excludePages: string[]
  telegramClipboardFallback: boolean
}

export const contactChannelsConfig = rawConfig as ContactChannelsConfig

export interface ContactCartItemParam {
  productId: string
  quantity: number
  variant?: string
}

export interface ContactLinkParams {
  context?: 'product' | 'cart' | 'wholesale' | 'order' | 'crypto' | 'general'
  productId?: string
  variant?: string
  quantity?: number
  items?: ContactCartItemParam[]
  category?: string
  invoiceNumber?: string
  orderToken?: string
  path?: string
  pageTitle?: string
  location?: ContactLocation
}

export function isChannelEnabled(channel: ContactChannel): boolean {
  if (!contactChannelsConfig.enabled) return false
  return channel === 'whatsapp'
    ? Boolean(contactChannelsConfig.whatsapp?.enabled)
    : Boolean(contactChannelsConfig.telegram?.enabled)
}

export function getEnabledChannels(): ContactChannel[] {
  if (!contactChannelsConfig.enabled) return []
  const list: ContactChannel[] = []
  if (contactChannelsConfig.whatsapp?.enabled) list.push('whatsapp')
  if (contactChannelsConfig.telegram?.enabled) list.push('telegram')
  return list
}

export function isContactExcludedPath(pathname: string): boolean {
  if (!pathname) return false
  return (contactChannelsConfig.excludePages || []).some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  )
}

function serializeItems(items?: ContactCartItemParam[]): string {
  if (!items || items.length === 0) return ''
  return items
    .filter((it) => it && it.productId && it.quantity > 0)
    .slice(0, 10)
    .map((it) => {
      const cleanId = it.productId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80)
      const cleanQty = Math.min(9999, Math.max(1, Math.floor(it.quantity)))
      return `${cleanId}:${cleanQty}`
    })
    .filter(Boolean)
    .join(',')
}

/**
 * Builds the store-owned server redirect URL (`/contact/whatsapp?...` or `/contact/telegram?...`).
 * Never contains any phone number, username, or customer PII.
 */
export function buildContactHref(channel: ContactChannel, params: ContactLinkParams = {}): string {
  const sp = new URLSearchParams()

  if (params.context) {
    sp.set('ctx', params.context)
  } else if (params.productId) {
    sp.set('ctx', 'product')
  }

  if (params.productId) {
    sp.set('p', params.productId)
    if (params.variant && params.variant !== 'Standard') {
      sp.set('v', params.variant.slice(0, 80))
    }
    if (params.quantity && params.quantity > 1) {
      sp.set('q', String(Math.min(9999, Math.max(1, Math.floor(params.quantity)))))
    }
  }

  if (params.items && params.items.length > 0) {
    const serialized = serializeItems(params.items)
    if (serialized) sp.set('items', serialized)
  }

  if (params.category) {
    sp.set('cat', params.category.slice(0, 80))
  }

  if (params.invoiceNumber) {
    sp.set('inv', params.invoiceNumber.slice(0, 40))
  }

  if (params.orderToken) {
    sp.set('ot', params.orderToken)
  }

  if (params.path) {
    sp.set('path', params.path.slice(0, 200))
  }

  if (params.pageTitle) {
    sp.set('title', params.pageTitle.slice(0, 100))
  }

  if (params.location) {
    sp.set('loc', params.location)
  }

  const qs = sp.toString()
  return qs ? `/contact/${channel}?${qs}` : `/contact/${channel}`
}

export function getContactAriaLabel(channel: ContactChannel, productName?: string): string {
  if (productName) {
    return channel === 'whatsapp'
      ? `Chat on WhatsApp about ${productName}`
      : `Message us on Telegram about ${productName}`
  }
  return channel === 'whatsapp' ? 'Chat on WhatsApp' : 'Message us on Telegram'
}

/* ── Live Page Context Bridge (Product / Wholesale / Order -> Floating Dock) ── */

export interface LiveContactContext {
  context: 'product' | 'wholesale' | 'order'
  productId?: string
  productName?: string
  category?: string
  variant?: string
  quantity?: number
  items?: ContactCartItemParam[]
  invoiceNumber?: string
  orderToken?: string
}

const CONTEXT_EVENT = 'pharmaqo:contact-context'
const OVERLAY_EVENT = 'pharmaqo:overlay-state'

let currentLiveContext: LiveContactContext | null = null

export function publishContactContext(ctx: LiveContactContext | null): void {
  currentLiveContext = ctx
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CONTEXT_EVENT, { detail: ctx }))
  }
}

export function getCurrentContactContext(): LiveContactContext | null {
  return currentLiveContext
}

export function subscribeContactContext(
  listener: (ctx: LiveContactContext | null) => void,
): () => void {
  if (typeof window === 'undefined') return () => {}
  const handler = (ev: Event) => {
    const custom = ev as CustomEvent<LiveContactContext | null>
    listener(custom.detail ?? null)
  }
  window.addEventListener(CONTEXT_EVENT, handler)
  return () => window.removeEventListener(CONTEXT_EVENT, handler)
}

export function publishOverlayState(id: string, open: boolean): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OVERLAY_EVENT, { detail: { id, open } }))
  }
}

export function subscribeOverlayState(
  listener: (detail: { id: string; open: boolean }) => void,
): () => void {
  if (typeof window === 'undefined') return () => {}
  const handler = (ev: Event) => {
    const custom = ev as CustomEvent<{ id: string; open: boolean }>
    if (custom.detail) listener(custom.detail)
  }
  window.addEventListener(OVERLAY_EVENT, handler)
  return () => window.removeEventListener(OVERLAY_EVENT, handler)
}
