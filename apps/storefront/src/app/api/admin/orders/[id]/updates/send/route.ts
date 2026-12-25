import crypto from 'node:crypto'
import { NextResponse } from 'next/server'
import { getAdminSession, hasAdminPermission } from '@/lib/admin-auth'
import { getAdminNotificationEmail, sendResendEmail } from '@/lib/email-service'
import {
  buildCarrierTrackingUrl,
  buildOrderInvoiceAttachment,
  countRecentOrderUpdatesServer,
  evaluateOrderUpdateGuards,
  getLastPaymentDetailsSentServer,
  getOrderUpdateByIdServer,
  isAdminOrderUpdatesEnabled,
  listOrderUpdatesServer,
  maskAccountNumber,
  ORDER_UPDATE_RATE_LIMIT_PER_ADMIN_HOUR,
  ORDER_UPDATE_RATE_LIMIT_PER_ORDER_HOUR,
  renderOrderUpdateEmail,
  saveEmailLogRecordServer,
  saveOrderUpdateRecordServer,
  validateAttachmentsList,
  validateHttpsUrl,
  verifyPreviewToken,
  type OrderUpdateComposerInput,
  type OrderUpdateRecord,
  type OrderUpdateType,
} from '@/lib/order-updates'
import {
  getOrderByIdServer,
  getWholesalePricingConfigServer,
  getWholesaleSettingsServer,
  patchOrderMetadataServer,
  updateOrderServer,
  type OrderStatus,
} from '@/lib/wholesale-server'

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

  let body: OrderUpdateComposerInput & { previewId?: string; testOnly?: boolean }
  try {
    body = (await req.json()) as OrderUpdateComposerInput & {
      previewId?: string
      testOnly?: boolean
    }
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 })
  }

  if (!body || !VALID_TYPES.has(body.type)) {
    return NextResponse.json({ error: 'Invalid update type.' }, { status: 400 })
  }
  if (!body.updateId || typeof body.updateId !== 'string') {
    return NextResponse.json({ error: 'updateId is required.' }, { status: 400 })
  }
  if (!body.previewId || typeof body.previewId !== 'string') {
    return NextResponse.json(
      { error: 'Mandatory preview step required before sending.' },
      { status: 400 },
    )
  }

  // Idempotency: if already sent with this updateId (and not testOnly), return existing record
  if (!body.testOnly) {
    const existing = await getOrderUpdateByIdServer(body.updateId)
    if (existing) {
      return NextResponse.json({ ok: true, duplicate: true, update: existing })
    }
  }

  // Rate limits
  if (!body.testOnly) {
    const [orderCount, adminCount] = await Promise.all([
      countRecentOrderUpdatesServer({ orderId: order.id, withinMinutes: 60 }),
      countRecentOrderUpdatesServer({ adminUserId: session.email, withinMinutes: 60 }),
    ])
    if (orderCount >= ORDER_UPDATE_RATE_LIMIT_PER_ORDER_HOUR) {
      return NextResponse.json(
        {
          error: `Rate limit reached: maximum ${ORDER_UPDATE_RATE_LIMIT_PER_ORDER_HOUR} updates per order per hour.`,
        },
        { status: 429 },
      )
    }
    if (adminCount >= ORDER_UPDATE_RATE_LIMIT_PER_ADMIN_HOUR) {
      return NextResponse.json(
        {
          error: `Rate limit reached: maximum ${ORDER_UPDATE_RATE_LIMIT_PER_ADMIN_HOUR} updates per admin per hour.`,
        },
        { status: 429 },
      )
    }
  }

  const attCheck = validateAttachmentsList(body.attachments || [])
  if (!attCheck.ok) {
    return NextResponse.json({ error: attCheck.error }, { status: 400 })
  }

  const attachmentsMeta = [...attCheck.metas]
  const attachmentPayloads = [...attCheck.payloads]
  if (body.attachOrderInvoicePdf) {
    const inv = buildOrderInvoiceAttachment(order)
    attachmentsMeta.push(inv.meta)
    attachmentPayloads.push(inv.payload)
  }

  const [pricingConfig, settings, recentUpdates, lastPaymentDetails] = await Promise.all([
    getWholesalePricingConfigServer(),
    getWholesaleSettingsServer(),
    listOrderUpdatesServer(order.id),
    getLastPaymentDetailsSentServer(),
  ])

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

  // Verify preview-to-send integrity
  const previewPayload = verifyPreviewToken(body.previewId)
  if (
    !previewPayload ||
    previewPayload.orderId !== order.id ||
    previewPayload.updateId !== body.updateId ||
    previewPayload.renderedHtmlHash !== rendered.renderedHtmlHash
  ) {
    return NextResponse.json(
      {
        error:
          'Email content changed or preview expired. Please preview the email again before sending.',
      },
      { status: 409 },
    )
  }

  const replyToEmail = getAdminNotificationEmail(settings.notificationEmail)

  // Test-only mode: send strictly to logged-in admin
  if (body.testOnly) {
    const testResult = await sendResendEmail({
      to: session.email,
      replyTo: replyToEmail,
      subject: `[TEST] ${rendered.subject}`,
      html: rendered.html,
      text: rendered.text,
      attachments: attachmentPayloads,
      tags: [{ name: 'category', value: 'order_update_test' }],
    })
    await saveEmailLogRecordServer({
      id: `elog_${crypto.randomBytes(8).toString('hex')}`,
      orderId: order.id,
      eventKey: null,
      source: 'test',
      type: body.type,
      subtype: body.subtype || '',
      subject: `[TEST] ${rendered.subject}`,
      recipient: session.email,
      actorEmail: session.email,
      status: testResult.sent ? 'sent' : testResult.channel === 'skipped' ? 'skipped' : 'failed',
      resendEmailId: testResult.id || null,
      error: testResult.error || null,
      createdAt: new Date().toISOString(),
    })
    return NextResponse.json({ ok: testResult.sent, testResult })
  }

  // Guard checks
  const guards = evaluateOrderUpdateGuards({
    order,
    type: body.type,
    subtype: body.subtype || '',
    structuredFields: body.structuredFields || {},
    recentUpdates,
    lastPaymentDetails,
  })
  if (guards.blockedReason) {
    return NextResponse.json({ error: guards.blockedReason }, { status: 409 })
  }
  if (body.type === 'payment' && body.confirmBankDetailsChecked !== true) {
    return NextResponse.json(
      { error: 'Please confirm that you have checked the payment account details are correct.' },
      { status: 400 },
    )
  }

  // Optional status link — perform status change first and reserve event_key to prevent double emails
  let linkedStatusChange: OrderStatus | null = null
  let reservedEventKey: string | null = null
  if (body.alsoUpdateStatus) {
    if (
      body.alsoUpdateStatus === 'paid' &&
      !hasAdminPermission(session, 'orders:confirm_payment')
    ) {
      return NextResponse.json(
        { error: 'You do not have permission to mark orders as Paid.' },
        { status: 403 },
      )
    }
    const statusRes = await updateOrderServer(order.id, { status: body.alsoUpdateStatus })
    if (!statusRes.ok) {
      return NextResponse.json({ error: statusRes.error }, { status: 400 })
    }
    linkedStatusChange = body.alsoUpdateStatus
    reservedEventKey = `${order.id}:${body.alsoUpdateStatus}:customer`
  }

  // Send strictly to order customer email (no CC/BCC)
  const delivery = await sendResendEmail({
    to: order.customerEmail,
    replyTo: replyToEmail,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    attachments: attachmentPayloads,
    tags: [
      { name: 'category', value: `order_update_${body.type}` },
      { name: 'order_ref', value: order.reference },
    ],
  })

  const now = new Date().toISOString()
  const finalStatus = delivery.sent ? 'sent' : delivery.channel === 'skipped' ? 'skipped' : 'failed'

  // Record immutable update audit entry
  const record: OrderUpdateRecord = {
    id: body.updateId,
    orderId: order.id,
    orderReference: order.reference,
    adminUserId: session.email,
    type: body.type,
    subtype: body.subtype || '',
    structuredFields: body.structuredFields || {},
    note: String(body.note || '')
      .trim()
      .slice(0, 1000),
    subject: rendered.subject,
    recipient: order.customerEmail,
    locale: 'en-US',
    attachments: attachmentsMeta,
    linkedStatusChange,
    copyToAdmin: Boolean(body.copyToAdmin),
    renderedHtmlHash: rendered.renderedHtmlHash,
    renderedHtml: rendered.html,
    renderedText: rendered.text,
    status: finalStatus,
    resendEmailId: delivery.id || null,
    attempts: 1,
    lastError: delivery.error || null,
    createdAt: now,
    updatedAt: now,
  }
  await saveOrderUpdateRecordServer(record)

  // Write to shared email_log (using reservedEventKey when status changed so automatic email is suppressed)
  await saveEmailLogRecordServer({
    id: `elog_${crypto.randomBytes(8).toString('hex')}`,
    orderId: order.id,
    eventKey: reservedEventKey,
    source: 'manual',
    type: body.type,
    subtype: body.subtype || '',
    subject: rendered.subject,
    recipient: order.customerEmail,
    actorEmail: session.email,
    status: finalStatus,
    resendEmailId: delivery.id || null,
    error: delivery.error || null,
    renderedHtml: rendered.html,
    createdAt: now,
  })

  // Write back structured data to the order record
  const fields = body.structuredFields || {}
  if (body.type === 'tracking' && (fields.carrier || fields.trackingNumber)) {
    const trackingUrl =
      validateHttpsUrl(fields.trackingUrl) ||
      buildCarrierTrackingUrl(fields.carrier, fields.trackingNumber)
    await patchOrderMetadataServer(order.id, {
      shipment: {
        carrier: fields.carrier || 'Other',
        trackingNumber: fields.trackingNumber || '',
        trackingUrl,
        shippedDate: fields.shippedDate,
        estimatedDelivery: fields.estimatedDelivery,
        includedLineKeys: fields.includedLineKeys,
        pickupLocation: fields.pickupLocation,
        delayReason: fields.delayReason,
        updatedAt: now,
      },
    })
  } else if (body.type === 'payment') {
    await patchOrderMetadataServer(order.id, {
      paymentInstructionsSent: {
        method: fields.paymentMethod || order.paymentMethod,
        bankName: fields.bankName,
        accountName: fields.accountName,
        accountNumberMasked: maskAccountNumber(fields.accountNumber),
        paymentReference: fields.paymentReference || order.reference,
        dueDate: fields.dueDate,
        sentAt: now,
      },
    })
  } else if (body.type === 'request') {
    await patchOrderMetadataServer(order.id, {
      awaitingCustomerConfirmation: true,
    })
  }

  // Optional separate admin copy email (never CC'd to customer)
  let copyResult = null
  if (body.copyToAdmin) {
    copyResult = await sendResendEmail({
      to: session.email,
      replyTo: replyToEmail,
      subject: `[Copy] ${rendered.subject}`,
      html: rendered.html,
      text: rendered.text,
      attachments: attachmentPayloads,
      tags: [{ name: 'category', value: 'order_update_admin_copy' }],
    })
    await saveEmailLogRecordServer({
      id: `elog_${crypto.randomBytes(8).toString('hex')}`,
      orderId: order.id,
      eventKey: null,
      source: 'copy',
      type: body.type,
      subtype: body.subtype || '',
      subject: `[Copy] ${rendered.subject}`,
      recipient: session.email,
      actorEmail: session.email,
      status: copyResult.sent ? 'sent' : copyResult.channel === 'skipped' ? 'skipped' : 'failed',
      resendEmailId: copyResult.id || null,
      error: copyResult.error || null,
      createdAt: new Date().toISOString(),
    })
  }

  const updatedOrder = await getOrderByIdServer(order.id)
  return NextResponse.json({
    ok: delivery.sent,
    update: record,
    order: updatedOrder,
    delivery,
    copyResult,
  })
}
