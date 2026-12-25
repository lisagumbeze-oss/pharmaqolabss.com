import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { WholesalePricingConfig } from '@pharmaqo/calculators'
import { brand } from './brand'
import { getBrandLogoUrl, getPublicSiteUrl, type EmailAttachmentPayload } from './email-service'
import { getPaymentMethodLabel } from './payment-methods'
import { ensureStoreTables, getPgPool } from './store-db'
import { formatWholesalePrice } from './wholesale'
import {
  buildWholesaleInvoicePdfBytes,
  type WholesaleInvoiceData,
  type WholesaleInvoiceLine,
} from './wholesale-invoice'
import type { OrderStatus, WholesaleOrderRecord } from './wholesale-server'

export type OrderUpdateType = 'payment' | 'tracking' | 'message' | 'request'
export type EmailDeliveryStatus =
  'queued' | 'sent' | 'delivered' | 'bounced' | 'complained' | 'failed' | 'skipped'

export interface CarrierConfig {
  id: string
  label: string
  trackingUrlPattern: string // uses {tracking}
}

export const CARRIER_CONFIGS: CarrierConfig[] = [
  {
    id: 'USPS',
    label: 'USPS',
    trackingUrlPattern: 'https://tools.usps.com/go/TrackConfirmAction?tLabels={tracking}',
  },
  {
    id: 'UPS',
    label: 'UPS',
    trackingUrlPattern: 'https://www.ups.com/track?tracknum={tracking}',
  },
  {
    id: 'FedEx',
    label: 'FedEx',
    trackingUrlPattern: 'https://www.fedex.com/fedextrack/?trknbr={tracking}',
  },
  {
    id: 'DHL',
    label: 'DHL',
    trackingUrlPattern: 'https://www.dhl.com/en/express/tracking.html?AWB={tracking}',
  },
  {
    id: 'Other',
    label: 'Other carrier',
    trackingUrlPattern: '',
  },
]

export const ORDER_UPDATE_RATE_LIMIT_PER_ORDER_HOUR = 10
export const ORDER_UPDATE_RATE_LIMIT_PER_ADMIN_HOUR = 60
export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024 // 5 MB
export const MAX_TOTAL_ATTACHMENTS_BYTES = 10 * 1024 * 1024 // 10 MB

export interface AttachmentInput {
  filename: string
  contentBase64: string
}

export interface AttachmentMeta {
  filename: string
  mimeType: string
  sizeBytes: number
  isGeneratedInvoice?: boolean
}

export interface OrderUpdateStructuredFields {
  // Payment
  paymentMethod?: string
  bankName?: string
  accountName?: string
  accountNumber?: string
  routingOrIban?: string
  paymentReference?: string
  dueDate?: string
  instructionsText?: string
  proofMethod?: string
  paymentLinkUrl?: string
  // Tracking
  carrier?: string
  trackingNumber?: string
  trackingUrl?: string
  shippedDate?: string
  estimatedDelivery?: string
  includedLineKeys?: string[]
  pickupLocation?: string
  pickupHours?: string
  delayReason?: string
  // Custom message
  headline?: string
  bodyHtml?: string
  ctaLabel?: string
  ctaUrl?: string
  // Request for information
  requestTopic?: string
  questionText?: string
  responseDeadline?: string
  responseMethod?: 'reply' | 'link'
}

export interface OrderUpdateComposerInput {
  updateId: string
  type: OrderUpdateType
  subtype: string
  subject?: string
  note?: string
  structuredFields: OrderUpdateStructuredFields
  attachments?: AttachmentInput[]
  attachOrderInvoicePdf?: boolean
  alsoUpdateStatus?: OrderStatus | null
  copyToAdmin?: boolean
  confirmBankDetailsChecked?: boolean
  overridePaidWarning?: boolean
  overrideDuplicateWarning?: boolean
}

export interface OrderUpdateRecord {
  id: string
  orderId: string
  orderReference: string
  adminUserId: string
  type: OrderUpdateType
  subtype: string
  structuredFields: OrderUpdateStructuredFields
  note: string
  subject: string
  recipient: string
  locale: string
  attachments: AttachmentMeta[]
  linkedStatusChange: OrderStatus | null
  copyToAdmin: boolean
  renderedHtmlHash: string
  renderedHtml: string
  renderedText: string
  status: EmailDeliveryStatus
  resendEmailId: string | null
  attempts: number
  lastError: string | null
  createdAt: string
  updatedAt: string
}

export interface OrderEmailLogRecord {
  id: string
  orderId: string | null
  eventKey: string | null
  source: 'automatic' | 'manual' | 'test' | 'copy'
  type: string
  subtype: string
  subject: string
  recipient: string
  actorEmail: string
  status: EmailDeliveryStatus
  resendEmailId: string | null
  error: string | null
  renderedHtml?: string
  createdAt: string
}

export function isAdminOrderUpdatesEnabled(): boolean {
  return process.env.NEXT_PUBLIC_ADMIN_ORDER_UPDATES_ENABLED !== 'false'
}

