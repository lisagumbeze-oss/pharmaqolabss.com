import { NextResponse } from 'next/server'
import { getProductByHandle, products } from '@/lib/data'
import { verifyInvoiceToken } from '@/lib/invoice-token'
import { checkInquiryRateLimit, sendWholesaleInvoiceEmailServer } from '@/lib/wholesale-server'

export const dynamic = 'force-dynamic'

const NOINDEX_HEADERS = {
  'X-Robots-Tag': 'noindex, nofollow',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
}

function getClientIp(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for')
  if (fwd) return fwd.split(',')[0]?.trim() || 'unknown'
  return req.headers.get('x-real-ip') || 'unknown'
}

interface InvoiceRequestBody {
  recipientEmail?: string
  customerName?: string
  companyName?: string
  notes?: string
  copyToStore?: boolean
  website?: string // honeypot
  items?: { productId: string; variant?: string; quantity: number }[]
}

export async function GET(req: Request) {
  const url = new URL(req.url)
  const token = url.searchParams.get('token') || ''
  const verified = verifyInvoiceToken(token)
  if (!verified.valid) {
    return NextResponse.json(
      { ok: false, expired: verified.expired, error: verified.error },
      { status: verified.expired ? 410 : 400, headers: NOINDEX_HEADERS },
    )
  }

  const restoredItems: { productId: string; variant: string; quantity: number }[] = []
  const warnings: string[] = []

  for (const line of verified.items) {
    const prod = getProductByHandle(line.productId) || products.find((p) => p.id === line.productId)
    if (!prod) {
      warnings.push(`Removed unavailable product (${line.productId}).`)
      continue
    }
    if (prod.stock === 0) {
      warnings.push(`${prod.name} is currently out of stock.`)
      continue
    }
    restoredItems.push({
      productId: prod.id,
      variant: line.variant || 'Standard',
      quantity: Math.max(1, line.quantity),
    })
  }

  return NextResponse.json(
    {
      ok: true,
      items: restoredItems,
      issuedAtIso: verified.issuedAtIso,
      expiresAtIso: verified.expiresAtIso,
      warnings,
    },
    { headers: NOINDEX_HEADERS },
  )
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as InvoiceRequestBody

    // Honeypot check
    if (typeof body.website === 'string' && body.website.trim().length > 0) {
      return NextResponse.json(
        { error: 'Submission rejected.' },
        { status: 400, headers: NOINDEX_HEADERS },
      )
    }

    const email = (body.recipientEmail || '').trim()
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: 'Please enter a valid recipient email address.' },
        { status: 400, headers: NOINDEX_HEADERS },
      )
    }

    const ip = getClientIp(req)
    // Rate limits: 3 per hour per IP and per email address
    if (
      !checkInquiryRateLimit(`inv-ip:${ip}`, 3, 60 * 60_000) ||
      !checkInquiryRateLimit(`inv-email:${email.toLowerCase()}`, 3, 60 * 60_000)
    ) {
      return NextResponse.json(
        { error: 'Invoice email limit reached (max 3 per hour). Please try again later.' },
        { status: 429, headers: NOINDEX_HEADERS },
      )
    }

    if (!Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json(
        { error: 'Please select at least one product before emailing an invoice.' },
        { status: 400, headers: NOINDEX_HEADERS },
      )
    }

    const result = await sendWholesaleInvoiceEmailServer({
      recipientEmail: email,
      customerName: body.customerName,
      companyName: body.companyName,
      notes: body.notes,
      copyToStore: Boolean(body.copyToStore),
      items: body.items,
    })

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400, headers: NOINDEX_HEADERS })
    }

    return NextResponse.json(
      {
        ok: true,
        reference: result.invoice.reference,
        invoice: result.invoice,
        delivery: result.delivery,
      },
      { headers: NOINDEX_HEADERS },
    )
  } catch {
    return NextResponse.json(
      { error: 'Failed to generate and email invoice.' },
      { status: 400, headers: NOINDEX_HEADERS },
    )
  }
}
