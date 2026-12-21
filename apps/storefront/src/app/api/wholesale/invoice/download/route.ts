import { NextResponse } from 'next/server'
import { brand } from '@/lib/brand'
import { getProductByHandle, products } from '@/lib/data'
import { signInvoiceToken } from '@/lib/invoice-token'
import { getStorefrontWholesaleConfig } from '@/lib/wholesale'
import { buildWholesaleInvoiceData, buildWholesaleInvoicePdfBytes } from '@/lib/wholesale-invoice'
import { getWholesaleSettingsServer, sanitizePlainText } from '@/lib/wholesale-server'

export const dynamic = 'force-dynamic'

const NOINDEX_HEADERS = {
  'X-Robots-Tag': 'noindex, nofollow',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
}

interface DownloadInvoiceBody {
  customerName?: string
  companyName?: string
  customerEmail?: string
  notes?: string
  items?: { productId: string; variant?: string; quantity: number }[]
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as DownloadInvoiceBody
    if (!Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json(
        { error: 'Select products with quantity > 0 to create your invoice.' },
        { status: 400, headers: NOINDEX_HEADERS },
      )
    }

    const settings = await getWholesaleSettingsServer()
    const pricingConfig = getStorefrontWholesaleConfig(settings)

    const resolvedItems: {
      product: (typeof products)[number]
      variant: string
      quantity: number
    }[] = []

    for (const rawItem of body.items) {
      if (!rawItem || typeof rawItem.productId !== 'string') continue
      const qty = Math.floor(Number(rawItem.quantity) || 0)
      if (qty <= 0) continue

      const prod =
        getProductByHandle(rawItem.productId) || products.find((p) => p.id === rawItem.productId)
      if (!prod) continue
      resolvedItems.push({
        product: prod,
        variant: sanitizePlainText(rawItem.variant || 'Standard', 60) || 'Standard',
        quantity: qty,
      })
    }

    if (resolvedItems.length === 0) {
      return NextResponse.json(
        { error: 'No valid products selected.' },
        { status: 400, headers: NOINDEX_HEADERS },
      )
    }

    const token = signInvoiceToken(
      resolvedItems.map((it) => ({
        productId: it.product.id,
        variant: it.variant,
        quantity: it.quantity,
      })),
    )
    const resumeUrl = `${brand.url}/wholesale?invoice=${encodeURIComponent(token)}`

    const invoice = buildWholesaleInvoiceData({
      items: resolvedItems,
      config: pricingConfig,
      resumeUrl,
      customerName: sanitizePlainText(body.customerName || '', 120) || undefined,
      companyName: sanitizePlainText(body.companyName || '', 120) || undefined,
      customerEmail: sanitizePlainText(body.customerEmail || '', 160) || undefined,
      notes: sanitizePlainText(body.notes || '', 600) || undefined,
    })

    const pdfBytes = buildWholesaleInvoicePdfBytes(invoice)
    const datePart = invoice.issuedAtIso.slice(0, 10)
    const safeFilename = `Invoice-${brand.name}-${invoice.reference}-${datePart}.pdf`.replace(
      /[^a-zA-Z0-9 ._-]/g,
      '',
    )

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        ...NOINDEX_HEADERS,
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${safeFilename}"`,
        'X-Invoice-Reference': invoice.reference,
        'X-Invoice-Resume-Url': resumeUrl,
      },
    })
  } catch {
    return NextResponse.json(
      { error: 'Failed to generate proforma invoice PDF.' },
      { status: 400, headers: NOINDEX_HEADERS },
    )
  }
}
