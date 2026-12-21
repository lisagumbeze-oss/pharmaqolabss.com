import crypto from 'node:crypto'

export interface InvoiceTokenLine {
  productId: string
  variant: string
  quantity: number
}

interface InvoiceTokenPayload {
  items: InvoiceTokenLine[]
  iat: number
  exp: number
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000

function getSigningSecret(): string {
  return (
    process.env.INVOICE_SIGNING_SECRET ||
    process.env.ADMIN_SESSION_SECRET ||
    'pharmaqo-proforma-invoice-hmac-v1'
  )
}

export function signInvoiceToken(items: InvoiceTokenLine[], ttlMs = SEVEN_DAYS_MS): string {
  const now = Date.now()
  const payload: InvoiceTokenPayload = {
    items: items.map((it) => ({
      productId: it.productId,
      variant: it.variant || 'Standard',
      quantity: Math.max(1, Math.floor(it.quantity)),
    })),
    iat: now,
    exp: now + ttlMs,
  }
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url')
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(encoded).digest('base64url')
  return `${encoded}.${sig}`
}

export function verifyInvoiceToken(
  token: string,
):
  | { valid: true; items: InvoiceTokenLine[]; issuedAtIso: string; expiresAtIso: string }
  | { valid: false; expired: boolean; error: string } {
  const clean = (token || '').trim()
  const parts = clean.split('.')
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, expired: false, error: 'Invalid invoice token format.' }
  }
  const [encoded, sig] = parts
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url')

  const sigBuf = Buffer.from(sig)
  const expBuf = Buffer.from(expectedSig)
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, expired: false, error: 'Invalid or tampered invoice token.' }
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf-8'),
    ) as InvoiceTokenPayload
    if (!Array.isArray(parsed.items) || typeof parsed.exp !== 'number') {
      return { valid: false, expired: false, error: 'Malformed invoice token payload.' }
    }
    if (Date.now() > parsed.exp) {
      return { valid: false, expired: true, error: 'This proforma invoice link has expired.' }
    }
    return {
      valid: true,
      items: parsed.items,
      issuedAtIso: new Date(parsed.iat || Date.now()).toISOString(),
      expiresAtIso: new Date(parsed.exp).toISOString(),
    }
  } catch {
    return { valid: false, expired: false, error: 'Could not decode invoice token.' }
  }
}
