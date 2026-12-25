import { NextResponse } from 'next/server'
import { getAdminSession, hasAdminPermission } from '@/lib/admin-auth'
import {
  CARRIER_CONFIGS,
  getLastPaymentDetailsSentServer,
  isAdminOrderUpdatesEnabled,
  listOrderTimelineServer,
  listOrderUpdatesServer,
} from '@/lib/order-updates'
import { getOrderByIdServer } from '@/lib/wholesale-server'

export const dynamic = 'force-dynamic'

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, no-cache, must-revalidate' }

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  if (!isAdminOrderUpdatesEnabled()) {
    return NextResponse.json(
      { error: 'Admin order updates feature is disabled.' },
      { status: 404, headers: NO_STORE_HEADERS },
    )
  }

  const session = await getAdminSession()
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
  }
  if (!hasAdminPermission(session, 'orders:email_customer')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: NO_STORE_HEADERS })
  }

  const { id } = await context.params
  const order = await getOrderByIdServer(id)
  if (!order) {
    return NextResponse.json(
      { error: 'Order not found.' },
      { status: 404, headers: NO_STORE_HEADERS },
    )
  }

  const [updates, timeline, lastPaymentDetails] = await Promise.all([
    listOrderUpdatesServer(order.id),
    listOrderTimelineServer(order.id),
    getLastPaymentDetailsSentServer(),
  ])

  return NextResponse.json(
    {
      order,
      updates,
      timeline,
      carriers: CARRIER_CONFIGS,
      lastPaymentDetails,
      canConfirmPayment: hasAdminPermission(session, 'orders:confirm_payment'),
    },
    { headers: NO_STORE_HEADERS },
  )
}