export function escapeHtml(value: unknown): string {
  const str = typeof value === 'string' ? value : String(value ?? '')
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function sanitizeHeaderText(value: unknown, maxLen = 200): string {
  return String(value ?? '')
    .replace(/[\r\n\0]+/g, ' ')
    .trim()
    .slice(0, maxLen)
}

export function sanitizeFilename(name: string): string {
  const base = path.basename(String(name || 'attachment'))
  const cleaned = base.replace(/[^a-zA-Z0-9 ._-]/g, '_').trim()
  return cleaned.slice(0, 120) || 'attachment'
}

export function maskEmail(email: string): string {
  const parts = String(email || '').split('@')
  if (parts.length !== 2) return '***'
  const [local, domain] = parts
  const safeLocal = local || ''
  if (safeLocal.length <= 2) return `${safeLocal[0] || '*'}***@${domain}`
  return `${safeLocal.slice(0, 2)}***@${domain}`
}

export function maskAccountNumber(raw?: string): string | undefined {
  if (!raw) return undefined
  const trimmed = raw.trim()
  if (trimmed.length <= 4) return '****'
  return `${'*'.repeat(Math.max(4, trimmed.length - 4))}${trimmed.slice(-4)}`
}

export function validateHttpsUrl(raw?: string, allowedDomains?: string[]): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'https:') return null
    if (allowedDomains && allowedDomains.length > 0) {
      const host = parsed.hostname.toLowerCase()
      const ok = allowedDomains.some((d) => {
        const clean = d.toLowerCase().replace(/^\./, '')
        return host === clean || host.endsWith(`.${clean}`)
      })
      if (!ok) return null
    }
    return parsed.toString()
  } catch {
    return null
  }
}

export function buildCarrierTrackingUrl(carrier?: string, trackingNumber?: string): string {
  const tn = String(trackingNumber || '').trim()
  if (!tn) return ''
  const found = CARRIER_CONFIGS.find(
    (c) => c.id.toLowerCase() === String(carrier || '').toLowerCase(),
  )
  if (!found || !found.trackingUrlPattern) return ''
  return found.trackingUrlPattern.replace('{tracking}', encodeURIComponent(tn))
}

/** Strict allowlist sanitizer for Custom Message body HTML */
export function sanitizeCustomMessageHtml(raw: string): string {
  const input = String(raw || '')
  if (!input.trim()) return ''

  // Remove script, style, iframe, object, embed, form blocks entirely
  let out = input
    .replace(/<(script|style|iframe|object|embed|form|svg|math)[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|style|iframe|object|embed|form|input|button|textarea|select)[^>]*\/?>/gi, '')
    // Strip inline event handlers and javascript:/data: urls
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')

  const ALLOWED_TAGS = new Set(['p', 'strong', 'b', 'em', 'i', 'ul', 'ol', 'li', 'br', 'a'])

  out = out.replace(/<\/?([a-zA-Z0-9]+)(\s[^>]*)?>/g, (full, tagName: string, attrs = '') => {
    const tag = tagName.toLowerCase()
    if (!ALLOWED_TAGS.has(tag)) return ''
    const isClosing = full.startsWith('</')
    if (isClosing) {
      return tag === 'br' ? '' : `</${tag}>`
    }
    if (tag === 'br') return '<br />'
    if (tag === 'a') {
      const hrefMatch = String(attrs).match(/href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)
      const rawHref = hrefMatch?.[1] || hrefMatch?.[2] || hrefMatch?.[3] || ''
      const safeHref = validateHttpsUrl(rawHref)
      if (!safeHref) return ''
      return `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer" style="color:${brand.colors.accent};text-decoration:underline;">`
    }
    return `<${tag}>`
  })

  return out.trim()
}

export function htmlToPlainText(html: string): string {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<li>/gi, '- ')
    .replace(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, '$2 ($1)')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function detectMimeByMagicBytes(buf: Buffer): string | null {
  if (buf.length < 4) return null
  // PDF: %PDF- (25 50 44 46 2D)
  if (
    buf.length >= 5 &&
    buf[0] === 0x25 &&
    buf[1] === 0x50 &&
    buf[2] === 0x44 &&
    buf[3] === 0x46 &&
    buf[4] === 0x2d
  ) {
    return 'application/pdf'
  }
  // PNG: 89 50 4E 47
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return 'image/png'
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg'
  }
  return null
}

export function validateAttachmentBuffer(
  filename: string,
  base64Content: string,
):
  | { ok: true; meta: AttachmentMeta; payload: EmailAttachmentPayload }
  | { ok: false; error: string } {
  const safeName = sanitizeFilename(filename)
  const cleanB64 = String(base64Content || '')
    .replace(/^data:[^;]+;base64,/i, '')
    .trim()
  if (!cleanB64) {
    return { ok: false, error: `Attachment "${safeName}" is empty.` }
  }
  let buf: Buffer
  try {
    buf = Buffer.from(cleanB64, 'base64')
  } catch {
    return { ok: false, error: `Attachment "${safeName}" has invalid base64 content.` }
  }
  if (buf.length === 0) {
    return { ok: false, error: `Attachment "${safeName}" is empty.` }
  }
  if (buf.length > MAX_ATTACHMENT_BYTES) {
    return { ok: false, error: `Attachment "${safeName}" exceeds the 5 MB limit.` }
  }
  const detectedMime = detectMimeByMagicBytes(buf)
  if (!detectedMime) {
    return {
      ok: false,
      error: `Attachment "${safeName}" is not a valid PDF, PNG, or JPEG file (magic-byte check failed).`,
    }
  }
  return {
    ok: true,
    meta: {
      filename: safeName,
      mimeType: detectedMime,
      sizeBytes: buf.length,
    },
    payload: {
      filename: safeName,
      content: buf.toString('base64'),
    },
  }
}

