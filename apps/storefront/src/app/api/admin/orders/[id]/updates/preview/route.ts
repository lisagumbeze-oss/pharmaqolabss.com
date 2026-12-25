import { NextResponse } from 'next/server'
import { getAdminSession, hasAdminPermission } from '@/lib/admin-auth'
import {
  buildOrderInvoiceAttachment,
  evaluateOrderUpdateGuards,
  getLastPaymentDetailsSentServer,
  isAdminOrderUpdatesEnabled,
  listOrderUpdatesServer,
  maskEmail,
  renderOrderUpdateEmail,
  signPreviewToken,
  validateAttachmentsList,
  type OrderUpdateComposerInput,
  type OrderUpdateType,
} from '@/lib/order-updates'
import { getOrderByIdServer, getWholesalePricingConfigServer } from '@/lib/wholesale-server'

export const dynamic = 'force-dynamic'

const VALID_TYPES = new Set<OrderUpdateType>(['payment', 'tracking', 'message', 'request'])

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  if (!isAdminOrderUpdatesEnabled()) {
    return NextResponse.json({ error: 'Admin order updates feature is disabled.' }, { status: 404 })
  }

  const session = await getAdminSession()
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  if (!hasAdminPermission(session, 'orders:email_customer')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { id } = await context.params
  const order = await getOrderByIdServer(id)
  if (!order) {
    return NextResponse.json({ error: 'Order not found.' }, { status: 404 })
  }

  let body: OrderUpdateComposerInput
  try {
    body = (await req.json()) as OrderUpdateComposerInput
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 })
  }

  if (!body || !VALID_TYPES.has(body.type)) {
    return NextResponse.json({ error: 'Invalid update type.' }, { status: 400 })
  }
  if (!body.updateId || typeof body.updateId !== 'string') {
    return NextResponse.json({ error: 'updateId is required.' }, { status: 400 })
  }

  const attCheck = validateAttachmentsList(body.attachments || [])
  if (!attCheck.ok) {
    return NextResponse.json({ error: attCheck.error }, { status: 400 })
  }

  const attachmentsMeta = [...attCheck.metas]
  if (body.attachOrderInvoicePdf) {
    const inv = buildOrderInvoiceAttachment(order)
    attachmentsMeta.push(inv.meta)
  }

  const [pricingConfig, recentUpdates, lastPaymentDetails] = await Promise.all([
    getWholesalePricingConfigServer(),
    listOrderUpdatesServer(order.id),
    getLastPaymentDetailsSentServer(),
  ])

  const guards = evaluateOrderUpdateGuards({
    order,
    type: body.type,
    subtype: body.subtype || '',
    structuredFields: body.structuredFields || {},
    recentUpdates,
    lastPaymentDetails,
  })

  const rendered = renderOrderUpdateEmail(
    order,
    {
      type: body.type,
      subtype: body.subtype || '',
      subject: body.subject,
      note: body.note,
      structuredFields: body.structuredFields || {},
      attachmentsMeta,
    },
    pricingConfig,
  )

  const previewId = signPreviewToken({
    orderId: order.id,
    updateId: body.updateId,
    renderedHtmlHash: rendered.renderedHtmlHash,
  })

  return NextResponse.json({
    previewId,
    renderedHtmlHash: rendered.renderedHtmlHash,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    recipient: {
      name: order.customerName,
      email: order.customerEmail,
      masked: maskEmail(order.customerEmail),
    },
    warnings: guards.warnings,
    blockedReason: guards.blockedReason,
    bankDetailsChanged: guards.bankDetailsChanged,
    attachmentsMeta,
  })
}
