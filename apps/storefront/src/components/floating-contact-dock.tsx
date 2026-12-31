'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useCart } from '@/context/cart-context'
import {
  buildContactHref,
  contactChannelsConfig,
  getContactAriaLabel,
  getCurrentContactContext,
  getEnabledChannels,
  isContactExcludedPath,
  subscribeContactContext,
  subscribeOverlayState,
  type ContactChannel,
  type ContactLinkParams,
  type LiveContactContext,
} from '@/lib/contact-channels'
import { trackContactClick } from '@/lib/analytics'

function getChannelSurfaceClasses(channel: ContactChannel): string {
  const style = contactChannelsConfig.iconStyle || 'brand'
  if (style === 'mono') {
    return 'bg-[#0E1116] text-white hover:bg-[#232832]'
  }
  if (style === 'themed') {
    return 'bg-accent text-white hover:bg-accent-hover'
  }
  return channel === 'whatsapp'
    ? 'bg-[#25D366] text-white hover:bg-[#1EBE5D]'
    : 'bg-[#229ED9] text-white hover:bg-[#1A8BC2]'
}

export default function FloatingContactDock() {
  const pathname = usePathname()
  const { isOpen: isCartOpen, items } = useCart()
  const [showBackToTop, setShowBackToTop] = useState(false)
  const [liveContext, setLiveContext] = useState<LiveContactContext | null>(() =>
    getCurrentContactContext(),
  )
  const [openOverlays, setOpenOverlays] = useState<Record<string, boolean>>({})
  const [hasModalInDom, setHasModalInDom] = useState(false)
  const [pageTitle, setPageTitle] = useState('')

  const channels = getEnabledChannels()
  const dockCfg = contactChannelsConfig.dock
  const excluded = isContactExcludedPath(pathname || '')

  // Track document title on navigation
  useEffect(() => {
    setPageTitle(typeof document !== 'undefined' ? document.title.split('|')[0]?.trim() || '' : '')
  }, [pathname])

  // Subscribe to live product/wholesale/order context updates
  useEffect(() => {
    setLiveContext(getCurrentContactContext())
    return subscribeContactContext((ctx) => setLiveContext(ctx))
  }, [])

  // Subscribe to explicit overlay events (mobile menu, drawers, modals)
  useEffect(() => {
    return subscribeOverlayState(({ id, open }) => {
      setOpenOverlays((prev) => {
        if (Boolean(prev[id]) === open) return prev
        return { ...prev, [id]: open }
      })
    })
  }, [])

  // Detect any aria-modal dialog in the DOM so dock hides behind modals
  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return
    const checkModal = () => {
      setHasModalInDom(Boolean(document.querySelector('[role="dialog"][aria-modal="true"]')))
    }
    checkModal()
    const observer = new MutationObserver(checkModal)
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-modal', 'role'],
    })
    return () => observer.disconnect()
  }, [])

  // IntersectionObserver on top sentinel (300px) — no scroll listener
  useEffect(() => {
    if (!dockCfg?.backToTop || typeof IntersectionObserver === 'undefined') return
    const sentinel = document.getElementById('dock-scroll-sentinel')
    if (!sentinel) return

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (entry) {
          setShowBackToTop(!entry.isIntersecting)
        }
      },
      { threshold: 0 },
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [dockCfg?.backToTop])

  const dockLinkParams = useMemo<Omit<ContactLinkParams, 'location'>>(() => {
    if (liveContext?.context === 'product' && liveContext.productId) {
      return {
        context: 'product',
        productId: liveContext.productId,
        variant: liveContext.variant,
        quantity: liveContext.quantity,
      }
    }
    if (liveContext?.context === 'order' && liveContext.orderToken) {
      return {
        context: 'order',
        orderToken: liveContext.orderToken,
      }
    }
    if (liveContext?.context === 'wholesale') {
      return {
        context: 'wholesale',
        items: liveContext.items,
        category: liveContext.category,
        invoiceNumber: liveContext.invoiceNumber,
      }
    }
    if ((pathname === '/cart' || pathname === '/checkout') && items.length > 0) {
      return {
        context: 'cart',
        items: items.slice(0, 10).map((it) => ({
          productId: it.id,
          quantity: it.quantity,
          variant: it.variant,
        })),
      }
    }
    if (pathname === '/how-to-pay-with-crypto') {
      return { context: 'crypto' }
    }
    return {
      context: 'general',
      path: pathname || '/',
      pageTitle: pageTitle || undefined,
    }
  }, [liveContext, pathname, items, pageTitle])

  const anyOverlayOpen = isCartOpen || hasModalInDom || Object.values(openOverlays).some(Boolean)

  if (!contactChannelsConfig.enabled || excluded || anyOverlayOpen) {
    return null
  }
  if (channels.length === 0 && !dockCfg?.backToTop) {
    return null
  }

  const handleBackToTop = () => {
    const prefersReduced =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: prefersReduced ? 'auto' : 'smooth' })
    const topEl = document.getElementById('page-top')
    if (topEl) {
      topEl.focus({ preventScroll: true })
    }
  }

  const sideStyle =
    dockCfg?.side === 'right'
      ? { right: 'var(--floating-side-offset, 16px)' }
      : { left: 'var(--floating-side-offset, 16px)' }

  const activeProductName = liveContext?.context === 'product' ? liveContext.productName : undefined

  return (
    <aside
      aria-label="Chat with us and back to top"
      style={{
        ...sideStyle,
        bottom: 'calc(var(--floating-bottom-offset, 5rem) + env(safe-area-inset-bottom))',
      }}
      className="fixed z-30 flex flex-col items-center gap-2.5"
    >
      {channels.map((ch) => {
        const href = buildContactHref(ch, { ...dockLinkParams, location: 'dock' })
        const label = getContactAriaLabel(ch, activeProductName)
        return (
          <a
            key={ch}
            href={href}
            target="_blank"
            rel="noopener noreferrer nofollow"
            aria-label={label}
            title={label}
            onClick={() =>
              trackContactClick({
                channel: ch,
                location: 'dock',
                product_id: dockLinkParams.productId,
                category: liveContext?.category || dockLinkParams.category,
                page_type: dockLinkParams.context || 'general',
              })
            }
            className={`flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-full shadow-md transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-accent ${getChannelSurfaceClasses(ch)}`}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
              <use href={ch === 'whatsapp' ? '#icon-whatsapp' : '#icon-telegram'} />
            </svg>
          </a>
        )
      })}

      {/* Reserved slot for Back to top so chat icons never jump */}
      {dockCfg?.backToTop && (
        <div className="h-11 w-11 sm:h-12 sm:w-12">
          <button
            type="button"
            onClick={handleBackToTop}
            aria-label="Back to top"
            title="Back to top"
            aria-hidden={!showBackToTop}
            tabIndex={showBackToTop ? 0 : -1}
            className={`flex h-full w-full items-center justify-center rounded-full border border-[#E3E1DA] bg-white text-[#0E1116] shadow-md transition-[opacity,transform,background-color,color,border-color] duration-150 hover:-translate-y-0.5 hover:bg-accent hover:text-white hover:border-accent focus-visible:outline-2 focus-visible:outline-accent ${
              showBackToTop ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
            }`}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 19V5" />
              <path d="m5 12 7-7 7 7" />
            </svg>
          </button>
        </div>
      )}
    </aside>
  )
}
