'use client'

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { useCart } from '@/context/cart-context'
import { TubGraphic } from '@pharmaqo/ui'
import { formatWholesalePrice } from '@/lib/wholesale'
import { calculateSeasonalCartPromo } from '@/lib/promo'
import { CHECKOUT_COUNTRIES, getShippingDetails } from '@/lib/countries'
import {
  getPaymentMethodInstruction,
  getPaymentMethodLabel,
  MIN_ORDER_SUBTOTAL_MINOR,
  PAYMENT_METHOD_OPTIONS,
  type PaymentMethod,
} from '@/lib/payment-methods'
import type { WholesaleOrderRecord } from '@/lib/wholesale-server'
import ContactChannelButtons from '@/components/contact-channel-buttons'
import { publishContactContext } from '@/lib/contact-channels'

export default function CheckoutPage() {
  const {
    items,
    pricedLines,
    pricedCart,
    subtotal,
    retailSubtotal,
    totalSavings,
    clearCart,
    wholesaleConfig,
    activePromo,
  } = useCart()

  const [deliveryMethod, setDeliveryMethod] = useState<'standard' | 'express'>('standard')
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('crypto')
  const [customerEmail, setCustomerEmail] = useState('')
  const [fullName, setFullName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [addressLine1, setAddressLine1] = useState('')
  const [city, setCity] = useState('')
  const [postcode, setPostcode] = useState('')
  const [country, setCountry] = useState('US')
  const [socialProofOptOut, setSocialProofOptOut] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [confirmedOrder, setConfirmedOrder] = useState<WholesaleOrderRecord | null>(null)
  const [contactOrderToken, setContactOrderToken] = useState<string | null>(null)
  const [customerEmailSent, setCustomerEmailSent] = useState(false)

  useEffect(() => {
    if (confirmedOrder) {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior })
    }
  }, [confirmedOrder])

  useEffect(() => {
    if (confirmedOrder && contactOrderToken) {
      publishContactContext({
        context: 'order',
        orderToken: contactOrderToken,
      })
      return () => publishContactContext(null)
    }
    return undefined
  }, [confirmedOrder, contactOrderToken])

  const meetsMinimumOrder = subtotal >= MIN_ORDER_SUBTOTAL_MINOR
  const minOrderShortfall = Math.max(0, MIN_ORDER_SUBTOTAL_MINOR - subtotal)
  const effectivePaymentMethod: PaymentMethod = paymentMethod

  const shippingDetails = getShippingDetails(country)
  const selectedDelivery = shippingDetails.methods[deliveryMethod]
  const checkoutPromo = calculateSeasonalCartPromo(
    {
      retailSubtotalMinor: retailSubtotal,
      wholesaleSubtotalMinor: pricedCart.subtotalMinor,
      country,
      deliveryMethod,
      baseDeliveryCostMinor: selectedDelivery.priceMinor,
    },
    activePromo,
  )
  const cryptoDiscountMinor = effectivePaymentMethod === 'crypto' ? Math.round(subtotal * 0.05) : 0
  const discountedSubtotalMinor = subtotal - cryptoDiscountMinor
  const deliveryCostMinor = checkoutPromo.effectiveDeliveryCostMinor
  const totalMinor = discountedSubtotalMinor + deliveryCostMinor

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitError(null)
    setSubmitting(true)

    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerEmail,
          customerName: fullName.trim(),
          customerPhone: customerPhone.trim(),
          addressLine1,
          city,
          postcode,
          country,
          deliveryMethod,
          paymentMethod: effectivePaymentMethod,
          socialProofOptOut,
          items: items.map((it) => ({
            productId: it.id,
            variant: it.variant || 'Standard',
            quantity: it.quantity,
          })),
        }),
      })
      const data = (await res.json()) as {
        error?: string
        order?: WholesaleOrderRecord
        contactOrderToken?: string
        notified?: { customer?: { sent?: boolean } }
      }
      if (!res.ok || !data.order) {
        setSubmitError(data.error || 'Unable to validate and place order.')
      } else {
        setConfirmedOrder(data.order)
        setContactOrderToken(data.contactOrderToken || null)
        setCustomerEmailSent(Boolean(data.notified?.customer?.sent))
        clearCart()
      }
    } catch {
      setSubmitError('Network error while validating order. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  if (confirmedOrder) {
    return (
      <div className="max-w-[820px] mx-auto px-6 py-16 flex flex-col items-center gap-6">
        <div className="w-16 h-16 rounded-full bg-[#F5EAF8] text-[#5D0261] flex items-center justify-center text-3xl font-bold">
          ✓
        </div>
        <h1 className="font-display font-bold text-4xl sm:text-5xl uppercase text-[#0E1116] text-center">
          Thank you for your order!
        </h1>
        <p className="text-base text-[#5B6470] max-w-md text-center">
          Order reference:{' '}
          <strong className="text-ink font-mono">{confirmedOrder.reference}</strong>.{' '}
          {customerEmailSent
            ? 'A confirmation copy has been sent to '
            : 'Confirmation has been prepared for '}
          <strong>{confirmedOrder.customerEmail}</strong>.
        </p>

        {/* Server-Verified Savings Summary */}
        <div className="w-full bg-white border border-[#E3E1DA] rounded-2xl p-6 shadow-sm flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3E1DA] pb-3">
            <h2 className="font-display font-bold text-lg uppercase text-[#0E1116]">
              Verified Order &amp; Tier Savings Summary
            </h2>
            {confirmedOrder.savingsMinor > 0 && (
              <span className="rounded-full bg-[#F5EAF8] px-3 py-1 text-xs font-bold text-[#5D0261]">
                You saved {formatWholesalePrice(confirmedOrder.savingsMinor, wholesaleConfig)}
              </span>
            )}
          </div>

          <div className="divide-y divide-[#E3E1DA] text-xs">
            {confirmedOrder.lines.map((line, i) => (
              <div key={i} className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <span className="font-bold text-[#0E1116]">{line.productName}</span>
                  <span className="text-[#5B6470] block">
                    {line.quantity} × {formatWholesalePrice(line.unitPriceMinor, wholesaleConfig)} ·{' '}
                    {line.tierSnapshot.tierLabel}
                    {line.tierSnapshot.effectiveDiscountPercent > 0
                      ? ` (−${line.tierSnapshot.effectiveDiscountPercent}%)`
                      : ''}
                  </span>
                </div>
                <span className="font-bold text-[#0E1116]">
                  {formatWholesalePrice(line.lineTotalMinor, wholesaleConfig)}
                </span>
              </div>
            ))}
          </div>

          <div className="border-t border-[#E3E1DA] pt-3 space-y-1.5 text-xs text-[#5B6470]">
            {confirmedOrder.savingsMinor > 0 && (
              <div className="flex justify-between text-[#5D0261] font-bold">
                <span>Total Wholesale Savings</span>
                <span>−{formatWholesalePrice(confirmedOrder.savingsMinor, wholesaleConfig)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span className="font-bold text-[#0E1116]">
                {formatWholesalePrice(confirmedOrder.subtotalMinor, wholesaleConfig)}
              </span>
            </div>
            {confirmedOrder.cryptoDiscountMinor > 0 && (
              <div className="flex justify-between text-[#5D0261] font-bold">
                <span>Cryptocurrency Discount (5% off)</span>
                <span>
                  −{formatWholesalePrice(confirmedOrder.cryptoDiscountMinor, wholesaleConfig)}
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span>Payment Method</span>
              <span className="font-bold text-[#0E1116]">
                {getPaymentMethodLabel(confirmedOrder.paymentMethod)}
              </span>
            </div>
            <div className="flex justify-between">
              <span>
                Delivery (
                {
                  getShippingDetails(confirmedOrder.country).methods[confirmedOrder.deliveryMethod]
                    .name
                }
                )
              </span>
              <span className="font-bold text-[#0E1116]">
                {formatWholesalePrice(confirmedOrder.deliveryCostMinor, wholesaleConfig)}
              </span>
            </div>
            {confirmedOrder.vatMinor > 0 && (
              <div className="flex justify-between">
                <span>Tax</span>
                <span className="font-bold text-[#0E1116]">
                  {formatWholesalePrice(confirmedOrder.vatMinor, wholesaleConfig)}
                </span>
              </div>
            )}
            <div className="flex justify-between text-base font-bold text-[#0E1116] pt-2 border-t border-[#E3E1DA]">
              <span>Order Total</span>
              <span>{formatWholesalePrice(confirmedOrder.totalMinor, wholesaleConfig)}</span>
            </div>
          </div>

          <div className="rounded-xl border border-[#5D0261]/30 bg-[#F5EAF8] p-4 text-xs text-[#0E1116] space-y-2">
            <p className="font-bold uppercase tracking-wide text-[#5D0261]">
              {getPaymentMethodLabel(confirmedOrder.paymentMethod)} Payment Instructions
            </p>
            <p className="leading-relaxed">
              {getPaymentMethodInstruction(confirmedOrder.paymentMethod, confirmedOrder.reference)}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <ContactChannelButtons
                variant="buttons"
                location="order"
                pageType="order_confirmation"
                linkParams={
                  contactOrderToken
                    ? { context: 'order', orderToken: contactOrderToken }
                    : { context: 'general', path: '/checkout', pageTitle: 'Order Support' }
                }
              />
              {confirmedOrder.paymentMethod === 'crypto' && (
                <Link
                  href="/how-to-pay-with-crypto"
                  className="font-semibold text-[#5D0261] underline hover:text-[#47014A]"
                >
                  How to pay with crypto →
                </Link>
              )}
            </div>
          </div>
        </div>

        <Link
          href="/"
          className="inline-flex min-h-[48px] px-8 bg-accent text-white font-display font-bold text-xs uppercase tracking-wider rounded-md hover:bg-accent-hover items-center"
        >
          Return to Storefront
        </Link>
      </div>
    )
  }

  return (
    <div className="w-full bg-[#F6F5F1] py-10 sm:py-14">
      <div className="max-w-[1280px] mx-auto px-6 sm:px-8">
        {/* Breadcrumb */}
        <nav className="flex items-center gap-2 text-xs text-[#5B6470] mb-6">
          <Link href="/" className="hover:text-accent transition-colors">
            Home
          </Link>
          <span>/</span>
          <Link href="/cart" className="hover:text-accent transition-colors">
            Basket
          </Link>
          <span>/</span>
          <span className="text-[#0E1116] font-medium">Checkout</span>
        </nav>

        <h1 className="font-display font-bold text-4xl sm:text-5xl uppercase tracking-[0.02em] text-[#0E1116]">
          Checkout
        </h1>

        {items.length === 0 ? (
          <div className="bg-white border border-[#E3E1DA] rounded-xl p-10 mt-8 text-center max-w-md mx-auto">
            <p className="font-display font-bold text-2xl uppercase text-[#0E1116]">
              Your basket is empty
            </p>
            <p className="text-xs text-[#5B6470] mt-2">
              Add products or build a wholesale bulk order before checking out.
            </p>
            <div className="mt-5 flex justify-center gap-3">
              <Link
                href="/shop"
                className="inline-flex min-h-[44px] px-5 bg-accent text-white font-display font-bold text-xs uppercase tracking-wider rounded-md items-center"
              >
                Shop Products
              </Link>
              <Link
                href="/wholesale"
                className="inline-flex min-h-[44px] px-5 border border-[#0E1116] text-[#0E1116] font-display font-bold text-xs uppercase tracking-wider rounded-md items-center"
              >
                Bulk Builder
              </Link>
            </div>
          </div>
        ) : (
          <div className="mt-8 grid gap-10 lg:grid-cols-3 items-start">
            {/* Main Checkout Form */}
            <form onSubmit={handlePlaceOrder} className="space-y-8 lg:col-span-2">
              <div className="bg-white border border-[#E3E1DA] rounded-xl p-6 sm:p-7 shadow-sm">
                <h2 className="font-display font-bold text-lg uppercase tracking-wider text-[#0E1116] mb-4">
                  1. Contact &amp; Customer Details
                </h2>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="c-email"
                      className="block text-xs font-semibold text-[#0E1116] mb-1.5"
                    >
                      Email address for tracking updates
                    </label>
                    <input
                      id="c-email"
                      type="email"
                      required
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="you@email.com"
                      className="w-full h-12 border border-[#CFCDC5] rounded-md px-4 text-sm bg-white focus:outline-none focus:border-accent"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="c-fullname"
                      className="block text-xs font-semibold text-[#0E1116] mb-1.5"
                    >
                      Full Name
                    </label>
                    <input
                      id="c-fullname"
                      type="text"
                      required
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="John Smith"
                      className="w-full h-12 border border-[#CFCDC5] rounded-md px-4 text-sm bg-white focus:outline-none focus:border-accent"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="c-phone"
                      className="block text-xs font-semibold text-[#0E1116] mb-1.5"
                    >
                      Phone Number
                    </label>
                    <input
                      id="c-phone"
                      type="tel"
                      required
                      autoComplete="tel"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="+1 (555) 123-4567"
                      className="w-full h-12 border border-[#CFCDC5] rounded-md px-4 text-sm bg-white focus:outline-none focus:border-accent"
                    />
                  </div>
                </div>
              </div>

              {/* Delivery Address */}
              <div className="bg-white border border-[#E3E1DA] rounded-xl p-6 sm:p-7 shadow-sm">
                <h2 className="font-display font-bold text-lg uppercase tracking-wider text-[#0E1116] mb-4">
                  2. Delivery Address
                </h2>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="c-addr"
                      className="block text-xs font-semibold text-[#0E1116] mb-1.5"
                    >
                      Address Line 1
                    </label>
                    <input
                      id="c-addr"
                      type="text"
                      required
                      value={addressLine1}
                      onChange={(e) => setAddressLine1(e.target.value)}
                      placeholder="House number and street"
                      className="w-full h-12 border border-[#CFCDC5] rounded-md px-4 text-sm bg-white focus:outline-none focus:border-accent"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="c-city"
                      className="block text-xs font-semibold text-[#0E1116] mb-1.5"
                    >
                      {shippingDetails.cityLabel}
                    </label>
                    <input
                      id="c-city"
                      type="text"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full h-12 border border-[#CFCDC5] rounded-md px-4 text-sm bg-white focus:outline-none focus:border-accent"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="c-postcode"
                      className="block text-xs font-semibold text-[#0E1116] mb-1.5"
                    >
                      {shippingDetails.postalLabel}
                    </label>
                    <input
                      id="c-postcode"
                      type="text"
                      required
                      value={postcode}
                      onChange={(e) => setPostcode(e.target.value)}
                      placeholder={shippingDetails.postalPlaceholder}
                      className="w-full h-12 border border-[#CFCDC5] rounded-md px-4 text-sm bg-white uppercase focus:outline-none focus:border-accent"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="c-country"
                      className="block text-xs font-semibold text-[#0E1116] mb-1.5"
                    >
                      Country
                    </label>
                    <select
                      id="c-country"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="w-full h-12 border border-[#CFCDC5] rounded-md px-3 text-sm bg-white focus:outline-none focus:border-accent"
                    >
                      {CHECKOUT_COUNTRIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    {shippingDetails.regionNote && (
                      <p className="mt-2 rounded-lg border border-[#E3E1DA] bg-paper/60 px-3 py-2 text-xs text-[#3D4650]">
                        {shippingDetails.regionNote}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Delivery Method */}
              <div className="bg-white border border-[#E3E1DA] rounded-xl p-6 sm:p-7 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <h2 className="font-display font-bold text-lg uppercase tracking-wider text-[#0E1116]">
                    3. Delivery Method
                  </h2>
                  <span className="text-xs font-semibold text-[#5D0261]">
                    {shippingDetails.label}
                  </span>
                </div>
                <div className="space-y-3">
                  <label
                    className={`flex items-center justify-between p-4 rounded-lg border cursor-pointer transition-colors ${
                      deliveryMethod === 'standard'
                        ? 'border-[#0E1116] bg-paper/60'
                        : 'border-[#CFCDC5]'
                    }`}
                    onClick={() => setDeliveryMethod('standard')}
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="radio"
                        name="delivery-method"
                        checked={deliveryMethod === 'standard'}
                        onChange={() => setDeliveryMethod('standard')}
                        className="accent-accent"
                      />
                      <div>
                        <span className="font-bold text-sm text-[#0E1116] block">
                          {shippingDetails.methods.standard.name}
                        </span>
                        <span className="text-xs text-[#5B6470]">
                          {shippingDetails.methods.standard.eta}
                        </span>
                      </div>
                    </div>
                    <span className="font-bold text-sm text-[#0E1116]">
                      {formatWholesalePrice(
                        shippingDetails.methods.standard.priceMinor,
                        wholesaleConfig,
                      )}
                    </span>
                  </label>

                  <label
                    className={`flex items-center justify-between p-4 rounded-lg border cursor-pointer transition-colors ${
                      deliveryMethod === 'express'
                        ? 'border-[#0E1116] bg-paper/60'
                        : 'border-[#CFCDC5]'
                    }`}
                    onClick={() => setDeliveryMethod('express')}
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="radio"
                        name="delivery-method"
                        checked={deliveryMethod === 'express'}
                        onChange={() => setDeliveryMethod('express')}
                        className="accent-accent"
                      />
                      <div>
                        <span className="font-bold text-sm text-[#0E1116] block">
                          {shippingDetails.methods.express.name}
                        </span>
                        <span className="text-xs text-[#5B6470]">
                          {shippingDetails.methods.express.eta}
                        </span>
                      </div>
                    </div>
                    <span className="font-bold text-sm text-[#0E1116]">
                      {formatWholesalePrice(
                        shippingDetails.methods.express.priceMinor,
                        wholesaleConfig,
                      )}
                    </span>
                  </label>
                </div>
              </div>

              {/* 4. Payment Options */}
              <div className="bg-white border border-[#E3E1DA] rounded-xl p-6 sm:p-7 shadow-sm">
                <h2 className="font-display font-bold text-lg uppercase tracking-wider text-[#0E1116] mb-4">
                  4. Payment options
                </h2>
                <div className="border border-[#E3E1DA] rounded-lg overflow-hidden divide-y divide-[#E3E1DA]">
                  {PAYMENT_METHOD_OPTIONS.map((opt) => {
                    const isSelected = effectivePaymentMethod === opt.id
                    return (
                      <label
                        key={opt.id}
                        className={`block p-4 cursor-pointer transition-colors ${
                          isSelected
                            ? 'ring-1 ring-inset ring-[#0E1116] bg-paper/40'
                            : 'bg-white hover:bg-paper/20'
                        }`}
                        onClick={() => setPaymentMethod(opt.id)}
                      >
                        <div className="flex items-center gap-3">
                          <input
                            type="radio"
                            name="payment-method"
                            checked={isSelected}
                            onChange={() => setPaymentMethod(opt.id)}
                            className="h-4 w-4 accent-[#0E1116]"
                          />
                          <span className="text-sm font-semibold text-[#0E1116]">{opt.label}</span>
                          {opt.badge && (
                            <span className="rounded-full bg-[#F5EAF8] px-2.5 py-0.5 text-[11px] font-bold uppercase text-[#5D0261]">
                              {opt.badge}
                            </span>
                          )}
                        </div>
                        {isSelected && (
                          <p className="mt-3 pl-7 text-xs sm:text-sm leading-relaxed text-[#3D4650]">
                            {opt.id === 'crypto' ? (
                              <>
                                Save <strong className="text-[#5D0261]">5%</strong> ( −
                                {formatWholesalePrice(Math.round(subtotal * 0.05), wholesaleConfig)}
                                ) when you pay with Cryptocurrency (BTC, USDT, USDC). Wallet details
                                will be shared via WhatsApp or email after placing your order.{' '}
                                <Link
                                  href="/how-to-pay-with-crypto"
                                  onClick={(e) => e.stopPropagation()}
                                  className="font-semibold text-[#5D0261] underline hover:text-[#47014A]"
                                >
                                  How to pay with crypto →
                                </Link>
                              </>
                            ) : (
                              opt.checkoutDescription
                            )}
                          </p>
                        )}
                      </label>
                    )
                  })}
                </div>
                {!meetsMinimumOrder && (
                  <div
                    role="alert"
                    className="mt-3 rounded-lg border border-[#5D0261]/30 bg-[#F5EAF8] p-3.5 text-xs text-[#0E1116] flex flex-wrap items-center justify-between gap-2"
                  >
                    <span>
                      Minimum order subtotal is <strong>$100.00</strong>. Please add{' '}
                      <strong>{formatWholesalePrice(minOrderShortfall, wholesaleConfig)}</strong>{' '}
                      more to place your order.
                    </span>
                    <Link href="/shop" className="font-bold text-[#5D0261] underline">
                      Add Products →
                    </Link>
                  </div>
                )}
              </div>

              {submitError && (
                <div
                  role="alert"
                  className="rounded-lg border border-error/40 bg-error/10 p-4 text-xs font-semibold text-error"
                >
                  {submitError}
                </div>
              )}

              <label className="flex items-start gap-3 rounded-xl border border-[#E3E1DA] bg-white px-4 py-3 text-xs text-[#3D4650] cursor-pointer">
                <input
                  type="checkbox"
                  checked={socialProofOptOut}
                  onChange={(e) => setSocialProofOptOut(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#0E1116]"
                />
                <span>
                  Do not include my purchase in public recent-order notices (anonymized product and
                  general region only).
                </span>
              </label>

              <button
                type="submit"
                disabled={submitting || !meetsMinimumOrder || pricedCart.stockErrors.length > 0}
                className="w-full h-14 bg-accent text-white font-display font-bold text-base uppercase tracking-wider rounded-md hover:bg-accent-hover transition-all shadow-md disabled:opacity-50"
              >
                {submitting
                  ? 'Validating tiers & placing order...'
                  : `Place order · ${formatWholesalePrice(totalMinor, wholesaleConfig)}`}
              </button>
            </form>

            {/* Right: Order Summary Sidebar */}
            <div className="bg-white border border-[#E3E1DA] rounded-xl p-6 shadow-sm sticky top-24 flex flex-col gap-5">
              <h2 className="font-display font-bold text-lg uppercase tracking-wider text-[#0E1116]">
                Order Summary ({pricedCart.totalUnits} units)
              </h2>

              <div className="divide-y divide-[#E3E1DA] max-h-72 overflow-y-auto pr-1">
                {items.map((it) => {
                  const priced = pricedLines.find(
                    (l) => l.productId === it.id && l.variantKey === (it.variant || 'Standard'),
                  )
                  const lineTotal = priced ? priced.lineTotalMinor : it.price * it.quantity
                  return (
                    <div
                      key={`${it.id}-${it.variant || 'Standard'}`}
                      className="py-3 flex items-center gap-3"
                    >
                      <div className="w-12 h-12 rounded bg-paper flex items-center justify-center shrink-0 p-1 overflow-hidden">
                        {it.image ? (
                          <Image
                            src={it.image}
                            alt={it.name}
                            width={40}
                            height={40}
                            className="max-h-full max-w-full w-auto h-auto object-contain"
                          />
                        ) : (
                          <TubGraphic
                            tubColor={it.tubColor || '#2B3440'}
                            size="sm"
                            className="h-8"
                          />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-ink truncate">{it.name}</p>
                        <p className="text-[11px] text-[#5B6470]">
                          {it.quantity} × {formatWholesalePrice(it.price, wholesaleConfig)} ·{' '}
                          {priced?.unitResult.tier.label || 'Retail'}
                        </p>
                      </div>
                      <span className="text-xs font-bold text-ink">
                        {formatWholesalePrice(lineTotal, wholesaleConfig)}
                      </span>
                    </div>
                  )
                })}
              </div>

              <div className="border-t border-[#E3E1DA] pt-4 space-y-2.5 text-xs text-[#5B6470]">
                {totalSavings > 0 && (
                  <>
                    <div className="flex justify-between">
                      <span>Retail Value</span>
                      <span className="font-medium text-ink">
                        {formatWholesalePrice(retailSubtotal, wholesaleConfig)}
                      </span>
                    </div>
                    <div className="flex justify-between text-[#5D0261] font-bold">
                      <span>
                        {checkoutPromo.promoApplied
                          ? `${activePromo?.occasionName || 'Seasonal'} (${activePromo?.rules.spendDiscountPercent}% Off)`
                          : 'Wholesale Tier Savings'}
                      </span>
                      <span>−{formatWholesalePrice(totalSavings, wholesaleConfig)}</span>
                    </div>
                  </>
                )}
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span className="font-bold text-ink">
                    {formatWholesalePrice(subtotal, wholesaleConfig)}
                  </span>
                </div>
                {cryptoDiscountMinor > 0 && (
                  <div className="flex justify-between text-[#5D0261] font-bold">
                    <span>Cryptocurrency Discount (5% off)</span>
                    <span>−{formatWholesalePrice(cryptoDiscountMinor, wholesaleConfig)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Delivery ({selectedDelivery.shortName})</span>
                  <span className="font-bold text-ink">
                    {deliveryCostMinor === 0
                      ? 'Free ($0.00)'
                      : formatWholesalePrice(deliveryCostMinor, wholesaleConfig)}
                  </span>
                </div>
              </div>

              <div className="border-t border-[#0E1116] pt-4 flex justify-between items-baseline">
                <span className="font-display font-bold text-base uppercase text-[#0E1116]">
                  Total
                </span>
                <span className="font-display font-bold text-2xl text-[#0E1116]">
                  {formatWholesalePrice(totalMinor, wholesaleConfig)}
                </span>
              </div>

              <div className="text-[11px] leading-relaxed text-[#5B6470] border-t border-[#E3E1DA] pt-3">
                All prices &amp; tier discounts are re-verified on the server at order submission.
                30-day return policy on unopened products.
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
