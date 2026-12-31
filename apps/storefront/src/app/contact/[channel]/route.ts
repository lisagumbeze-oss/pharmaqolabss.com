import { NextResponse } from 'next/server'
import { brand } from '@/lib/brand'
import { contactChannelsConfig, type ContactChannel } from '@/lib/contact-channels'
import { verifyContactOrderToken } from '@/lib/contact-order-token'
import { getProductByHandle, products } from '@/lib/data'
import {
  formatWholesalePrice,
  getProductLineTotal,
  getStorefrontWholesaleConfig,
  priceStorefrontCart,
  resolveVariantBasePriceMinor,
} from '@/lib/wholesale'
import { getPaymentMethodLabel, normalizePaymentMethod } from '@/lib/payment-methods'

export const dynamic = 'force-dynamic'

const SECURITY_HEADERS: Record<string, string> = {
  'X-Robots-Tag': 'noindex, nofollow',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
  'Referrer-Policy': 'no-referrer',
}

/* ── Sliding-window per-IP rate limiter (60 req / 60s) ── */
const RATE_WINDOW_MS = 60_000
const RATE_LIMIT_MAX = 60
const rateBuckets = new Map<string, number[]>()

function isRateLimited(ip: string): boolean {
  const now = Date.now()
  const recent = (rateBuckets.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS)
  if (recent.length >= RATE_LIMIT_MAX) {
    rateBuckets.set(ip, recent)
    return true
  }
  recent.push(now)
  rateBuckets.set(ip, recent)
  if (rateBuckets.size > 5000) {
    for (const [key, list] of rateBuckets.entries()) {
      if (list.every((ts) => now - ts >= RATE_WINDOW_MS)) {
        rateBuckets.delete(key)
      }
    }
  }
  return false
}

/* ── Aggregate click counter (no PII, no destination credentials) ── */
const aggregateCounters = new Map<string, number>()

function recordAggregateClick(channel: ContactChannel, location: string): void {
  const safeLoc = location.replace(/[^a-z0-9_-]/gi, '').slice(0, 32) || 'unknown'
  const key = `${channel}:${safeLoc}`
  aggregateCounters.set(key, (aggregateCounters.get(key) || 0) + 1)
}

function getClientIp(req: Request): string {
  const xff = req.headers.get('x-forwarded-for')
  if (xff) return xff.split(',')[0]?.trim() || 'unknown'
  return req.headers.get('x-real-ip')?.trim() || 'unknown'
}

function normalizeWhatsAppNumber(raw: string | undefined): string | null {
  const digits = (raw || '').replace(/[^\d]/g, '')
  if (!digits || digits.startsWith('0') || digits.length < 8 || digits.length > 15) {
    return null
  }
  return digits
}

function normalizeTelegramUsername(raw: string | undefined): string | null {
  const cleaned = (raw || '')
    .trim()
    .replace(/^https?:\/\/(www\.)?t\.me\//i, '')
    .replace(/^t\.me\//i, '')
    .replace(/^@+/, '')
    .replace(/\/.*$/, '')
  if (!/^[a-zA-Z][a-zA-Z0-9_]{4,31}$/.test(cleaned)) {
    return null
  }
  return cleaned
}

function sanitizeRelativePath(raw: string | null): string {
  if (!raw) return '/'
  const trimmed = raw.trim()
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('://')) {
    return '/'
  }
  return trimmed.slice(0, 200)
}

function parseItemPairs(raw: string | null): { productId: string; quantity: number }[] {
  if (!raw) return []
  return raw
    .split(',')
    .slice(0, 10)
    .map((entry) => {
      const [idPart, qtyPart] = entry.split(':')
      const productId = (idPart || '').trim()
      const quantity = Number.parseInt(qtyPart || '1', 10)
      if (!productId || !Number.isFinite(quantity) || quantity < 1) return null
      return { productId, quantity: Math.min(9999, quantity) }
    })
    .filter((x): x is { productId: string; quantity: number } => x !== null)
}

function truncateToEncodedLimit(message: string, maxEncodedLength = 950): string {
  if (encodeURIComponent(message).length <= maxEncodedLength) return message
  let trimmed = message
  while (trimmed.length > 40 && encodeURIComponent(`${trimmed}…`).length > maxEncodedLength) {
    trimmed = trimmed.slice(0, -10)
  }
  return `${trimmed.trimEnd()}…`
}

function buildGeneralMessage(pathParam: string | null, titleParam: string | null): string {
  const safePath = sanitizeRelativePath(pathParam)
  const pageUrl = safePath === '/' ? brand.url : `${brand.url}${safePath}`
  const safeTitle = (titleParam || '')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, 100)
  const label = safeTitle || `${brand.name} Labs USA`
  return contactChannelsConfig.messageTemplates.general.greeting
    .replace('{brand}', brand.name)
    .replace('{pageTitle}', label)
    .replace('{pageUrl}', pageUrl)
}

