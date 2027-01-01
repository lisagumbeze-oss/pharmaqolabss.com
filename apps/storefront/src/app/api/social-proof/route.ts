import { NextResponse } from 'next/server'
import { listOrdersServer } from '@/lib/wholesale-server'
import {
  buildSanitizedSocialProofNotices,
  getSocialProofConfig,
  type SocialProofNotice,
} from '@/lib/social-proof'

export const dynamic = 'force-dynamic'

let cachedPayload: {
  expiresAt: number
  data: {
    enabled: boolean
    mode: 'purchases' | 'fallback' | 'off'
    items: SocialProofNotice[]
  }
} | null = null

const CACHE_TTL_MS = 3 * 60 * 1000 // 3 minutes

export async function GET() {
  const config = getSocialProofConfig()
  if (!config.enabled) {
    return NextResponse.json(
      { enabled: false, mode: 'off', items: [] },
      { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=3600' } },
    )
  }

  const now = Date.now()
  if (cachedPayload && cachedPayload.expiresAt > now) {
    return NextResponse.json(cachedPayload.data, {
      headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=3600' },
    })
  }

  try {
    const orders = await listOrdersServer()
    const result = buildSanitizedSocialProofNotices(orders, config, now)
    const data = {
      enabled: result.mode !== 'off',
      mode: result.mode,
      items: result.items,
    }
    cachedPayload = { expiresAt: now + CACHE_TTL_MS, data }
    return NextResponse.json(data, {
      headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=3600' },
    })
  } catch {
    const fallback = buildSanitizedSocialProofNotices([], config, now)
    return NextResponse.json(
      { enabled: fallback.mode !== 'off', mode: fallback.mode, items: fallback.items },
      { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=3600' } },
    )
  }
}
