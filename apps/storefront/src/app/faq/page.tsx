'use client'

import React from 'react'
import Link from 'next/link'
import { Accordion } from '@pharmaqo/ui'
import { brand } from '@/lib/brand'

const faqItems = [
  {
    id: 'batch-lookup',
    title: 'How do I check the lab report for my tub?',
    content: (
      <p className="text-sm text-[#3D4650] leading-relaxed">
        Every tub has a 6-character batch code printed beside the expiry date (e.g. PQ-2401). Simply
        enter this code on our Batch Results page or directly on the product page to view the
        third-party Certificate of Analysis.
      </p>
    ),
  },
  {
    id: 'delivery-times',
    title: 'What are your USA and worldwide shipping rates and times?',
    content: (
      <p className="text-sm text-[#3D4650] leading-relaxed">
        USA orders placed before 2 pm EST are dispatched the same business day via USPS Priority
        Mail Tracked ($15.00, 2–4 business days) or UPS / FedEx Express Priority ($35.00, 1–2
        business days). Canada orders ship via USPS / UPS Tracked ($25.00, 4–7 business days) or DHL
        / FedEx Express ($45.00, 2–3 business days). Worldwide shipments outside North America ship
        via International Tracked Courier ($35.00) or DHL Express Worldwide ($65.00).
      </p>
    ),
  },
  {
    id: 'payment-methods',
    title: 'What payment methods and bulk discounts do you offer?',
    content: (
      <p className="text-sm text-[#3D4650] leading-relaxed">
        For orders of $100.00 or more, we accept Chime, Bank Transfer, Zelle, Gift Card, and
        Cryptocurrency (BTC, USDT, USDC — with an automatic 5% checkout discount). Orders under
        $100.00 are payable by Cryptocurrency only. Orders of 10+ units also qualify automatically
        for wholesale tier savings: 5% off at 10+ units, 10% off at 50+ units, and 15% off at 100+
        units.
      </p>
    ),
  },
  {
    id: 'returns-policy',
    title: 'What is your 30-day guarantee?',
    content: (
      <p className="text-sm text-[#3D4650] leading-relaxed">
        We offer a no-questions-asked 30-day return policy for unopened items in their original
        sealed packaging. Contact {brand.support.email} to generate a prepaid return label.
      </p>
    ),
  },
  {
    id: 'age-gate',
    title: 'Why do stimulant pre-workouts require age confirmation?',
    content: (
      <p className="text-sm text-[#3D4650] leading-relaxed">
        In accordance with US industry safety standards regarding high-potency caffeine formulas, we
        require purchasers to verify they are 21 years of age or older before adding stimulant
        formulas to their basket.
      </p>
    ),
  },
  {
    id: 'vegan-gluten',
    title: 'Are your products suitable for dietary restrictions?',
    content: (
      <p className="text-sm text-[#3D4650] leading-relaxed">
        All dietary flags (Vegan, Gluten-free, Stimulant-free) are verified by raw-material
        certificates and clearly displayed on each product card and nutrition facts label.
      </p>
    ),
  },
]

export default function FAQPage() {
  return (
    <div className="w-full bg-[#F6F5F1] py-12 sm:py-16 min-h-screen">
      <div className="max-w-[900px] mx-auto px-6 sm:px-8 flex flex-col gap-8">
        <nav className="flex items-center gap-2 text-xs text-[#5B6470]">
          <Link href="/" className="hover:text-accent">
            Home
          </Link>
          <span>/</span>
          <span className="text-[#0E1116] font-medium">FAQ</span>
        </nav>

        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-accent">
            Customer Support
          </span>
          <h1 className="font-display font-bold text-4xl sm:text-6xl uppercase tracking-[0.02em] text-[#0E1116] mt-1">
            Frequently Asked Questions
          </h1>
        </div>

        <div className="bg-white border border-[#E3E1DA] rounded-2xl p-6 sm:p-10 shadow-sm">
          <Accordion items={faqItems} multiple />
        </div>

        <div className="bg-[#1A2029] text-white rounded-xl p-6 flex flex-wrap gap-4 items-center justify-between">
          <div>
            <p className="font-bold text-base">Still have questions?</p>
            <p className="text-xs text-[#A0A8B4]">
              Our USA scientific support team responds within 24 hours.
            </p>
          </div>
          <Link
            href="/contact"
            className="inline-flex h-11 items-center px-5 bg-accent text-white font-display font-bold text-xs uppercase tracking-wider rounded-md hover:bg-accent-bright"
          >
            Contact Team
          </Link>
        </div>
      </div>
    </div>
  )
}