function buildPrefilledMessage(channel: ContactChannel, sp: URLSearchParams): string {
  const ctx = (sp.get('ctx') || (sp.get('p') ? 'product' : 'general')).toLowerCase()
  const wholesaleConfig = getStorefrontWholesaleConfig()

  if (ctx === 'product') {
    const productParam = (sp.get('p') || '').trim()
    const product =
      getProductByHandle(productParam) || products.find((item) => item.id === productParam)
    if (!product) {
      return buildGeneralMessage(sp.get('path'), sp.get('title'))
    }

    const rawVariant = (sp.get('v') || '')
      .replace(/[\r\n]+/g, ' ')
      .trim()
      .slice(0, 80)
    const variantLabel = rawVariant && rawVariant !== 'Standard' ? rawVariant : ''
    const parsedQty = Number.parseInt(sp.get('q') || '1', 10)
    const qty = Number.isFinite(parsedQty) && parsedQty >= 1 ? Math.min(9999, parsedQty) : 1

    const baseMinor = resolveVariantBasePriceMinor(product, variantLabel || 'Standard')
    const lineResult = getProductLineTotal({ ...product, price: baseMinor }, qty, wholesaleConfig)

    const canonicalUrl = `${brand.url}/product/${product.handle}?utm_source=${channel}&utm_medium=chat&utm_campaign=product_enquiry`

    const lines: string[] = [
      contactChannelsConfig.messageTemplates.product.greeting.replace('{brand}', brand.name),
      product.name,
    ]
    if (variantLabel) {
      lines.push(`Variant: ${variantLabel}`)
    }
    if (qty > 1) {
      lines.push(`Quantity: ${qty}`)
    }
    if (contactChannelsConfig.showPriceInMessage) {
      const priceText =
        qty > 1
          ? `${formatWholesalePrice(lineResult.unitPriceMinor, wholesaleConfig)}/unit (Total: ${formatWholesalePrice(lineResult.lineTotalMinor, wholesaleConfig)})`
          : formatWholesalePrice(lineResult.unitPriceMinor, wholesaleConfig)
      lines.push(`Price: ${priceText}`)
    }
    lines.push(`SKU: ${product.handle}`)
    lines.push(canonicalUrl)
    lines.push(contactChannelsConfig.messageTemplates.product.closing)

    return truncateToEncodedLimit(lines.join('\n'))
  }

  if (ctx === 'cart') {
    const pairs = parseItemPairs(sp.get('items'))
    const resolved = pairs
      .map((pair) => {
        const prod =
          getProductByHandle(pair.productId) || products.find((item) => item.id === pair.productId)
        if (!prod) return null
        return { product: prod, quantity: pair.quantity }
      })
      .filter((x): x is { product: (typeof products)[number]; quantity: number } => x !== null)

    if (resolved.length === 0) {
      return buildGeneralMessage('/cart', 'Your Basket')
    }

    const priced = priceStorefrontCart(
      resolved.map((r) => ({
        productId: r.product.id,
        variantKey: 'Standard',
        quantity: r.quantity,
        variantPriceMinor: r.product.price,
      })),
      wholesaleConfig,
    )

    const lines: string[] = [
      contactChannelsConfig.messageTemplates.cart.greeting.replace('{brand}', brand.name),
      ...resolved.map((r) => `- ${r.product.name} x ${r.quantity}`),
    ]
    if (contactChannelsConfig.showPriceInMessage) {
      lines.push(`Total: ${formatWholesalePrice(priced.subtotalMinor, wholesaleConfig)}`)
    }
    return truncateToEncodedLimit(lines.join('\n'))
  }

  if (ctx === 'wholesale') {
    const pairs = parseItemPairs(sp.get('items'))
    const invoiceNum = (sp.get('inv') || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40)
    const category = (sp.get('cat') || '')
      .replace(/[\r\n]+/g, ' ')
      .trim()
      .slice(0, 80)

    const resolved = pairs
      .map((pair) => {
        const prod =
          getProductByHandle(pair.productId) || products.find((item) => item.id === pair.productId)
        if (!prod) return null
        return { product: prod, quantity: pair.quantity }
      })
      .filter((x): x is { product: (typeof products)[number]; quantity: number } => x !== null)

    if (resolved.length > 0) {
      const priced = priceStorefrontCart(
        resolved.map((r) => ({
          productId: r.product.id,
          variantKey: 'Standard',
          quantity: r.quantity,
          variantPriceMinor: r.product.price,
        })),
        wholesaleConfig,
      )
      const lines: string[] = [
        contactChannelsConfig.messageTemplates.wholesale.greeting.replace('{brand}', brand.name),
        ...resolved.map((r) => `- ${r.product.name} x ${r.quantity}`),
      ]
      if (invoiceNum) {
        lines.push(`Invoice Ref: ${invoiceNum}`)
      }
      if (contactChannelsConfig.showPriceInMessage) {
        lines.push(
          `Estimated Bulk Total: ${formatWholesalePrice(priced.subtotalMinor, wholesaleConfig)}`,
        )
      }
      return truncateToEncodedLimit(lines.join('\n'))
    }

    if (invoiceNum) {
      return truncateToEncodedLimit(
        `Hello ${brand.name}, I'd like to discuss wholesale proforma invoice ${invoiceNum}.`,
      )
    }

    return truncateToEncodedLimit(
      contactChannelsConfig.messageTemplates.wholesale.empty
        .replace('{brand}', brand.name)
        .replace('{category}', category || 'your catalog'),
    )
  }

  if (ctx === 'order') {
    const token = sp.get('ot') || ''
    const verified = verifyContactOrderToken(token)
    if (!verified.valid) {
      // Never accept raw order numbers; fall back safely to general message
      return buildGeneralMessage('/checkout', 'Order Support')
    }
    const base = contactChannelsConfig.messageTemplates.order.greeting
      .replace('{brand}', brand.name)
      .replace('{orderNumber}', verified.orderNumber)
    if (verified.paymentMethod) {
      const label = getPaymentMethodLabel(normalizePaymentMethod(verified.paymentMethod))
      return truncateToEncodedLimit(
        `${base} Payment method: ${label}. Please share payment details.`,
      )
    }
    return truncateToEncodedLimit(base)
  }

  if (ctx === 'crypto') {
    return truncateToEncodedLimit(
      contactChannelsConfig.messageTemplates.crypto.greeting
        .replace('{brand}', brand.name)
        .replace('{domain}', brand.domain),
    )
  }

  return truncateToEncodedLimit(buildGeneralMessage(sp.get('path'), sp.get('title')))
}