export function validateAttachmentsList(
  attachments: AttachmentInput[] = [],
):
  | { ok: true; metas: AttachmentMeta[]; payloads: EmailAttachmentPayload[] }
  | { ok: false; error: string } {
  let total = 0
  const metas: AttachmentMeta[] = []
  const payloads: EmailAttachmentPayload[] = []
  for (const att of attachments) {
    const res = validateAttachmentBuffer(att.filename, att.contentBase64)
    if (!res.ok) return res
    total += res.meta.sizeBytes
    if (total > MAX_TOTAL_ATTACHMENTS_BYTES) {
      return { ok: false, error: 'Total attachment size exceeds the 10 MB limit.' }
    }
    metas.push(res.meta)
    payloads.push(res.payload)
  }
  return { ok: true, metas, payloads }
}

export function buildOrderInvoiceAttachment(order: WholesaleOrderRecord): {
  meta: AttachmentMeta
  payload: EmailAttachmentPayload
} {
  const lines: WholesaleInvoiceLine[] = order.lines.map((l) => ({
    productId: l.productId,
    handle: l.productId,
    productName: l.productName,
    category: 'Order Item',
    variant: l.variant || 'Standard',
    servingSize: l.variant || 'Standard',
    ingredients: [],
    description: '',
    specs: [],
    quantity: l.quantity,
    retailUnitPriceMinor: l.regularUnitPriceMinor || l.unitPriceMinor,
    unitPriceMinor: l.unitPriceMinor,
    discountPercent: l.tierSnapshot?.effectiveDiscountPercent ?? 0,
    tierLabel: l.tierSnapshot?.tierLabel || 'Retail',
    lineTotalMinor: l.lineTotalMinor,
    lineSavingsMinor: l.savingsMinor || 0,
  }))

  const validUntil = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
  const invoiceData: WholesaleInvoiceData = {
    reference: order.reference,
    issuedAtIso: order.createdAt,
    validUntilIso: validUntil,
    currency: order.currency || brand.currency,
    locale: brand.locale,
    customerName: order.customerName,
    customerEmail: order.customerEmail,
    lines,
    skuCount: lines.length,
    totalUnits: lines.reduce((s, l) => s + l.quantity, 0),
    retailTotalMinor: order.retailSubtotalMinor || order.subtotalMinor,
    savingsMinor: order.savingsMinor || 0,
    subtotalMinor: order.subtotalMinor,
    vatMinor: order.vatMinor || 0,
    totalWithVatMinor: order.totalMinor,
    cryptoDiscountMinor: order.cryptoDiscountMinor || 0,
    cryptoSubtotalMinor: Math.max(0, order.subtotalMinor - Math.round(order.subtotalMinor * 0.05)),
    cryptoVatMinor: order.vatMinor || 0,
    cryptoTotalWithVatMinor: Math.max(
      0,
      order.totalMinor - (order.cryptoDiscountMinor || Math.round(order.subtotalMinor * 0.05)),
    ),
  }

  const pdfBytes = buildWholesaleInvoicePdfBytes(invoiceData)
  const buf = Buffer.from(pdfBytes)
  const safeRef = sanitizeFilename(order.reference)
  const dateStr = new Date().toISOString().slice(0, 10)
  const filename = `Invoice-${brand.name.replace(/\s+/g, '')}-${safeRef}-${dateStr}.pdf`
  return {
    meta: {
      filename,
      mimeType: 'application/pdf',
      sizeBytes: buf.length,
      isGeneratedInvoice: true,
    },
    payload: {
      filename,
      content: buf.toString('base64'),
    },
  }
}

export function getDefaultSubject(type: OrderUpdateType, orderRef: string): string {
  switch (type) {
    case 'payment':
      return `Payment details for your order ${orderRef}`
    case 'tracking':
      return `Your order ${orderRef} has shipped: tracking inside`
    case 'request':
      return `Action needed: please confirm your details for order ${orderRef}`
    case 'message':
    default:
      return `An update on your order ${orderRef}`
  }
}

export function computeHtmlHash(subject: string, html: string): string {
  return crypto.createHash('sha256').update(`${subject}\n---\n${html}`, 'utf8').digest('hex')
}

function getPreviewSigningSecret(): string {
  return (
    process.env.ADMIN_SESSION_SECRET ||
    process.env.ADMIN_PASSWORD ||
    'dev-fallback-order-update-secret'
  )
}

export interface PreviewTokenPayload {
  orderId: string
  updateId: string
  renderedHtmlHash: string
  exp: number
}

export function signPreviewToken(payload: Omit<PreviewTokenPayload, 'exp'>): string {
  const full: PreviewTokenPayload = {
    ...payload,
    exp: Date.now() + 15 * 60 * 1000, // 15 minutes
  }
  const b64 = Buffer.from(JSON.stringify(full), 'utf8').toString('base64url')
  const sig = crypto.createHmac('sha256', getPreviewSigningSecret()).update(b64).digest('hex')
  return `${b64}.${sig}`
}

