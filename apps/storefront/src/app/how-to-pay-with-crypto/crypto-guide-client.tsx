'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  ExternalLink,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react'
import { brand } from '@/lib/brand'
import { useCart } from '@/context/cart-context'

type ProviderKey = 'moonpay' | 'bitcoincom' | 'coinbase'

interface CryptoProviderGuide {
  id: ProviderKey
  optionLabel: string
  name: string
  tagline: string
  url: string
  urlLabel: string
  bestFor: string
  steps: string[]
}

const PROVIDERS: [CryptoProviderGuide, CryptoProviderGuide, CryptoProviderGuide] = [
  {
    id: 'moonpay',
    optionLabel: 'Option #1',
    name: 'MoonPay',
    tagline: 'Fast card, Apple Pay & bank-to-crypto checkout in minutes.',
    url: 'https://www.moonpay.com/buy',
    urlLabel: 'Open MoonPay.com',
    bestFor: 'Fastest for first-time buyers',
    steps: [
      'Place your order on pharmaqolabss.com/checkout and select Cryptocurrency to automatically receive 5% OFF.',
      'Copy the exact USD/crypto order total and the Pharmaqo Labs wallet address provided in your order confirmation email or via WhatsApp.',
      'Visit MoonPay.com, select Bitcoin (BTC), Tether (USDT), or USD Coin (USDC), and enter your discounted order total in USD.',
      'Paste our Pharmaqo Labs wallet address as the destination wallet (double-check every character).',
      'Complete quick verification and pay with your debit/credit card, Apple Pay, or bank transfer.',
      'Once MoonPay shows the status as "Completed", take a screenshot and send it to us with your order reference (PQ-ORD-...).',
    ],
  },
  {
    id: 'bitcoincom',
    optionLabel: 'Option #2',
    name: 'buy.bitcoin.com',
    tagline: 'Simple direct Bitcoin & crypto purchases sent straight to our wallet.',
    url: 'https://buy.bitcoin.com/',
    urlLabel: 'Open buy.bitcoin.com',
    bestFor: 'Direct BTC / USDT transfers',
    steps: [
      'Complete checkout on pharmaqolabss.com selecting Cryptocurrency (5% discount applied automatically).',
      'Get your unique order reference (PQ-ORD-...) and our receiving wallet address from your confirmation email or WhatsApp.',
      'Go to buy.bitcoin.com, choose your cryptocurrency (e.g. BTC, USDT, or USDC), and enter your discounted order total in USD.',
      'Enter our Pharmaqo Labs wallet address as the receiving address.',
      'Follow the on-screen payment prompts to confirm your purchase.',
      'When the transaction status shows "Completed", send us a screenshot along with your order reference (PQ-ORD-...).',
    ],
  },
  {
    id: 'coinbase',
    optionLabel: 'Option #3',
    name: 'Coinbase.com',
    tagline: 'Trusted US exchange for instant crypto purchases and wallet transfers.',
    url: 'https://www.coinbase.com/',
    urlLabel: 'Open Coinbase.com',
    bestFor: 'Existing crypto wallet users',
    steps: [
      'Place your order on pharmaqolabss.com/checkout and select Cryptocurrency to lock in your automatic 5% OFF.',
      'Sign in to your Coinbase account (or create one) and purchase BTC, USDT, or USDC for your discounted USD order amount.',
      'Select "Send & Receive" → "Send" in Coinbase.',
      'Paste the exact Pharmaqo Labs wallet address we shared for your order and confirm the send amount.',
      'Review the network fee and click "Send Now" to broadcast the transaction.',
      'Take a screenshot once the transfer is marked "Completed" and share it with us via WhatsApp or email.',
    ],
  },
]

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.47 0 .11 5.36.11 11.95c0 2.11.55 4.17 1.6 5.98L0 24l6.23-1.63a11.9 11.9 0 0 0 5.83 1.49h.01c6.59 0 11.95-5.36 11.95-11.95 0-3.19-1.24-6.19-3.5-8.43Zm-8.46 18.36h-.01a9.9 9.9 0 0 1-5.05-1.38l-.36-.21-3.7.97.99-3.6-.24-.37a9.9 9.9 0 0 1-1.52-5.3c0-5.47 4.45-9.92 9.93-9.92 2.65 0 5.14 1.03 7.01 2.91a9.85 9.85 0 0 1 2.91 7.01c0 5.47-4.46 9.92-9.96 9.89Zm5.44-7.43c-.3-.15-1.76-.87-2.04-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.22 3.08.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35Z" />
    </svg>
  )
}