export async function GET(req: Request, context: { params: Promise<{ channel: string }> }) {
  if (!contactChannelsConfig.enabled) {
    return NextResponse.json(
      { error: 'Contact channels are disabled.' },
      { status: 404, headers: SECURITY_HEADERS },
    )
  }

  const { channel: rawChannel } = await context.params
  const channel = (rawChannel || '').toLowerCase()
  if (channel !== 'whatsapp' && channel !== 'telegram') {
    return NextResponse.json(
      { error: 'Unsupported contact channel.' },
      { status: 404, headers: SECURITY_HEADERS },
    )
  }

  if (channel === 'whatsapp' && !contactChannelsConfig.whatsapp?.enabled) {
    return NextResponse.json(
      { error: 'WhatsApp channel is disabled.' },
      { status: 404, headers: SECURITY_HEADERS },
    )
  }
  if (channel === 'telegram' && !contactChannelsConfig.telegram?.enabled) {
    return NextResponse.json(
      { error: 'Telegram channel is disabled.' },
      { status: 404, headers: SECURITY_HEADERS },
    )
  }

  const ip = getClientIp(req)
  if (isRateLimited(ip)) {
    return NextResponse.json(
      { error: 'Too many requests. Please try again shortly.' },
      { status: 429, headers: SECURITY_HEADERS },
    )
  }

  const url = new URL(req.url)
  const sp = url.searchParams
  const location = sp.get('loc') || 'unknown'
  const message = buildPrefilledMessage(channel, sp)

  let destination: string | null = null
  if (channel === 'whatsapp') {
    const number = normalizeWhatsAppNumber(process.env.WHATSAPP_NUMBER)
    if (number) {
      destination = `https://wa.me/${number}?text=${encodeURIComponent(message)}`
    }
  } else {
    const username = normalizeTelegramUsername(process.env.TELEGRAM_USERNAME)
    if (username) {
      destination = `https://t.me/${username}?text=${encodeURIComponent(message)}`
    }
  }

  if (!destination) {
    return NextResponse.json(
      { error: 'Contact channel is not configured.' },
      { status: 503, headers: SECURITY_HEADERS },
    )
  }

  recordAggregateClick(channel, location)

  return NextResponse.redirect(destination, {
    status: 302,
    headers: SECURITY_HEADERS,
  })
}
