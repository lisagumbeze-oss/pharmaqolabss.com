'use client'

import React, { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import rawConfig from '../../seo/social-proof.config.json'
import type { SocialProofNotice } from '@/lib/social-proof'
import { trackSocialProofEvent } from '@/lib/analytics'

const OPT_OUT_SESSION_KEY = 'pharmaqo_social_proof_off_v1'
let cachedNotices: SocialProofNotice[] | null = null

function isExcludedPath(pathname: string, excludePages: string[]): boolean {
  return excludePages.some((p) => pathname === p || pathname.startsWith(`${p}/`))
}

function buildHeadline(item: SocialProofNotice): string {
  if (item.type === 'purchase') {
    if (item.productKind === 'wholesale') {
      return `A buyer in ${item.locationLabel} placed a bulk order for ${item.productName}`
    }
    if (item.productKind === 'promo' && item.promoName) {
      return `Someone in ${item.locationLabel} bought ${item.productName} during ${item.promoName}`
    }
    return `Someone in ${item.locationLabel} bought ${item.productName}`
  }
  return item.productName
}

function buildSubline(item: SocialProofNotice): string {
  if (item.type === 'purchase') {
    return `${item.timeBucket} · Verified purchase`
  }
  return `${item.locationLabel} · ${item.timeBucket}`
}

export default function SocialProofToast() {
  const pathname = usePathname()
  const [visibleItem, setVisibleItem] = useState<SocialProofNotice | null>(null)
  const [muted, setMuted] = useState(false)

  const pausedRef = useRef(false)
  const shownCountRef = useRef(0)
  const shownIdsRef = useRef<Set<string>>(new Set())

  const cfg = rawConfig

  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(OPT_OUT_SESSION_KEY) === '1') {
        setMuted(true)
      }
    } catch {
      // Ignore storage restrictions
    }
  }, [])

  useEffect(() => {
    if (muted || !cfg.enabled || process.env.NEXT_PUBLIC_SOCIAL_PROOF_ENABLED === 'false') {
      setVisibleItem(null)
      return
    }
    if (isExcludedPath(pathname, cfg.excludePages)) {
      setVisibleItem(null)
      return
    }
    if (shownCountRef.current >= cfg.maxPerSession) {
      return
    }

    let cancelled = false
    let showTimer: number | undefined
    let hideTimer: number | undefined
    let nextTimer: number | undefined

    const showNext = (pool: SocialProofNotice[]) => {
      if (cancelled || pausedRef.current || document.hidden) return
      if (shownCountRef.current >= cfg.maxPerSession) return

      const candidate = pool.find(
        (item) => item.productUrl !== pathname && !shownIdsRef.current.has(item.productId),
      )
      if (!candidate) return

      shownIdsRef.current.add(candidate.productId)
      shownCountRef.current += 1
      setVisibleItem(candidate)

      trackSocialProofEvent('social_proof_view', {
        type: candidate.type,
        productKind: candidate.productKind,
        productId: candidate.productId,
      })

      const scheduleHide = () => {
        hideTimer = window.setTimeout(
          () => {
            if (cancelled) return
            if (pausedRef.current) {
              scheduleHide()
              return
            }
            setVisibleItem(null)
            if (shownCountRef.current < cfg.maxPerSession) {
              nextTimer = window.setTimeout(() => showNext(pool), cfg.intervalSeconds * 1000)
            }
          },
          Math.max(3, cfg.displaySeconds) * 1000,
        )
      }

      scheduleHide()
    }

    const startCycle = async () => {
      if (cancelled) return
      let pool = cachedNotices
      if (!pool) {
        try {
          const res = await fetch('/api/social-proof')
          if (!res.ok) return
          const data = (await res.json()) as { enabled?: boolean; items?: SocialProofNotice[] }
          if (!data.enabled || !Array.isArray(data.items) || data.items.length === 0) return
          pool = data.items
          cachedNotices = pool
        } catch {
          return
        }
      }
      if (!cancelled && pool.length > 0) {
        showNext(pool)
      }
    }

    showTimer = window.setTimeout(() => {
      if ('requestIdleCallback' in window) {
        window.requestIdleCallback(() => void startCycle(), { timeout: 2000 })
      } else {
        void startCycle()
      }
    }, cfg.startDelaySeconds * 1000)

    return () => {
      cancelled = true
      if (showTimer) window.clearTimeout(showTimer)
      if (hideTimer) window.clearTimeout(hideTimer)
      if (nextTimer) window.clearTimeout(nextTimer)
    }
  }, [pathname, muted, cfg])

  useEffect(() => {
    if (!visibleItem) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setVisibleItem(null)
        trackSocialProofEvent('social_proof_dismiss', { reason: 'esc' })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [visibleItem])

  if (!visibleItem || muted) return null

  const targetHref = `${visibleItem.productUrl}?utm_source=site&utm_medium=social_proof&utm_campaign=recent_purchase`
  const headline = buildHeadline(visibleItem)
  const subline = buildSubline(visibleItem)

  const handleMuteSession = () => {
    setVisibleItem(null)
    setMuted(true)
    try {
      window.sessionStorage.setItem(OPT_OUT_SESSION_KEY, '1')
    } catch {
      // Ignore
    }
    trackSocialProofEvent('social_proof_dismiss', { reason: 'mute_session' })
  }

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      onMouseEnter={() => {
        pausedRef.current = true
      }}
      onMouseLeave={() => {
        pausedRef.current = false
      }}
      onFocus={() => {
        pausedRef.current = true
      }}
      onBlur={() => {
        pausedRef.current = false
      }}
      className="fixed bottom-[calc(15.5rem+env(safe-area-inset-bottom))] left-4 right-4 sm:right-auto sm:w-[328px] md:bottom-6 md:left-[84px] z-30 rounded-xl border border-[#E3E1DA] bg-white/95 backdrop-blur-sm shadow-lg animate-fade-in-up"
    >
      <div className="flex items-start gap-2 p-2.5">
        <Link
          href={targetHref}
          onClick={() =>
            trackSocialProofEvent('social_proof_click', {
              productId: visibleItem.productId,
              type: visibleItem.type,
            })
          }
          aria-label={`${headline}, ${subline}. View product`}
          className="flex flex-1 min-w-0 items-center gap-3 rounded-lg p-1 hover:bg-paper transition-colors min-h-[44px]"
        >
          <img
            src={visibleItem.productImage}
            alt=""
            width={44}
            height={44}
            className="h-11 w-11 rounded-md object-contain bg-[#ECEAE4] shrink-0"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-[#0E1116] leading-snug line-clamp-2">
              {headline}
            </p>
            <p className="text-[11px] text-[#5B6470] mt-0.5 truncate">{subline}</p>
          </div>
        </Link>

        <div className="flex flex-col items-end shrink-0">
          <button
            type="button"
            onClick={() => {
              setVisibleItem(null)
              trackSocialProofEvent('social_proof_dismiss', { reason: 'close_button' })
            }}
            aria-label="Close notification"
            className="flex h-11 w-11 items-center justify-center rounded-md text-[#5B6470] hover:bg-paper hover:text-[#0E1116] text-xs font-bold"
          >
            ✕
          </button>
          <button
            type="button"
            onClick={handleMuteSession}
            className="text-[10px] text-[#5B6470] underline hover:text-[#0E1116] px-1 pb-1"
          >
            Hide
          </button>
        </div>
      </div>
    </div>
  )
}