export function verifyPreviewToken(token: string): PreviewTokenPayload | null {
  if (!token) return null
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const [b64, sig] = parts
  if (!b64 || !sig) return null
  const expected = crypto.createHmac('sha256', getPreviewSigningSecret()).update(b64).digest('hex')
  const a = Buffer.from(sig, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  try {
    const decoded = JSON.parse(
      Buffer.from(b64, 'base64url').toString('utf8'),
    ) as PreviewTokenPayload
    if (!decoded?.orderId || !decoded?.updateId || !decoded?.renderedHtmlHash) return null
    if (typeof decoded.exp !== 'number' || decoded.exp < Date.now()) return null
    return decoded
  } catch {
    return null
  }
}

export function renderOrderUpdateEmail(
  order: WholesaleOrderRecord,
  input: {
    type: OrderUpdateType
    subtype: string
    subject?: string
    note?: string
    structuredFields: OrderUpdateStructuredFields
    attachmentsMeta?: AttachmentMeta[]
  },
  config: WholesalePricingConfig,
): { subject: string; html: string; text: string; renderedHtmlHash: string } {
  const siteUrl = getPublicSiteUrl()
  const logoUrl = getBrandLogoUrl()
  const fields = input.structuredFields || {}
  const noteText = String(input.note || '')
    .trim()
    .slice(0, 1000)
  const subject = sanitizeHeaderText(
    input.subject?.trim() || getDefaultSubject(input.type, order.reference),
    180,
  )

  const badgeLabel =
    input.type === 'payment'
      ? 'Payment Update'
      : input.type === 'tracking'
        ? 'Tracking & Delivery'
        : input.type === 'request'
          ? 'Action Needed'
          : 'Order Update'

  let headline = `Update on Order ${order.reference}`
  let blockHtml = ''
  let blockText = ''

  if (input.type === 'payment') {
    headline =
      input.subtype === 'payment_received'
        ? `Payment Received — Order ${order.reference}`
        : input.subtype === 'payment_reminder'
          ? `Payment Reminder — Order ${order.reference}`
          : `Payment Details for Order ${order.reference}`
    const safePayLink = validateHttpsUrl(fields.paymentLinkUrl)
    const payRows: [string, string][] = [
      ['Payment Method', fields.paymentMethod || getPaymentMethodLabel(order.paymentMethod)],
      ['Amount Due', formatWholesalePrice(order.totalMinor, config)],
      ['Payment Reference', fields.paymentReference || order.reference],
    ]
    if (fields.bankName) payRows.push(['Bank Name', fields.bankName])
    if (fields.accountName) payRows.push(['Account Name', fields.accountName])
    if (fields.accountNumber) payRows.push(['Account Number', fields.accountNumber])
    if (fields.routingOrIban) payRows.push(['Routing / IBAN / SWIFT', fields.routingOrIban])
    if (fields.dueDate) payRows.push(['Due Date', fields.dueDate])

    blockHtml = `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F5EAF8;border:1px solid #D98CE6;border-radius:12px;margin-bottom:18px;">
        <tr><td style="padding:18px;">
          <div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#5D0261;margin-bottom:10px;">Payment Details</div>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            ${payRows
              .map(
                ([k, v]) =>
                  `<tr><td style="padding:4px 0;font-size:13px;color:#5B6470;width:44%;">${escapeHtml(k)}</td><td style="padding:4px 0;font-size:13px;font-weight:700;color:#0E1116;">${escapeHtml(v)}</td></tr>`,
              )
              .join('')}
          </table>
          ${
            fields.instructionsText
              ? `<p style="margin:12px 0 0 0;font-size:13px;line-height:1.55;color:#0E1116;">${escapeHtml(fields.instructionsText).replace(/\n/g, '<br />')}</p>`
              : ''
          }
          ${
            fields.proofMethod
              ? `<p style="margin:10px 0 0 0;font-size:12px;color:#3D4650;"><strong>Proof of payment:</strong> ${escapeHtml(fields.proofMethod)}</p>`
              : ''
          }
          ${
            safePayLink
              ? `<div style="margin-top:14px;"><a href="${escapeHtml(safePayLink)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:11px 20px;background-color:${brand.colors.accent};color:#FFFFFF;font-size:13px;font-weight:700;text-decoration:none;border-radius:8px;">Complete Payment →</a></div>`
              : ''
          }
        </td></tr>
      </table>`

    blockText = [
      'PAYMENT DETAILS',
      ...payRows.map(([k, v]) => `${k}: ${v}`),
      fields.instructionsText ? `\n${fields.instructionsText}` : '',
      fields.proofMethod ? `Proof of payment: ${fields.proofMethod}` : '',
      safePayLink ? `Payment link: ${safePayLink}` : '',
    ]
      .filter(Boolean)
      .join('\n')
  } else if (input.type === 'tracking') {
    headline =
      input.subtype === 'pickup_ready'
        ? `Ready for Pickup — Order ${order.reference}`
        : input.subtype === 'delivery_delay'
          ? `Delivery Update — Order ${order.reference}`
          : input.subtype === 'delivered'
            ? `Delivered — Order ${order.reference}`
            : `Your Order ${order.reference} Has Shipped`
    const safeTrackingUrl =
      validateHttpsUrl(fields.trackingUrl) ||
      buildCarrierTrackingUrl(fields.carrier, fields.trackingNumber)
    const trackRows: [string, string][] = []
    if (fields.carrier) trackRows.push(['Carrier', fields.carrier])
    if (fields.trackingNumber) trackRows.push(['Tracking Number', fields.trackingNumber])
    if (fields.shippedDate) trackRows.push(['Shipped Date', fields.shippedDate])
    if (fields.estimatedDelivery) trackRows.push(['Estimated Delivery', fields.estimatedDelivery])
    if (fields.pickupLocation) trackRows.push(['Pickup Location', fields.pickupLocation])
    if (fields.pickupHours) trackRows.push(['Pickup Hours', fields.pickupHours])
    if (fields.delayReason) trackRows.push(['Delay Note', fields.delayReason])

    const includedKeys = fields.includedLineKeys
    const shippedItemsText =
      includedKeys && includedKeys.length > 0 && includedKeys.length < order.lines.length
        ? `Partial shipment: ${includedKeys.length} of ${order.lines.length} line items included in this parcel.`
        : ''

    blockHtml = `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F6F5F1;border:1px solid #E3E1DA;border-radius:12px;margin-bottom:18px;">
        <tr><td style="padding:18px;">
          <div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#5D0261;margin-bottom:10px;">Shipment &amp; Delivery Details</div>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            ${trackRows
              .map(
                ([k, v]) =>
                  `<tr><td style="padding:4px 0;font-size:13px;color:#5B6470;width:44%;">${escapeHtml(k)}</td><td style="padding:4px 0;font-size:13px;font-weight:700;color:#0E1116;">${escapeHtml(v)}</td></tr>`,
              )
              .join('')}
          </table>
          ${
            shippedItemsText
              ? `<p style="margin:10px 0 0 0;font-size:12px;font-weight:600;color:#5D0261;">${escapeHtml(shippedItemsText)}</p>`
              : ''
          }
          <p style="margin:10px 0 0 0;font-size:12px;color:#5B6470;">
            <strong>Shipping to:</strong> ${escapeHtml(order.addressLine1)}, ${escapeHtml(order.city)}, ${escapeHtml(order.postcode)}, ${escapeHtml(order.country)}
          </p>
          ${
            safeTrackingUrl
              ? `<div style="margin-top:14px;"><a href="${escapeHtml(safeTrackingUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:11px 20px;background-color:${brand.colors.accent};color:#FFFFFF;font-size:13px;font-weight:700;text-decoration:none;border-radius:8px;">Track Your Shipment →</a></div>`
              : ''
          }
        </td></tr>
      </table>`

    blockText = [
      'TRACKING & DELIVERY DETAILS',
      ...trackRows.map(([k, v]) => `${k}: ${v}`),
      shippedItemsText,
      `Shipping to: ${order.addressLine1}, ${order.city}, ${order.postcode}, ${order.country}`,
      safeTrackingUrl ? `Track shipment: ${safeTrackingUrl}` : '',
    ]
      .filter(Boolean)
      .join('\n')
  } else if (input.type === 'request') {
    headline = `Action Needed — Order ${order.reference}`
    blockHtml = `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#FEF3C7;border:1px solid #F59E0B;border-radius:12px;margin-bottom:18px;">
        <tr><td style="padding:18px;">
          <div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#92400E;margin-bottom:8px;">${escapeHtml(fields.requestTopic || 'Confirmation Requested')}</div>
          <p style="margin:0 0 10px 0;font-size:14px;line-height:1.6;color:#0E1116;">${escapeHtml(fields.questionText || 'Please reply to this email so we can proceed with your order.').replace(/\n/g, '<br />')}</p>
          ${
            fields.responseDeadline
              ? `<p style="margin:0 0 8px 0;font-size:12px;font-weight:600;color:#92400E;">Please respond by: ${escapeHtml(fields.responseDeadline)}</p>`
              : ''
          }
          <p style="margin:0;font-size:12px;color:#3D4650;">Simply reply directly to this email with your response.</p>
          <p style="margin:10px 0 0 0;font-size:11px;color:#92400E;font-weight:600;">Security notice: We will never ask for your password or full card number by email.</p>
        </td></tr>
      </table>`

    blockText = [
      `ACTION NEEDED: ${fields.requestTopic || 'Confirmation Requested'}`,
      fields.questionText || 'Please reply to this email so we can proceed with your order.',
      fields.responseDeadline ? `Please respond by: ${fields.responseDeadline}` : '',
      'Reply directly to this email with your response.',
      'Security notice: We will never ask for your password or full card number by email.',
    ]
      .filter(Boolean)
      .join('\n')
  } else {
    headline = sanitizeHeaderText(fields.headline || `Update on Order ${order.reference}`, 140)
    const cleanBody = sanitizeCustomMessageHtml(fields.bodyHtml || '')
    const safeCtaUrl = validateHttpsUrl(fields.ctaUrl)
    blockHtml = `
      <div style="font-size:14px;line-height:1.65;color:#0E1116;margin-bottom:18px;">
        ${cleanBody || '<p style="margin:0;">We are writing with an update on your order.</p>'}
        ${
          fields.ctaLabel && safeCtaUrl
            ? `<div style="margin-top:14px;"><a href="${escapeHtml(safeCtaUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:11px 20px;background-color:${brand.colors.accent};color:#FFFFFF;font-size:13px;font-weight:700;text-decoration:none;border-radius:8px;">${escapeHtml(fields.ctaLabel)} →</a></div>`
            : ''
        }
      </div>`

    blockText = [
      htmlToPlainText(cleanBody || 'We are writing with an update on your order.'),
      fields.ctaLabel && safeCtaUrl ? `${fields.ctaLabel}: ${safeCtaUrl}` : '',
    ]
      .filter(Boolean)
      .join('\n\n')
  }

  const noteHtml = noteText
    ? `<div style="background-color:#F6F5F1;border-left:3px solid ${brand.colors.accent};padding:12px 14px;margin-bottom:18px;border-radius:0 8px 8px 0;">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#5B6470;margin-bottom:4px;">Note from our team</div>
        <div style="font-size:13px;line-height:1.55;color:#0E1116;">${escapeHtml(noteText).replace(/\n/g, '<br />')}</div>
      </div>`
    : ''

  const attList = input.attachmentsMeta || []
  const attHtml =
    attList.length > 0
      ? `<div style="font-size:12px;color:#3D4650;margin-bottom:18px;padding:10px 12px;border:1px solid #E3E1DA;border-radius:8px;background-color:#FFFFFF;">
          <strong>Attachments (${attList.length}):</strong> ${attList.map((a) => escapeHtml(a.filename)).join(', ')}
        </div>`
      : ''

  const itemsHtml = order.lines
    .map(
      (l) => `
      <tr>
        <td style="padding:7px 0;border-bottom:1px solid #E3E1DA;font-size:12px;color:#0E1116;">
          <strong>${escapeHtml(l.productName)}</strong>
          ${l.variant ? `<span style="color:#5B6470;"> · ${escapeHtml(l.variant)}</span>` : ''}
        </td>
        <td align="center" style="padding:7px 6px;border-bottom:1px solid #E3E1DA;font-size:12px;color:#3D4650;">${l.quantity}</td>
        <td align="right" style="padding:7px 0;border-bottom:1px solid #E3E1DA;font-size:12px;font-weight:700;color:#0E1116;">${escapeHtml(formatWholesalePrice(l.lineTotalMinor, config))}</td>
      </tr>`,
    )
    .join('')

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:${brand.colors.paper};color:${brand.colors.ink};font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${brand.colors.paper};width:100%;">
    <tr>
      <td align="center" style="padding:24px 12px 36px 12px;">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background-color:${brand.colors.surface};border:1px solid ${brand.colors.border};border-radius:16px;overflow:hidden;">
          <tr><td style="height:4px;background-color:${brand.colors.accent};font-size:0;line-height:0;">&nbsp;</td></tr>
          <tr>
            <td style="background-color:${brand.colors.ink};padding:22px 26px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="left" valign="middle">
                    <a href="${escapeHtml(siteUrl)}" target="_blank" style="display:inline-block;background-color:#FFFFFF;border-radius:10px;padding:6px 10px;text-decoration:none;">
                      <img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(brand.name)}" width="132" height="44" style="display:block;height:32px;width:auto;border:0;" />
                    </a>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;padding:5px 11px;border-radius:999px;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;background-color:#F5EAF8;color:#5D0261;border:1px solid #D98CE6;">${escapeHtml(badgeLabel)}</span>
                  </td>
                </tr>
              </table>
              <h1 style="margin:18px 0 4px 0;font-size:22px;line-height:1.25;color:#FFFFFF;font-weight:700;">${escapeHtml(headline)}</h1>
              <p style="margin:0;font-size:13px;color:#C9CDD2;">Hi ${escapeHtml(order.customerName)}, here is an update for order ${escapeHtml(order.reference)}.</p>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 26px;">
              ${blockHtml}
              ${noteHtml}
              ${attHtml}

              <div style="border-top:1px solid #E3E1DA;padding-top:16px;margin-top:8px;">
                <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#5B6470;margin-bottom:8px;">Order Summary · ${escapeHtml(order.reference)}</div>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  ${itemsHtml}
                  <tr>
                    <td colspan="2" style="padding:10px 0 0 0;font-size:13px;font-weight:700;color:#0E1116;">Order Total (${escapeHtml(order.currency)})</td>
                    <td align="right" style="padding:10px 0 0 0;font-size:14px;font-weight:700;color:#0E1116;">${escapeHtml(formatWholesalePrice(order.totalMinor, config))}</td>
                  </tr>
                </table>
              </div>

              <p style="margin:22px 0 0 0;font-size:12px;line-height:1.6;color:#5B6470;">
                Questions? Reply directly to this email or reach us at <a href="mailto:${escapeHtml(brand.support.email)}" style="color:#5D0261;text-decoration:underline;">${escapeHtml(brand.support.email)}</a>.
              </p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#F6F5F1;border-top:1px solid #E3E1DA;padding:16px 26px;font-size:11px;color:#5B6470;text-align:center;">
              ${escapeHtml(brand.legalName)} · <a href="${escapeHtml(siteUrl)}" style="color:#5B6470;text-decoration:underline;">${escapeHtml(brand.domain)}</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`

  const text = [
    `${headline}`,
    `Hi ${order.customerName}, here is an update for order ${order.reference}.`,
    '',
    blockText,
    noteText ? `\nNOTE FROM OUR TEAM:\n${noteText}` : '',
    attList.length > 0 ? `\nATTACHMENTS: ${attList.map((a) => a.filename).join(', ')}` : '',
    '',
    `ORDER SUMMARY (${order.reference}):`,
    ...order.lines.map(
      (l) =>
        `- ${l.productName}${l.variant ? ` (${l.variant})` : ''} x${l.quantity}: ${formatWholesalePrice(l.lineTotalMinor, config)}`,
    ),
    `Total (${order.currency}): ${formatWholesalePrice(order.totalMinor, config)}`,
    '',
    `Support: ${brand.support.email} | ${siteUrl}`,
  ]
    .filter((line) => line !== undefined)
    .join('\n')

  return {
    subject,
    html,
    text,
    renderedHtmlHash: computeHtmlHash(subject, html),
  }
}

interface OrderUpdatesFileStore {
  updates: OrderUpdateRecord[]
  emailLog: OrderEmailLogRecord[]
}

function getOrderUpdatesFilePath(): string {
  const storefrontSubdir = path.join(process.cwd(), 'apps', 'storefront')
  const baseDir = fs.existsSync(storefrontSubdir) ? storefrontSubdir : process.cwd()
  const candidate = path.join(baseDir, '.data', 'order-updates-store.json')
  try {
    const dir = path.dirname(candidate)
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
    return candidate
  } catch {
    return path.join(os.tmpdir(), 'pharmaqo-order-updates-store.json')
  }
}

function readUpdatesFileStore(): OrderUpdatesFileStore {
  try {
    const fp = getOrderUpdatesFilePath()
    if (fs.existsSync(fp)) {
      const parsed = JSON.parse(fs.readFileSync(fp, 'utf8')) as Partial<OrderUpdatesFileStore>
      return {
        updates: Array.isArray(parsed.updates) ? parsed.updates : [],
        emailLog: Array.isArray(parsed.emailLog) ? parsed.emailLog : [],
      }
    }
  } catch {
    // Ignore corrupt file
  }
  return { updates: [], emailLog: [] }
}

function writeUpdatesFileStore(next: OrderUpdatesFileStore): void {
  try {
    fs.writeFileSync(getOrderUpdatesFilePath(), JSON.stringify(next, null, 2), 'utf8')
  } catch {
    // Ignore read-only fs
  }
}

export async function listOrderUpdatesServer(orderId: string): Promise<OrderUpdateRecord[]> {
  const pool = getPgPool()
  if (pool) {
    await ensureStoreTables(pool)
    const res = await pool.query<{ payload: OrderUpdateRecord }>(
      `SELECT payload FROM storefront_order_updates WHERE order_id = $1 ORDER BY created_at DESC LIMIT 200`,
      [orderId],
    )
    return res.rows.map((r) => r.payload)
  }
  return readUpdatesFileStore()
    .updates.filter((u) => u.orderId === orderId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export async function getOrderUpdateByIdServer(id: string): Promise<OrderUpdateRecord | null> {
  const pool = getPgPool()
  if (pool) {
    await ensureStoreTables(pool)
    const res = await pool.query<{ payload: OrderUpdateRecord }>(
      `SELECT payload FROM storefront_order_updates WHERE id = $1 LIMIT 1`,
      [id],
    )
    return res.rows[0]?.payload || null
  }
  return readUpdatesFileStore().updates.find((u) => u.id === id) || null
}

export async function listOrderTimelineServer(orderId: string): Promise<OrderEmailLogRecord[]> {
  const pool = getPgPool()
  if (pool) {
    await ensureStoreTables(pool)
    const res = await pool.query<{ payload: OrderEmailLogRecord }>(
      `SELECT payload FROM storefront_email_log WHERE order_id = $1 ORDER BY created_at DESC LIMIT 200`,
      [orderId],
    )
    return res.rows.map((r) => r.payload)
  }
  return readUpdatesFileStore()
    .emailLog.filter((l) => l.orderId === orderId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export async function getLastPaymentDetailsSentServer(): Promise<OrderUpdateStructuredFields | null> {
  const pool = getPgPool()
  if (pool) {
    await ensureStoreTables(pool)
    const res = await pool.query<{ payload: OrderUpdateRecord }>(
      `SELECT payload FROM storefront_order_updates WHERE type = 'payment' ORDER BY created_at DESC LIMIT 1`,
    )
    return res.rows[0]?.payload?.structuredFields || null
  }
  const latest = readUpdatesFileStore()
    .updates.filter((u) => u.type === 'payment')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
  return latest?.structuredFields || null
}

export async function countRecentOrderUpdatesServer(opts: {
  orderId?: string
  adminUserId?: string
  withinMinutes: number
}): Promise<number> {
  const cutoffIso = new Date(Date.now() - opts.withinMinutes * 60 * 1000).toISOString()
  const pool = getPgPool()
  if (pool) {
    await ensureStoreTables(pool)
    if (opts.orderId) {
      const res = await pool.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM storefront_order_updates WHERE order_id = $1 AND created_at >= $2::timestamptz`,
        [opts.orderId, cutoffIso],
      )
      return Number.parseInt(res.rows[0]?.cnt || '0', 10)
    }
    if (opts.adminUserId) {
      const res = await pool.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM storefront_order_updates WHERE payload->>'adminUserId' = $1 AND created_at >= $2::timestamptz`,
        [opts.adminUserId, cutoffIso],
      )
      return Number.parseInt(res.rows[0]?.cnt || '0', 10)
    }
  }
  return readUpdatesFileStore().updates.filter((u) => {
    if (u.createdAt < cutoffIso) return false
    if (opts.orderId && u.orderId !== opts.orderId) return false
    if (opts.adminUserId && u.adminUserId !== opts.adminUserId) return false
    return true
  }).length
}

export async function saveOrderUpdateRecordServer(record: OrderUpdateRecord): Promise<void> {
  const pool = getPgPool()
  if (pool) {
    await ensureStoreTables(pool)
    await pool.query(
      `INSERT INTO storefront_order_updates (id, order_id, type, status, resend_email_id, created_at, payload)
       VALUES ($1, $2, $3, $4, $5, $6::timestamptz, $7::jsonb)
       ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, resend_email_id = EXCLUDED.resend_email_id, payload = EXCLUDED.payload`,
      [
        record.id,
        record.orderId,
        record.type,
        record.status,
        record.resendEmailId,
        record.createdAt,
        JSON.stringify(record),
      ],
    )
    return
  }
  const store = readUpdatesFileStore()
  const idx = store.updates.findIndex((u) => u.id === record.id)
  const nextUpdates = [...store.updates]
  if (idx >= 0) nextUpdates[idx] = record
  else nextUpdates.unshift(record)
  writeUpdatesFileStore({ ...store, updates: nextUpdates.slice(0, 1000) })
}

export async function saveEmailLogRecordServer(entry: OrderEmailLogRecord): Promise<void> {
  const pool = getPgPool()
  if (pool) {
    await ensureStoreTables(pool)
    await pool.query(
      `INSERT INTO storefront_email_log (id, order_id, event_key, source, status, resend_email_id, created_at, payload)
       VALUES ($1, $2, $3, $4, $5, $6, $7::timestamptz, $8::jsonb)
       ON CONFLICT (event_key) DO NOTHING`,
      [
        entry.id,
        entry.orderId,
        entry.eventKey,
        entry.source,
        entry.status,
        entry.resendEmailId,
        entry.createdAt,
        JSON.stringify(entry),
      ],
    )
    return
  }
  const store = readUpdatesFileStore()
  if (entry.eventKey && store.emailLog.some((l) => l.eventKey === entry.eventKey)) return
  writeUpdatesFileStore({ ...store, emailLog: [entry, ...store.emailLog].slice(0, 2000) })
}

export async function updateEmailDeliveryStatusByResendId(
  resendEmailId: string,
  status: EmailDeliveryStatus,
  error?: string | null,
): Promise<{ orderId: string | null }> {
  const pool = getPgPool()
  if (pool) {
    await ensureStoreTables(pool)
    let orderId: string | null = null
    const uRes = await pool.query<{ id: string; payload: OrderUpdateRecord }>(
      `SELECT id, payload FROM storefront_order_updates WHERE resend_email_id = $1`,
      [resendEmailId],
    )
    for (const row of uRes.rows) {
      orderId = row.payload.orderId
      const updated: OrderUpdateRecord = {
        ...row.payload,
        status,
        lastError: error ?? row.payload.lastError,
        updatedAt: new Date().toISOString(),
      }
      await pool.query(
        `UPDATE storefront_order_updates SET status = $2, payload = $3::jsonb WHERE id = $1`,
        [row.id, status, JSON.stringify(updated)],
      )
    }
    const lRes = await pool.query<{ id: string; payload: OrderEmailLogRecord }>(
      `SELECT id, payload FROM storefront_email_log WHERE resend_email_id = $1`,
      [resendEmailId],
    )
    for (const row of lRes.rows) {
      if (!orderId && row.payload.orderId) orderId = row.payload.orderId
      const updated: OrderEmailLogRecord = {
        ...row.payload,
        status,
        error: error ?? row.payload.error,
      }
      await pool.query(
        `UPDATE storefront_email_log SET status = $2, payload = $3::jsonb WHERE id = $1`,
        [row.id, status, JSON.stringify(updated)],
      )
    }
    return { orderId }
  }
  const store = readUpdatesFileStore()
  let orderId: string | null = null
  const nextUpdates = store.updates.map((u) => {
    if (u.resendEmailId !== resendEmailId) return u
    orderId = u.orderId
    return {
      ...u,
      status,
      lastError: error ?? u.lastError,
      updatedAt: new Date().toISOString(),
    }
  })
  const nextLog = store.emailLog.map((l) => {
    if (l.resendEmailId !== resendEmailId) return l
    if (!orderId && l.orderId) orderId = l.orderId
    return { ...l, status, error: error ?? l.error }
  })
  writeUpdatesFileStore({ updates: nextUpdates, emailLog: nextLog })
  return { orderId }
}

export function evaluateOrderUpdateGuards(args: {
  order: WholesaleOrderRecord
  type: OrderUpdateType
  subtype: string
  structuredFields: OrderUpdateStructuredFields
  recentUpdates: OrderUpdateRecord[]
  lastPaymentDetails: OrderUpdateStructuredFields | null
}): { warnings: string[]; blockedReason: string | null; bankDetailsChanged: boolean } {
  const warnings: string[] = []
  let blockedReason: string | null = null
  let bankDetailsChanged = false
  const status = args.order.status || 'pending_payment'

  if (args.order.emailBounced) {
    blockedReason =
      'This customer email previously hard-bounced. Contact the customer by phone or WhatsApp before emailing again.'
  }

  if (args.type === 'payment' && status === 'paid' && args.subtype !== 'payment_received') {
    warnings.push('This order is already marked as Paid. Confirm before sending payment details.')
  }

  if (args.type === 'tracking' && (status === 'cancelled' || status === 'pending_payment')) {
    warnings.push(
      `This order is currently "${status.replace('_', ' ')}". Verify shipment status before sending tracking.`,
    )
  }

  // Duplicate check within 10 minutes
  const tenMinAgo = Date.now() - 10 * 60 * 1000
  const recentSameType = args.recentUpdates.find(
    (u) => u.type === args.type && new Date(u.createdAt).getTime() >= tenMinAgo,
  )
  if (recentSameType) {
    warnings.push(
      `A ${args.type} update was already sent at ${new Date(recentSameType.createdAt).toLocaleTimeString('en-US')}.`,
    )
  }

  // Bank detail fraud check
  if (args.type === 'payment' && args.lastPaymentDetails) {
    const prevAcct = (args.lastPaymentDetails.accountNumber || '').replace(/\s+/g, '')
    const nextAcct = (args.structuredFields.accountNumber || '').replace(/\s+/g, '')
    const prevName = (args.lastPaymentDetails.accountName || '').trim().toLowerCase()
    const nextName = (args.structuredFields.accountName || '').trim().toLowerCase()
    if (
      (nextAcct && prevAcct && nextAcct !== prevAcct) ||
      (nextName && prevName && nextName !== prevName)
    ) {
      bankDetailsChanged = true
      warnings.push(
        'Details differ from your usual payment details (last sent bank account name or number does not match). Double-check before sending.',
      )
    }
  }

  return { warnings, blockedReason, bankDetailsChanged }
}
