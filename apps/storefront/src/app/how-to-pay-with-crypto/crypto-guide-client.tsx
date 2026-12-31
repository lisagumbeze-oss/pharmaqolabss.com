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
import ContactChannelButtons from '@/components/contact-channel-buttons'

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

export default function CryptoGuideClient() {
  const [activeProvider, setActiveProvider] = useState<ProviderKey>('moonpay')
  const currentGuide = PROVIDERS.find((p) => p.id === activeProvider) ?? PROVIDERS[0]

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
            <ContactChannelButtons
              variant="buttons"
              location="crypto_guide"
              pageType="crypto_guide"
              whatsappLabel="Need Help? WhatsApp"
              telegramLabel="Message on Telegram"
              linkParams={{ context: 'crypto' }}
            />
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
              <ContactChannelButtons
                variant="buttons"
                location="crypto_guide"
                pageType="crypto_guide"
                whatsappLabel="Send via WhatsApp"
                telegramLabel="Send via Telegram"
                linkParams={{ context: 'crypto' }}
              />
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