export default function CryptoGuideClient() {
  const { wholesaleConfig } = useCart()
  const [activeProvider, setActiveProvider] = useState<ProviderKey>('moonpay')
  const currentGuide = PROVIDERS.find((p) => p.id === activeProvider) ?? PROVIDERS[0]

  const whatsappNumber = wholesaleConfig.whatsappNumber || brand.support.whatsapp
  const whatsappScreenshotLink = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(
    `Hi ${brand.name}, I'm ready to send my completed crypto payment screenshot for my order on ${brand.domain}.`,
  )}`

  return (
    <div className="w-full bg-paper py-10 sm:py-14">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        {/* Breadcrumb */}
        <nav className="mb-6 flex items-center gap-2 text-xs text-muted" aria-label="Breadcrumb">
          <Link href="/" className="transition-colors hover:text-accent">
            Home
          </Link>
          <span>/</span>
          <span className="font-medium text-ink">How to Pay with Crypto</span>
        </nav>

        {/* Hero Banner */}
        <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm sm:p-10">
          <div className="inline-flex items-center gap-2 rounded-full border border-accent/25 bg-accent-soft px-3.5 py-1 text-[11px] font-bold tracking-wider text-accent uppercase">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Automatic 5% OFF · No Coupon Code Needed</span>
          </div>

          <h1 className="mt-4 font-display text-4xl leading-none font-bold tracking-[0.02em] text-ink uppercase sm:text-5xl">
            How to Buy &amp; Pay with Crypto (Save 5%)
          </h1>

          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
            Paying with Cryptocurrency (<strong className="text-ink">BTC / USDT / USDC</strong>) on{' '}
            <strong className="text-ink">{brand.name} Labs USA</strong> automatically deducts{' '}
            <strong className="text-accent">5% off your USD order subtotal</strong> at checkout.
            Don&apos;t have crypto yet? Follow one of our 3 easy payment options below.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              href="/shop"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-accent px-5 font-display text-sm font-bold tracking-wider text-white uppercase shadow-sm transition-colors hover:bg-accent-hover"
            >
              <span>Shop &amp; Save 5%</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <a
              href={whatsappScreenshotLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-[#25D366] px-5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#1ebe5d]"
            >
              <WhatsAppIcon className="h-4 w-4 text-white" />
              <span>Need Help? Chat on WhatsApp</span>
            </a>
          </div>
        </section>

        {/* 3 Payment Option Selector Cards */}
        <section className="mt-8">
          <p className="font-display text-xs font-bold tracking-widest text-accent uppercase">
            Payment Instructions — Choose Your Provider
          </p>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            {PROVIDERS.map((provider) => {
              const selected = provider.id === activeProvider
              return (
                <button
                  key={provider.id}
                  type="button"
                  onClick={() => setActiveProvider(provider.id)}
                  aria-pressed={selected}
                  className={`flex flex-col justify-between rounded-xl border p-5 text-left transition-all ${
                    selected
                      ? 'border-accent bg-accent-soft/70 shadow-sm ring-1 ring-accent/25'
                      : 'border-border bg-surface hover:border-accent/40 hover:bg-white'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-accent">
                        {provider.optionLabel}
                      </span>
                      <span className="rounded-full bg-paper px-2.5 py-0.5 text-[10px] font-semibold text-muted ring-1 ring-border">
                        {provider.bestFor}
                      </span>
                    </div>
                    <h2 className="mt-2 font-display text-2xl font-bold text-ink uppercase">
                      {provider.name}
                    </h2>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted">{provider.tagline}</p>
                  </div>

                  <span className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-accent">
                    {selected ? 'Viewing Instructions' : 'View Step-by-Step Guide →'}
                  </span>
                </button>
              )
            })}
          </div>
        </section>

        {/* Active Step-by-Step Guide Card */}
        <section className="mt-6 rounded-2xl border border-border bg-surface p-6 shadow-sm sm:p-9">
          <div className="flex flex-col justify-between gap-4 border-b border-border pb-5 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <Wallet className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="font-mono text-xs font-bold text-accent uppercase">
                  {currentGuide.optionLabel} · Step-by-Step
                </p>
                <h2 className="font-display text-2xl font-bold text-ink uppercase sm:text-3xl">
                  How to Pay with {currentGuide.name}
                </h2>
              </div>
            </div>

            <a
              href={currentGuide.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-md border border-accent/30 bg-accent-soft px-4 font-display text-xs font-bold tracking-wider text-accent uppercase transition-colors hover:bg-accent hover:text-white"
            >
              <span>{currentGuide.urlLabel}</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>

          <ol className="mt-6 space-y-3.5">
            {currentGuide.steps.map((stepText, idx) => (
              <li
                key={stepText}
                className="flex items-start gap-3.5 rounded-xl border border-border bg-paper/70 p-4"
              >
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent font-mono text-xs font-bold text-white">
                  {idx + 1}
                </span>
                <p className="pt-0.5 text-sm leading-relaxed text-ink">{stepText}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Important Screenshot Notice */}
        <section className="mt-8 rounded-2xl border border-accent/25 bg-accent-soft/60 p-6 sm:p-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              <div className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white text-accent shadow-xs ring-1 ring-accent/20">
                <Camera className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <p className="font-display text-xs font-bold tracking-widest text-accent uppercase">
                  Important Final Step
                </p>
                <h2 className="mt-1 font-display text-2xl font-bold text-ink uppercase">
                  Send Your Screenshot Once &ldquo;Completed&rdquo;
                </h2>
                <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted">
                  After payment is made, please send us a screenshot once the status shows{' '}
                  <strong className="text-ink">&ldquo;Completed&rdquo;</strong> along with your
                  order reference (<code className="font-mono text-xs text-ink">PQ-ORD-...</code>)
                  via WhatsApp or email (
                  <a
                    href={`mailto:${brand.support.email}`}
                    className="font-medium text-accent underline"
                  >
                    {brand.support.email}
                  </a>
                  ) for immediate dispatch.
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap gap-2.5">
              <a
                href={whatsappScreenshotLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-[#25D366] px-5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#1ebe5d]"
              >
                <WhatsAppIcon className="h-4 w-4 text-white" />
                <span>Send via WhatsApp</span>
              </a>
              <a
                href={`mailto:${brand.support.email}?subject=${encodeURIComponent(
                  `Crypto Payment Screenshot — ${brand.name} Labs`,
                )}`}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-accent/30 bg-white px-5 text-xs font-bold text-accent transition-colors hover:bg-accent hover:text-white"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>Email Screenshot</span>
              </a>
            </div>
          </div>
        </section>

        {/* Trust Strip */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-6 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-[#19C3A6]" aria-hidden="true" />
            Automatic 5% OFF Crypto Orders
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-[#19C3A6]" aria-hidden="true" />
            BTC · USDT · USDC Accepted
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-[#19C3A6]" aria-hidden="true" />
            Fast Email &amp; WhatsApp Updates on Payment &amp; Dispatch
          </span>
        </div>
      </div>
    </div>
  )
}
