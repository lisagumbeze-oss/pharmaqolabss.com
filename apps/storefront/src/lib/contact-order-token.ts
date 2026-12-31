import crypto from 'node:crypto'

interface ContactOrderTokenPayload {
  orderNumber: string
  paymentMethod?: string
  iat: number
  exp: number
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000

function getSigningSecret(): string {
  return (
    process.env.CONTACT_TOKEN_SECRET ||
    process.env.ADMIN_SESSION_SECRET ||
    'pharmaqo-contact-order-hmac-v1'
  )
}

export function signContactOrderToken(
  orderNumber: string,
  paymentMethod?: string,
  ttlMs = SEVEN_DAYS_MS,
): string {
  const cleanOrder = orderNumber.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40)
  const now = Date.now()
  const payload: ContactOrderTokenPayload = {
    orderNumber: cleanOrder,
    ...(paymentMethod ? { paymentMethod: paymentMethod.slice(0, 32) } : {}),
    iat: now,
    exp: now + ttlMs,
  }
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url')
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(encoded).digest('base64url')
  return `${encoded}.${sig}`
}

export function verifyContactOrderToken(
  token: string,
): { valid: true; orderNumber: string; paymentMethod?: string } | { valid: false } {
  const clean = (token || '').trim()
  const parts = clean.split('.')
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false }
  }
  const [encoded, sig] = parts
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url')

  const sigBuf = Buffer.from(sig)
  const expBuf = Buffer.from(expectedSig)
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false }
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf-8'),
    ) as ContactOrderTokenPayload
    if (!parsed.orderNumber || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return { valid: false }
    }
    return {
      valid: true,
      orderNumber: parsed.orderNumber,
      paymentMethod: parsed.paymentMethod,
    }
  } catch {
    return { valid: false }
  }
}
