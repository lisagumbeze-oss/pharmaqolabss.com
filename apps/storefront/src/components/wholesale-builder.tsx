'use client'

import React, { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { ShoppingBag } from 'lucide-react'
import { useCart } from '@/context/cart-context'
import { categories, products } from '@/lib/data'
import {
  formatWholesalePrice,
  getProductLineTotal,
  getProductNextTier,
  isWholesaleProduct,
  priceStorefrontCart,
  resolveVariantBasePriceMinor,
  STOREFRONT_SIZES,
} from '@/lib/wholesale'
import { trackWholesaleEvent } from '@/lib/analytics'
import { TubGraphic } from '@pharmaqo/ui'
import WholesaleInvoiceActions from './wholesale-invoice-actions'
import ContactChannelButtons from './contact-channel-buttons'
import { publishContactContext } from '@/lib/contact-channels'

export default function BulkOrderBuilder() {
  const router = useRouter()
  const { addManyItems, itemCount, wholesaleConfig } = useCart()
  const [search, setSearch] = useState('')
  const [activeCategory, setActiveCategory] = useState<string>('all')
  const [quantities, setQuantities] = useState<Record<string, number>>({})
  const [variants, setVariants] = useState<Record<string, string>>({})
  const [showCsvPanel, setShowCsvPanel] = useState(false)
  const [csvInput, setCsvInput] = useState('')
  const [csvMessage, setCsvMessage] = useState<string | null>(null)
  const [addedFeedback, setAddedFeedback] = useState<string | null>(null)
  const [resumeNotice, setResumeNotice] = useState<string | null>(null)

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('invoice')
    if (!token) return
    let cancelled = false
    fetch(`/api/wholesale/invoice?token=${encodeURIComponent(token)}`)
      .then((r) => r.json())
      .then(
        (data: {
          ok?: boolean
          error?: string
          warnings?: string[]
          items?: { productId: string; variant?: string; quantity: number }[]
        }) => {
          if (cancelled) return
          if (!data.ok || !Array.isArray(data.items)) {
            setResumeNotice(data.error || 'Could not restore proforma invoice selection.')
            return
          }
          const nextQty: Record<string, number> = {}
          const nextVar: Record<string, string> = {}
          for (const it of data.items) {
            nextQty[it.productId] = (nextQty[it.productId] || 0) + it.quantity
            if (it.variant) nextVar[it.productId] = it.variant
          }
          setQuantities(nextQty)
          setVariants((prev) => ({ ...prev, ...nextVar }))
          const warnText =
            data.warnings && data.warnings.length > 0 ? ` (${data.warnings.join(' ')})` : ''
          setResumeNotice(
            `Restored ${data.items.length} line item(s) from your proforma invoice at live storefront prices.${warnText}`,
          )
          trackWholesaleEvent('invoice_resume', { lineCount: data.items.length })
        },
      )
      .catch(() => {
        if (!cancelled) setResumeNotice('Could not restore proforma invoice selection.')
      })
    return () => {
      cancelled = true
    }
  }, [])

  const eligibleProducts = useMemo(
    () => products.filter((p) => isWholesaleProduct(p, wholesaleConfig)),
    [wholesaleConfig],
  )

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase()
    return eligibleProducts.filter((p) => {
      if (activeCategory !== 'all' && p.categorySlug !== activeCategory) {
        return false
      }
      if (q) {
        return (
          p.name.toLowerCase().includes(q) ||
          p.handle.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.servingSize.toLowerCase().includes(q)
        )
      }
      return true
    })
  }, [eligibleProducts, activeCategory, search])

  const setProductQty = (id: string, rawQty: number, stock?: number | null) => {
    const clean = Math.max(0, Math.floor(rawQty))
    const capped = typeof stock === 'number' && stock > 0 ? Math.min(stock, clean) : clean
    setQuantities((prev) => {
      if (capped === 0) {
        const copy = { ...prev }
        delete copy[id]
        return copy
      }
      return { ...prev, [id]: capped }
    })
  }

  const setProductVariant = (id: string, variant: string) => {
    setVariants((prev) => ({ ...prev, [id]: variant }))
  }

  const summary = useMemo(() => {
    const selectedRaw: {
      product: (typeof products)[number]
      variant: string
      quantity: number
      baseMinor: number
    }[] = []

    for (const product of products) {
      const qty = quantities[product.id] || 0
      if (qty <= 0) continue
      const variant = variants[product.id] || 'Standard'
      const baseMinor = resolveVariantBasePriceMinor(product, variant)
      selectedRaw.push({ product, variant, quantity: qty, baseMinor })
    }

    const priced = priceStorefrontCart(
      selectedRaw.map((e) => ({
        productId: e.product.id,
        variantKey: e.variant,
        quantity: e.quantity,
        variantPriceMinor: e.baseMinor,
      })),
      wholesaleConfig,
    )

    const selectedLines = selectedRaw.map((entry, idx) => {
      const pricedLine = priced.lines[idx]
      const fallbackLine = getProductLineTotal(
        { ...entry.product, price: entry.baseMinor },
        entry.quantity,
        wholesaleConfig,
      )
      return {
        ...entry,
        line: pricedLine || fallbackLine,
      }
    })

    const vatMinor = 0
    const totalWithVatMinor = priced.subtotalMinor

    return {
      totalUnits: priced.totalUnits,
      skuCount: selectedLines.length,
      retailTotalMinor: priced.retailSubtotalMinor,
      discountedTotalMinor: priced.subtotalMinor,
      vatMinor,
      totalWithVatMinor,
      savingsMinor: priced.totalSavingsMinor,
      selectedLines,
    }
  }, [quantities, variants, wholesaleConfig])

  const handleApplyCsv = () => {
    const lines = csvInput
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)

    let matched = 0
    let unmatched = 0
    const nextMap = { ...quantities }

    for (const line of lines) {
      const parts = line.split(/[,\t;]+/).map((s) => s.trim())
      if (parts.length < 2) {
        unmatched++
        continue
      }
      const skuRaw = parts[0]!.toLowerCase()
      const qtyRaw = Number.parseInt(parts[1]!, 10)
      if (!Number.isFinite(qtyRaw) || qtyRaw <= 0) {
        unmatched++
        continue
      }
      const found = products.find(
        (p) =>
          p.handle.toLowerCase() === skuRaw ||
          p.id.toLowerCase() === skuRaw ||
          p.name.toLowerCase() === skuRaw,
      )
      if (!found) {
        unmatched++
        continue
      }
      nextMap[found.id] = (nextMap[found.id] || 0) + qtyRaw
      matched++
    }

    setQuantities(nextMap)
    setCsvMessage(
      matched > 0
        ? `Loaded ${matched} SKU(s)${unmatched > 0 ? ` (${unmatched} skipped)` : ''}.`
        : 'No matching SKUs found. Use format: product-handle,quantity (one per line).',
    )
  }

  const handleCsvFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const text = await file.text()
    setCsvInput(text)
    setCsvMessage('CSV loaded — click "Apply SKU Quantities" to populate your order.')
  }

  const handleAddAllToCart = () => {
    if (summary.selectedLines.length === 0) return
    addManyItems(
      summary.selectedLines.map(({ product, variant, quantity, baseMinor, line }) => ({
        id: product.id,
        name: product.name,
        variant,
        price: line.unitPriceMinor,
        baseUnitPrice: baseMinor,
        quantity,
        image: product.image,
      })),
    )
    setAddedFeedback(
      `Added ${summary.totalUnits} units across ${summary.skuCount} product(s) to your basket.`,
    )
    setQuantities({})
  }

  const handleProceedToCheckout = () => {
    if (summary.selectedLines.length > 0) {
      addManyItems(
        summary.selectedLines.map(({ product, variant, quantity, baseMinor, line }) => ({
          id: product.id,
          name: product.name,
          variant,
          price: line.unitPriceMinor,
          baseUnitPrice: baseMinor,
          quantity,
          image: product.image,
        })),
      )
      setQuantities({})
    }
    router.push('/checkout')
  }

  useEffect(() => {
    const selectedCategoryLabel =
      activeCategory === 'all'
        ? undefined
        : categories.find((c) => c.slug === activeCategory)?.name || activeCategory
    publishContactContext({
      context: 'wholesale',
      items: summary.selectedLines.slice(0, 10).map((line) => ({
        productId: line.product.handle || line.product.id,
        quantity: line.quantity,
        variant: line.variant,
      })),
      category: selectedCategoryLabel,
    })
    return () => publishContactContext(null)
  }, [summary.selectedLines, activeCategory])

  return (
    <div id="bulk-order-builder" className="scroll-mt-24 flex flex-col gap-6">
      {resumeNotice && (
        <div
          role="status"
          className="rounded-xl border border-[#5D0261]/30 bg-[#F5EAF8] px-5 py-3.5 text-xs font-semibold text-[#0E1116]"
        >
          ✓ {resumeNotice}
        </div>
      )}
      {/* Toolbar */}
      <div className="bg-white border border-[#E3E1DA] rounded-2xl p-5 sm:p-6 shadow-sm flex flex-col gap-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex flex-1 flex-wrap gap-3">
            <label htmlFor="bulk-search" className="sr-only">
              Search bulk catalog
            </label>
            <input
              id="bulk-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by product name, compound, or SKU handle..."
              className="flex-1 min-w-[220px] h-11 rounded-md border border-[#CFCDC5] bg-white px-3.5 text-sm text-[#0E1116] focus:border-accent focus:outline-none"
            />

            <label htmlFor="bulk-category" className="sr-only">
              Filter by category
            </label>
            <select
              id="bulk-category"
              value={activeCategory}
              onChange={(e) => setActiveCategory(e.target.value)}
              className="h-11 rounded-md border border-[#CFCDC5] bg-white px-3 text-sm text-[#0E1116] focus:border-accent focus:outline-none"
            >
              <option value="all">All categories ({eligibleProducts.length})</option>
              {categories.map((cat) => (
                <option key={cat.slug} value={cat.slug}>
                  {cat.name} ({cat.productCount})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowCsvPanel((prev) => !prev)}
              className="min-h-[44px] px-4 rounded-md border border-[#0E1116] bg-white text-xs font-display font-bold uppercase tracking-wider text-[#0E1116] hover:bg-paper transition-colors"
            >
              {showCsvPanel ? 'Hide CSV / Quick-Paste' : 'CSV / Paste-SKU Quick Add'}
            </button>
            {summary.totalUnits > 0 && (
              <button
                type="button"
                onClick={() => setQuantities({})}
                className="min-h-[44px] px-4 rounded-md border border-[#CFCDC5] text-xs font-semibold text-[#5B6470] hover:text-error"
              >
                Clear quantities
              </button>
            )}
          </div>
        </div>

        {/* CSV / Paste SKU Panel */}
        {showCsvPanel && (
          <div className="border-t border-[#E3E1DA] pt-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-[#3D4650]">
                Paste lines as <code className="bg-paper px-1.5 py-0.5 rounded">handle,qty</code>{' '}
                (e.g.{' '}
                <code className="bg-paper px-1.5 py-0.5 rounded">anavar-10mg-pharmaqo-labs,20</code>
                ) or upload a CSV file:
              </p>
              <label className="inline-flex items-center min-h-[36px] px-3 rounded border border-[#CFCDC5] bg-paper text-xs font-semibold cursor-pointer hover:border-accent">
                Upload .csv
                <input
                  type="file"
                  accept=".csv,.txt"
                  onChange={handleCsvFileUpload}
                  className="sr-only"
                />
              </label>
            </div>
            <label htmlFor="csv-paste-area" className="sr-only">
              Paste SKU and quantity list
            </label>
            <textarea
              id="csv-paste-area"
              rows={3}
              value={csvInput}
              onChange={(e) => setCsvInput(e.target.value)}
              placeholder={
                'testosterone-e-300-test-e-pharmaqo-labs,10\nanavar-10mg-pharmaqo-labs,50'
              }
              className="w-full rounded-md border border-[#CFCDC5] bg-paper/40 p-3 text-xs font-mono focus:border-accent focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleApplyCsv}
                className="min-h-[44px] px-5 rounded-md bg-[#0E1116] text-[#F6F5F1] font-display text-xs font-bold uppercase tracking-wider hover:bg-black"
              >
                Apply SKU Quantities
              </button>
              {csvMessage && (
                <span className="text-xs font-semibold text-[#5D0261]">{csvMessage}</span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Main Grid: Table/Cards + Running Summary */}
      <div className="grid gap-6 lg:grid-cols-3 items-start">
        <div className="lg:col-span-2 flex flex-col gap-3 order-last lg:order-first">
          {/* Desktop Semantic Table */}
          <div className="hidden md:block bg-white border border-[#E3E1DA] rounded-2xl overflow-hidden shadow-sm">
            <div className="max-h-[680px] overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 z-10 bg-[#0E1116] text-[#F6F5F1] font-display uppercase tracking-wider">
                  <tr>
                    <th scope="col" className="px-4 py-3.5">
                      Product
                    </th>
                    <th scope="col" className="px-3 py-3.5">
                      Quantity
                    </th>
                    <th scope="col" className="px-3 py-3.5">
                      Unit Price
                    </th>
                    <th scope="col" className="px-3 py-3.5">
                      Tier
                    </th>
                    <th scope="col" className="px-4 py-3.5 text-right">
                      Line Total
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3E1DA]">
                  {filteredProducts.map((product) => {
                    const qty = quantities[product.id] || 0
                    const selectedVariant = variants[product.id] || 'Standard'
                    const baseMinor = resolveVariantBasePriceMinor(product, selectedVariant)
                    const pricedProd = { ...product, price: baseMinor }
                    const effectiveQty = qty > 0 ? qty : 1
                    const line = getProductLineTotal(pricedProd, effectiveQty, wholesaleConfig)
                    const nextTier = getProductNextTier(pricedProd, effectiveQty, wholesaleConfig)
                    return (
                      <tr
                        key={product.id}
                        className={qty > 0 ? 'bg-[#F5EAF8]/50' : 'hover:bg-paper/40'}
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="h-11 w-11 rounded bg-[#ECEAE4] flex items-center justify-center shrink-0 overflow-hidden p-1">
                              {product.image ? (
                                <Image
                                  src={product.image}
                                  alt={product.name}
                                  width={40}
                                  height={40}
                                  loading="lazy"
                                  className="max-h-full max-w-full w-auto h-auto object-contain"
                                />
                              ) : (
                                <TubGraphic size="sm" tubColor="#2B3440" className="h-8" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <Link
                                href={`/product/${product.handle}`}
                                className="font-semibold text-sm text-[#0E1116] hover:text-accent block truncate max-w-[230px]"
                              >
                                {product.name}
                              </Link>
                              <span className="text-[11px] text-[#5B6470] block truncate max-w-[230px]">
                                {product.category} · {product.servingSize}
                              </span>
                              <div className="mt-1 flex items-center gap-1.5">
                                <label
                                  htmlFor={`size-desktop-${product.id}`}
                                  className="text-[10px] font-bold uppercase text-[#5B6470]"
                                >
                                  Size:
                                </label>
                                <select
                                  id={`size-desktop-${product.id}`}
                                  value={selectedVariant}
                                  onChange={(e) => setProductVariant(product.id, e.target.value)}
                                  className="h-6 rounded border border-[#CFCDC5] bg-white px-1.5 text-[11px] font-semibold text-[#0E1116] focus:border-accent focus:outline-none"
                                >
                                  {STOREFRONT_SIZES.map((sz) => (
                                    <option key={sz.label} value={sz.label}>
                                      {sz.label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-1.5">
                            <label htmlFor={`qty-desktop-${product.id}`} className="sr-only">
                              Quantity for {product.name}
                            </label>
                            <input
                              id={`qty-desktop-${product.id}`}
                              type="number"
                              min={0}
                              step={1}
                              inputMode="numeric"
                              value={qty === 0 ? '' : qty}
                              placeholder="0"
                              onChange={(e) =>
                                setProductQty(
                                  product.id,
                                  Number.parseInt(e.target.value, 10) || 0,
                                  product.stock,
                                )
                              }
                              className="w-20 h-11 rounded border border-[#CFCDC5] bg-white px-2 text-center text-sm font-bold text-[#0E1116] focus:border-accent focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setProductQty(product.id, wholesaleConfig.moq, product.stock)
                              }
                              title={`Set to ${wholesaleConfig.moq} units`}
                              className="min-h-[44px] px-2 rounded border border-[#E3E1DA] bg-paper text-[11px] font-bold text-[#0E1116] hover:border-accent"
                            >
                              {wholesaleConfig.moq}
                            </button>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-bold text-sm text-[#0E1116]">
                            {formatWholesalePrice(line.unitPriceMinor, wholesaleConfig)}
                          </div>
                          {qty > 0 && line.unitResult.isBulkApplied && (
                            <div className="text-[11px] text-[#5B6470] line-through">
                              {formatWholesalePrice(baseMinor, wholesaleConfig)}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          {qty > 0 && line.unitResult.isBulkApplied ? (
                            <span className="inline-flex px-2 py-0.5 rounded-full bg-[#F5EAF8] text-[#5D0261] font-bold">
                              {line.unitResult.tier.label} (−
                              {line.unitResult.effectiveDiscountPercent}%)
                            </span>
                          ) : nextTier ? (
                            <span className="text-[#5B6470]">
                              {nextTier.nextTier.minQty}+ saves{' '}
                              {nextTier.nextTier.effectiveDiscountPercent}%
                            </span>
                          ) : (
                            <span className="text-[#5B6470]">Retail</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-sm text-[#0E1116]">
                          {qty > 0
                            ? formatWholesalePrice(line.lineTotalMinor, wholesaleConfig)
                            : '—'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards (< md) */}
          <div className="flex flex-col gap-3 md:hidden">
            {filteredProducts.map((product) => {
              const qty = quantities[product.id] || 0
              const selectedVariant = variants[product.id] || 'Standard'
              const baseMinor = resolveVariantBasePriceMinor(product, selectedVariant)
              const pricedProd = { ...product, price: baseMinor }
              const line = getProductLineTotal(pricedProd, Math.max(1, qty), wholesaleConfig)
              return (
                <div
                  key={product.id}
                  className={`bg-white border rounded-xl p-4 flex flex-col gap-3 ${
                    qty > 0 ? 'border-accent bg-[#F5EAF8]/30' : 'border-[#E3E1DA]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <Link
                        href={`/product/${product.handle}`}
                        className="font-semibold text-sm text-[#0E1116]"
                      >
                        {product.name}
                      </Link>
                      <p className="text-[11px] text-[#5B6470]">
                        {product.category} · {product.servingSize}
                      </p>
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <label
                          htmlFor={`size-mobile-${product.id}`}
                          className="text-[10px] font-bold uppercase text-[#5B6470]"
                        >
                          Size:
                        </label>
                        <select
                          id={`size-mobile-${product.id}`}
                          value={selectedVariant}
                          onChange={(e) => setProductVariant(product.id, e.target.value)}
                          className="h-7 rounded border border-[#CFCDC5] bg-white px-2 text-xs font-semibold text-[#0E1116]"
                        >
                          {STOREFRONT_SIZES.map((sz) => (
                            <option key={sz.label} value={sz.label}>
                              {sz.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <span className="font-bold text-sm text-[#0E1116] shrink-0">
                      {formatWholesalePrice(line.unitPriceMinor, wholesaleConfig)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <label htmlFor={`qty-mobile-${product.id}`} className="sr-only">
                        Quantity for {product.name}
                      </label>
                      <input
                        id={`qty-mobile-${product.id}`}
                        type="number"
                        min={0}
                        step={1}
                        inputMode="numeric"
                        value={qty === 0 ? '' : qty}
                        placeholder="0"
                        onChange={(e) =>
                          setProductQty(
                            product.id,
                            Number.parseInt(e.target.value, 10) || 0,
                            product.stock,
                          )
                        }
                        className="w-20 h-11 rounded border border-[#CFCDC5] bg-white px-2 text-center text-sm font-bold text-[#0E1116]"
                      />
                      {[6, 12, 25, 50].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setProductQty(product.id, preset, product.stock)}
                          className="min-h-[44px] px-3 rounded border border-[#E3E1DA] bg-paper text-xs font-bold text-[#0E1116]"
                        >
                          {preset}
                        </button>
                      ))}
                    </div>

                    <div className="text-right">
                      {qty > 0 ? (
                        <>
                          <div className="text-sm font-bold text-[#0E1116]">
                            {formatWholesalePrice(line.lineTotalMinor, wholesaleConfig)}
                          </div>
                          {line.unitResult.isBulkApplied && (
                            <div className="text-[11px] font-semibold text-[#5D0261]">
                              Save {line.unitResult.effectiveDiscountPercent}%
                            </div>
                          )}
                        </>
                      ) : (
                        <span className="text-xs text-[#5B6470]">Set qty</span>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Running Bulk Order Summary */}
        <aside
          aria-live="polite"
          className="bg-white border border-[#E3E1DA] rounded-2xl p-6 shadow-sm order-first lg:order-last lg:sticky lg:top-28 flex flex-col gap-4"
        >
          <h3 className="font-display font-bold text-xl uppercase tracking-wider text-[#0E1116]">
            Bulk Order Summary
          </h3>

          {summary.selectedLines.length > 0 && (
            <div className="rounded-xl border border-[#E3E1DA] bg-paper/50 p-3 max-h-48 overflow-y-auto space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#5B6470]">
                Selected Products ({summary.skuCount})
              </div>
              {summary.selectedLines.map(({ product, variant, quantity, line }) => (
                <div
                  key={product.id}
                  className="flex items-start justify-between gap-2 text-[11px] border-t border-[#E3E1DA] pt-1.5"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[#0E1116] truncate">{product.name}</div>
                    <div className="text-[#5B6470]">
                      {variant} · {quantity} ×{' '}
                      {formatWholesalePrice(line.unitPriceMinor, wholesaleConfig)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-bold text-[#0E1116]">
                      {formatWholesalePrice(line.lineTotalMinor, wholesaleConfig)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setProductQty(product.id, 0)}
                      aria-label={`Remove ${product.name}`}
                      className="text-[#5B6470] hover:text-error px-1 font-bold"
                    >
                      ×
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-2 text-xs text-[#5B6470] border-b border-[#E3E1DA] pb-4">
            <div className="flex justify-between">
              <span>Selected SKUs</span>
              <span className="font-bold text-[#0E1116]">{summary.skuCount}</span>
            </div>
            <div className="flex justify-between">
              <span>Total units</span>
              <span className="font-bold text-[#0E1116]">{summary.totalUnits}</span>
            </div>
            <div className="flex justify-between">
              <span>Retail value</span>
              <span className="font-medium text-[#0E1116]">
                {formatWholesalePrice(summary.retailTotalMinor, wholesaleConfig)}
              </span>
            </div>
            <div className="flex justify-between text-[#5D0261] font-semibold">
              <span>Tier savings</span>
              <span>−{formatWholesalePrice(summary.savingsMinor, wholesaleConfig)}</span>
            </div>
            <div className="flex justify-between">
              <span>Order Subtotal</span>
              <span className="font-bold text-[#0E1116]">
                {formatWholesalePrice(summary.discountedTotalMinor, wholesaleConfig)}
              </span>
            </div>
          </div>

          <div className="flex justify-between items-baseline">
            <span className="font-display font-bold text-base uppercase text-[#0E1116]">
              Estimated Total
            </span>
            <span className="font-display font-bold text-2xl text-[#0E1116]">
              {formatWholesalePrice(summary.discountedTotalMinor, wholesaleConfig)}
            </span>
          </div>

          {(() => {
            const nextTier = wholesaleConfig.tiers
              .slice()
              .sort((a, b) => a.minQty - b.minQty)
              .find((t) => summary.totalUnits < t.minQty)
            if (nextTier) {
              const needed = nextTier.minQty - summary.totalUnits
              return (
                <div className="rounded-lg border border-[#5D0261]/25 bg-[#F5EAF8] px-3 py-2 text-[11px] font-semibold text-[#5D0261]">
                  {wholesaleConfig.tierCountingMode === 'wholeCart'
                    ? 'Mix & match across products · '
                    : ''}
                  Add {needed} more unit{needed === 1 ? '' : 's'} to unlock{' '}
                  {nextTier.discountPercent}% off ({nextTier.label}).
                </div>
              )
            }
            if (summary.totalUnits > 0) {
              return (
                <div className="rounded-lg border border-[#166534]/25 bg-[#DCFCE7] px-3 py-2 text-[11px] font-semibold text-[#166534]">
                  Top wholesale tier unlocked — maximum bulk discount applied.
                </div>
              )
            }
            return null
          })()}

          {/* Pre-checkout Actions: Checkout (primary), Download your invoice, Send invoice by email, Add all to cart */}
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => {
                trackWholesaleEvent('invoice_to_checkout', {
                  totalUnits: summary.totalUnits,
                  skuCount: summary.skuCount,
                })
                handleProceedToCheckout()
              }}
              disabled={summary.selectedLines.length === 0 && itemCount === 0}
              className="w-full min-h-[52px] px-4 rounded-md bg-accent text-white font-display font-bold text-sm uppercase tracking-wider hover:bg-accent-hover transition-colors shadow-sm disabled:opacity-45"
            >
              {summary.selectedLines.length > 0
                ? `Checkout (${summary.totalUnits} units)`
                : `Checkout (${itemCount} in cart)`}
            </button>

            <WholesaleInvoiceActions
              items={summary.selectedLines.map(({ product, variant, quantity }) => ({
                product,
                variant,
                quantity,
              }))}
              config={wholesaleConfig}
            />

            <button
              type="button"
              onClick={handleAddAllToCart}
              disabled={summary.selectedLines.length === 0}
              className="w-full min-h-[46px] px-4 rounded-md border border-[#0E1116] bg-white text-[#0E1116] font-display font-bold text-xs uppercase tracking-wider hover:bg-paper transition-colors disabled:opacity-45 flex items-center justify-center gap-2"
            >
              <ShoppingBag size={15} aria-hidden="true" />
              Add all to cart ({summary.totalUnits} units)
            </button>
          </div>

          {addedFeedback && (
            <p className="text-xs font-semibold text-[#5D0261] bg-[#F5EAF8] rounded-md p-3">
              ✓ {addedFeedback}
            </p>
          )}

          <ContactChannelButtons
            variant="product"
            location="wholesale"
            category={activeCategory === 'all' ? 'wholesale' : activeCategory}
            pageType="wholesale"
            caption="Need a bulk quote?"
            linkParams={{
              context: 'wholesale',
              items: summary.selectedLines.slice(0, 10).map((line) => ({
                productId: line.product.handle || line.product.id,
                quantity: line.quantity,
                variant: line.variant,
              })),
              category:
                activeCategory === 'all'
                  ? 'wholesale catalog'
                  : categories.find((c) => c.slug === activeCategory)?.name || activeCategory,
            }}
          />

          <p className="text-[11px] text-[#5B6470] leading-relaxed">
            Invoices include only your selected products with sizes, specifications &amp; tier
            savings. Shipping and payment options (Cryptocurrency 5% off, or Chime, Bank Transfer,
            Zelle, and Gift Card for $100+) apply at Checkout.
          </p>
        </aside>
      </div>
    </div>
  )
}
