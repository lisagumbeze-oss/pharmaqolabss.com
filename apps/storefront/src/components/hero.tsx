'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Layers,
  Search,
  ShieldCheck,
  Truck,
  Wallet,
  X,
} from 'lucide-react'
import { categories, products } from '@/lib/data'
import { useCart } from '@/context/cart-context'
import {
  formatWholesalePrice,
  getProductFromPriceMinor,
  getProductUnitPrice,
} from '@/lib/wholesale'
import { TubGraphic } from '@pharmaqo/ui'

const QUICK_CATEGORY_SLUGS = [
  'pharmagrade',
  'injectable-steroids',
  'oral-steroids',
  'sarms',
  'pct',
  'testosterone',
]

export default function Hero() {
  const { addItem, wholesaleConfig } = useCart()
  const featured = useMemo(() => products.filter((p) => Boolean(p.image)).slice(0, 5), [])
  const [activeIndex, setActiveIndex] = useState(0)
  const [addedId, setAddedId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [searchFocused, setSearchFocused] = useState(false)
  const searchBoxRef = useRef<HTMLDivElement>(null)

  const activeProduct = featured[activeIndex] ?? products[0]
  const maxDiscount = wholesaleConfig.tiers.reduce((m, t) => Math.max(m, t.discountPercent), 0)

  const bulkSample = activeProduct
    ? getProductUnitPrice(activeProduct, wholesaleConfig.moq, wholesaleConfig)
    : null
  const lowestBulkMinor = activeProduct
    ? getProductFromPriceMinor(activeProduct, wholesaleConfig)
    : 0

  const quickCategories = useMemo(
    () =>
      QUICK_CATEGORY_SLUGS.map((slug) => categories.find((c) => c.slug === slug)).filter(
        (c): c is NonNullable<typeof c> => Boolean(c),
      ),
    [],
  )

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (q.length < 2) return []
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.servingSize.toLowerCase().includes(q),
      )
      .slice(0, 5)
  }, [query])

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchFocused(false)
      }
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSearchFocused(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleKey)
    }
  }, [])

  const handlePrev = () => {
    if (featured.length === 0) return
    setActiveIndex((prev) => (prev - 1 + featured.length) % featured.length)
  }

  const handleNext = () => {
    if (featured.length === 0) return
    setActiveIndex((prev) => (prev + 1) % featured.length)
  }

  const handleQuickAdd = () => {
    if (!activeProduct) return
    addItem({
      id: activeProduct.id,
      name: activeProduct.name,
      price: activeProduct.price,
      baseUnitPrice: activeProduct.price,
      image: activeProduct.image,
      variant: 'Standard',
    })
    setAddedId(activeProduct.id)
    window.setTimeout(() => {
      setAddedId((cur) => (cur === activeProduct.id ? null : cur))
    }, 1500)
  }

  const showDropdown = searchFocused && query.trim().length >= 2

  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-white via-[#F9F8F5] to-[#F6F5F1] text-[#0E1116] border-b border-[#E3E1DA]">
      {/* Architectural light-canvas dot grid & soft ambient accents */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(#5d026114_1px,transparent_1px)] [background-size:24px_24px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 -left-24 h-[420px] w-[420px] rounded-full bg-[#D98CE6]/20 blur-[110px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-28 right-0 h-[380px] w-[380px] rounded-full bg-[#19C3A6]/15 blur-[110px]"
      />

      <div className="relative z-10 max-w-[1280px] mx-auto px-4 sm:px-8 py-8 sm:py-14 lg:py-16 grid gap-8 lg:gap-12 lg:grid-cols-12 items-center">
        {/* ── Left Column: Light-Canvas Editorial + Instant Search + Mobile-First CTAs ── */}
        <div className="lg:col-span-7 flex flex-col gap-5 sm:gap-6">
          <div className="inline-flex w-fit items-center gap-2.5 rounded-full border border-[#E3E1DA] bg-white px-3.5 py-1.5 shadow-sm">
            <span className="relative flex h-2 w-2 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#19C3A6] opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-[#19C3A6]" />
            </span>
            <span className="font-display text-[11px] sm:text-xs font-bold uppercase tracking-[0.14em] text-[#0E1116]">
              USA Direct Fulfillment · Worldwide Shipping
            </span>
          </div>

          <h1 className="font-display font-bold text-4xl sm:text-5xl lg:text-[58px] leading-[0.95] tracking-tight uppercase text-[#0E1116]">
            Pharmaceutical Grade.
            <span className="block text-[#5D0261]">Lab Verified.</span>
            <span className="block text-[#0E1116]">Shipped USA &amp; Worldwide.</span>
          </h1>

          <p className="text-sm sm:text-lg leading-relaxed text-[#3D4650] max-w-[560px]">
            Shop {products.length} lab-tested Pharmaqo Labs formulations across {categories.length}{' '}
            categories in USD — with public ISO/IEC 17025 batch reports and automatic wholesale
            savings up to {maxDiscount}%.
          </p>

          {/* Instant Live Product Search */}
          <div ref={searchBoxRef} className="relative max-w-[560px] w-full">
            <div className="relative flex items-center">
              <Search
                size={18}
                aria-hidden="true"
                className="pointer-events-none absolute left-4 text-[#5B6470]"
              />
              <input
                type="search"
                value={query}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setSearchFocused(true)
                }}
                placeholder="Search products, compounds, or categories (e.g. Anavar, Test)..."
                aria-label="Search Pharmaqo products"
                className="w-full h-12 sm:h-[52px] pl-11 pr-11 rounded-xl border border-[#D4D1C7] bg-white text-sm text-[#0E1116] placeholder:text-[#5B6470] shadow-sm focus:border-accent focus:outline-none"
              />
              {query.length > 0 && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 w-8 h-8 rounded-lg flex items-center justify-center text-[#5B6470] hover:text-[#0E1116] hover:bg-[#F6F5F1]"
                >
                  <X size={16} />
                </button>
              )}
            </div>

            {showDropdown && (
              <div
                role="listbox"
                aria-label="Search results"
                className="absolute left-0 right-0 top-[calc(100%+8px)] z-30 rounded-xl border border-[#E3E1DA] bg-white shadow-xl overflow-hidden divide-y divide-[#F1EFE9]"
              >
                {searchResults.length > 0 ? (
                  <>
                    {searchResults.map((item) => (
                      <Link
                        key={item.id}
                        href={`/product/${item.handle}`}
                        onClick={() => setSearchFocused(false)}
                        className="flex items-center gap-3 px-4 py-2.5 hover:bg-[#F9F8F5] transition-colors"
                      >
                        <div className="w-10 h-10 rounded-lg bg-[#F6F5F1] flex items-center justify-center shrink-0 p-1 overflow-hidden">
                          {item.image ? (
                            <Image
                              src={item.image}
                              alt=""
                              width={36}
                              height={36}
                              className="max-h-full max-w-full w-auto h-auto object-contain"
                            />
                          ) : (
                            <TubGraphic tubColor="#5D0261" size="sm" className="h-7" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-[#0E1116] truncate">
                            {item.name}
                          </div>
                          <div className="text-xs text-[#5B6470] truncate">{item.category}</div>
                        </div>
                        <span className="text-sm font-bold text-[#5D0261] shrink-0">
                          {formatWholesalePrice(item.price, wholesaleConfig)}
                        </span>
                      </Link>
                    ))}
                    <Link
                      href="/shop"
                      onClick={() => setSearchFocused(false)}
                      className="flex items-center justify-between px-4 py-2.5 bg-[#F9F8F5] text-xs font-display font-bold uppercase tracking-wider text-[#5D0261] hover:bg-[#F5EAF8] transition-colors"
                    >
                      <span>View all products in catalog</span>
                      <ArrowRight size={14} />
                    </Link>
                  </>
                ) : (
                  <div className="px-4 py-3.5 text-xs text-[#5B6470] flex items-center justify-between gap-3">
                    <span>No matching formulations for &ldquo;{query.trim()}&rdquo;.</span>
                    <Link
                      href="/shop"
                      onClick={() => setSearchFocused(false)}
                      className="font-semibold text-[#5D0261] underline shrink-0"
                    >
                      Browse all →
                    </Link>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 1-Tap Quick-Category Chips (horizontally scrollable on mobile) */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1">
            {quickCategories.map((cat) => {
              const isPharmagrade = cat.slug === 'pharmagrade'
              return (
                <Link
                  key={cat.slug}
                  href={`/category/${cat.slug}`}
                  className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all shrink-0 ${
                    isPharmagrade
                      ? 'bg-[#0E1116] text-white border border-[#0E1116] hover:bg-[#5D0261] hover:border-[#5D0261]'
                      : 'bg-white text-[#0E1116] border border-[#E3E1DA] hover:border-[#5D0261] hover:text-[#5D0261]'
                  }`}
                >
                  {isPharmagrade && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#19C3A6]" aria-hidden="true" />
                  )}
                  {cat.name}
                </Link>
              )
            })}
          </div>

          {/* Mobile-First CTAs */}
          <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-3 pt-1">
            <Link
              href="/shop"
              className="group inline-flex items-center justify-center gap-2.5 min-h-[52px] px-7 bg-[#5D0261] text-white font-display font-bold text-sm uppercase tracking-wider rounded-xl hover:bg-[#47014A] transition-all shadow-[0_8px_22px_rgba(93,2,97,0.28)]"
            >
              Shop All Products
              <ArrowRight
                size={16}
                className="transition-transform duration-150 group-hover:translate-x-1"
              />
            </Link>

            {wholesaleConfig.enabled && (
              <Link
                href="/wholesale"
                className="inline-flex items-center justify-center gap-2 min-h-[52px] px-7 border-[1.5px] border-[#0E1116] bg-white text-[#0E1116] font-display font-bold text-sm uppercase tracking-wider rounded-xl hover:bg-[#0E1116] hover:text-white transition-all"
              >
                <Layers size={16} />
                Wholesale Bulk (−{maxDiscount}%)
              </Link>
            )}

            <Link
              href="/lab-test"
              className="inline-flex items-center justify-center sm:justify-start gap-1.5 min-h-[44px] px-2 text-xs font-semibold uppercase tracking-wider text-[#3D4650] hover:text-[#5D0261] transition-colors"
            >
              <ShieldCheck size={16} className="text-[#5D0261]" />
              Verify Lab Reports
            </Link>
          </div>
        </div>

        {/* ── Right Column: Dark-Ink Bento Product Spotlight + 2-Tile Feature Strip ── */}
        {activeProduct && (
          <div className="lg:col-span-5 flex flex-col gap-3">
            {/* Dark-Ink Spotlight Card */}
            <div className="relative rounded-2xl border border-[#2B3440] bg-[#0E1116] text-[#F6F5F1] p-5 sm:p-6 shadow-xl">
              {/* Header Row: Badges + Prev/Next Controls */}
              <div className="flex items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1A2029] border border-[#2B3440] px-2.5 py-1 text-[11px] font-semibold text-[#F6F5F1] truncate max-w-[160px]">
                    <CheckCircle2 size={12} className="text-[#D98CE6] shrink-0" />
                    <span className="truncate">{activeProduct.category}</span>
                  </span>
                  <span className="inline-flex items-center rounded-full bg-[#19C3A6]/15 border border-[#19C3A6]/40 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#19C3A6]">
                    ISO 17025 Verified
                  </span>
                </div>

                {featured.length > 1 && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handlePrev}
                      aria-label="Previous featured product"
                      className="w-9 h-9 rounded-full border border-[#2B3440] bg-[#1A2029] flex items-center justify-center text-[#F6F5F1] hover:border-[#D98CE6] hover:text-[#D98CE6] transition-colors"
                    >
                      <ChevronLeft size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={handleNext}
                      aria-label="Next featured product"
                      className="w-9 h-9 rounded-full border border-[#2B3440] bg-[#1A2029] flex items-center justify-center text-[#F6F5F1] hover:border-[#D98CE6] hover:text-[#D98CE6] transition-colors"
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                )}
              </div>

              {/* Crisp Light Product Stage */}
              <Link
                href={`/product/${activeProduct.handle}`}
                className="group relative flex h-56 sm:h-64 w-full items-center justify-center rounded-xl bg-white p-5 overflow-hidden"
              >
                {bulkSample && (
                  <span className="absolute top-3 right-3 z-10 rounded-full bg-[#F5EAF8] border border-[#5D0261]/25 px-3 py-1 text-[11px] font-bold text-[#5D0261]">
                    {wholesaleConfig.moq}+ Bulk:{' '}
                    {formatWholesalePrice(bulkSample.unitPriceMinor, wholesaleConfig)}
                  </span>
                )}
                {activeProduct.image ? (
                  <Image
                    src={activeProduct.image}
                    alt={activeProduct.name}
                    width={260}
                    height={240}
                    priority
                    className="max-h-full max-w-full w-auto h-auto object-contain transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <TubGraphic tubColor="#5D0261" size="xl" className="h-44" />
                )}
              </Link>

              {/* Details & Instant Actions */}
              <div className="mt-4 flex flex-col gap-3">
                <div>
                  <Link
                    href={`/product/${activeProduct.handle}`}
                    className="font-display font-bold text-lg sm:text-xl uppercase tracking-wide text-white hover:text-[#D98CE6] transition-colors line-clamp-1"
                  >
                    {activeProduct.name}
                  </Link>
                  <p className="text-xs text-[#9CA3AF] line-clamp-1 mt-0.5">
                    {activeProduct.servingSize}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#2B3440]">
                  <div>
                    <div className="text-xl font-bold text-white">
                      {formatWholesalePrice(activeProduct.price, wholesaleConfig)}
                    </div>
                    <div className="text-[11px] text-[#D98CE6] font-medium">
                      From {formatWholesalePrice(lowestBulkMinor, wholesaleConfig)} at 100+
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Link
                      href={`/product/${activeProduct.handle}`}
                      className="inline-flex items-center justify-center min-h-[44px] px-4 rounded-lg border border-[#3A4452] text-xs font-display font-bold uppercase tracking-wider text-[#F6F5F1] hover:border-[#D98CE6] transition-colors"
                    >
                      Specs
                    </Link>
                    <button
                      type="button"
                      onClick={handleQuickAdd}
                      className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-5 rounded-lg font-display font-bold text-xs uppercase tracking-wider transition-colors ${
                        addedId === activeProduct.id
                          ? 'bg-[#19C3A6] text-[#0E1116]'
                          : 'bg-[#5D0261] text-white hover:bg-[#690278]'
                      }`}
                    >
                      {addedId === activeProduct.id ? (
                        <>
                          Added <Check size={14} />
                        </>
                      ) : (
                        'Add'
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Compact Indicator Strip */}
              {featured.length > 1 && (
                <div
                  className="mt-4 flex items-center justify-center gap-1.5"
                  role="tablist"
                  aria-label="Featured products"
                >
                  {featured.map((item, idx) => {
                    const isSelected = idx === activeIndex
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        aria-label={`Spotlight ${item.name}`}
                        onClick={() => setActiveIndex(idx)}
                        className={`h-2 rounded-full transition-all ${
                          isSelected ? 'w-6 bg-[#D98CE6]' : 'w-2 bg-[#3A4452] hover:bg-[#5B6470]'
                        }`}
                      />
                    )
                  })}
                </div>
              )}
            </div>

            {/* 2-Tile Bento Feature Strip */}
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-[#E3E1DA] bg-white p-3.5 sm:p-4 shadow-sm flex items-start gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-[#F5EAF8] text-[#5D0261] flex items-center justify-center shrink-0">
                  <Wallet size={16} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="font-display font-bold text-xs sm:text-sm uppercase text-[#0E1116]">
                    Crypto 5% Off
                  </div>
                  <p className="text-[11px] leading-snug text-[#5B6470] mt-0.5">
                    $100 min order · Crypto (5% off), Chime, Bank, Zelle, Gift Card
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-[#5D0261]/20 bg-[#F5EAF8] p-3.5 sm:p-4 shadow-sm flex items-start gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-[#5D0261] text-white flex items-center justify-center shrink-0">
                  <Truck size={16} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="font-display font-bold text-xs sm:text-sm uppercase text-[#0E1116]">
                    Fast USA Dispatch
                  </div>
                  <p className="text-[11px] leading-snug text-[#3D4650] mt-0.5">
                    USPS $15 · Express $35 · Worldwide
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
