import crypto from 'node:crypto'
import { NextResponse } from 'next/server'
import { updateEmailDeliveryStatusByResendId, type EmailDeliveryStatus } from '@/lib/order-updates'
import { patchOrderMetadataServer } from '@/lib/wholesale-server'

export const dynamic = 'force-dynamic'

function verifySvixSignature(rawBody: string, headers: Headers, secret: string): boolean {
  const svixId = headers.get('svix-id') || ''
  const svixTimestamp = headers.get('svix-timestamp') || ''
  const svixSignature = headers.get('svix-signature') || ''
  if (!svixId || !svixTimestamp || !svixSignature) return false

  const cleanedSecret = secret.startsWith('whsec_') ? secret.slice(6) : secret
  const key = Buffer.from(cleanedSecret, 'base64')
  const signedContent = `${svixId}.${svixTimestamp}.${rawBody}`
  const expected = crypto.createHmac('sha256', key).update(signedContent).digest('base64')

  const signatures = svixSignature
    .split(/\s+/)
    .map((part) => part.split(',')[1] || '')
    .filter(Boolean)

  const expectedBuf = Buffer.from(expected, 'utf8')
  return signatures.some((sig) => {
    const sigBuf = Buffer.from(sig, 'utf8')
    return sigBuf.length === expectedBuf.length && crypto.timingSafeEqual(sigBuf, expectedBuf)
  })
}

export async function POST(req: Request) {
  const rawBody = await req.text()
  const webhookSecret = (process.env.RESEND_WEBHOOK_SECRET || '').trim()

  if (webhookSecret && !verifySvixSignature(rawBody, req.headers, webhookSecret)) {
    return NextResponse.json({ error: 'Invalid webhook signature.' }, { status: 401 })
  }

  let event: {
    type?: string
    data?: { email_id?: string; bounce?: { message?: string }; failed?: { reason?: string } }
  }
  try {
    event = JSON.parse(rawBody)
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 })
  }

  const emailId = event.data?.email_id
  if (!emailId || !event.type) {
    return NextResponse.json({ ok: true, ignored: true })
  }

  let nextStatus: EmailDeliveryStatus | null = null
  let errText: string | null = null
  let isHardBounce = false

  switch (event.type) {
    case 'email.delivered':
      nextStatus = 'delivered'
      break
    case 'email.bounced':
      nextStatus = 'bounced'
      errText = event.data?.bounce?.message || 'Email bounced.'
      isHardBounce = true
      break
    case 'email.complained':
      nextStatus = 'complained'
      errText = 'Recipient marked email as spam.'
      break
    case 'email.failed':
    case 'email.delivery_delayed':
      nextStatus = event.type === 'email.failed' ? 'failed' : 'queued'
      errText = event.data?.failed?.reason || null
      break
    default:
      break
  }

  if (!nextStatus) {
    return NextResponse.json({ ok: true, ignored: true })
  }

  const { orderId } = await updateEmailDeliveryStatusByResendId(emailId, nextStatus, errText)
  if (isHardBounce && orderId) {
    await patchOrderMetadataServer(orderId, { emailBounced: true })
  }

  return NextResponse.json({ ok: true, status: nextStatus, orderId })
}
