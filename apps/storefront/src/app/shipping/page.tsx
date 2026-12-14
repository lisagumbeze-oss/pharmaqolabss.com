import React from 'react'
import Link from 'next/link'
import {
  LAST_UPDATED_ISO,
  buildBreadcrumbSchema,
  buildPageMetadata,
  buildWebPageSchema,
} from '@/lib/seo'
import JsonLd from '@/components/json-ld'
import QuickAnswer from '@/components/quick-answer'
import FaqSection from '@/components/faq-section'
import InternalLinkHub from '@/components/internal-link-hub'

const SHIPPING_TITLE = 'USA & Worldwide Shipping Rates and 30-Day Returns'
const SHIPPING_DESC =
  'Tracked USA delivery via USPS Priority Mail ($15.00) and UPS/FedEx Express ($35.00), Canada ($25.00 / $45.00), worldwide DHL Express ($65.00), and 30-day unopened returns.'

export const metadata = buildPageMetadata({
  title: SHIPPING_TITLE,
  description: SHIPPING_DESC,
  path: '/shipping',
})

export default function ShippingPage() {
  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: 'Home', path: '/' },
    { name: 'Shipping & Returns', path: '/shipping' },
  ])
  const pageSchema = buildWebPageSchema({
    type: 'WebPage',
    name: SHIPPING_TITLE,
    description: SHIPPING_DESC,
    path: '/shipping',
  })

  return (
    <div className="w-full bg-[#F6F5F1] py-12 sm:py-16">
      <JsonLd data={breadcrumbSchema} />
      <JsonLd data={pageSchema} />
      <div className="max-w-[840px] mx-auto px-6 sm:px-8 flex flex-col gap-8">
        <nav className="flex items-center gap-2 text-xs text-[#5B6470]">
          <Link href="/" className="hover:text-accent">
            Home
          </Link>
          <span>/</span>
          <span className="text-[#0E1116] font-medium">Shipping & Returns</span>
        </nav>

        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-accent">
            USA &amp; Worldwide Fulfillment
          </span>
          <h1 className="font-display font-bold text-4xl sm:text-5xl uppercase tracking-[0.02em] text-[#0E1116] mt-1">
            Shipping & 30-Day Returns
          </h1>
        </div>

        <QuickAnswer path="/shipping" contained={false} includeSchema={false} />

        <div className="bg-white border border-[#E3E1DA] rounded-2xl p-8 sm:p-10 flex flex-col gap-6 text-sm text-[#3D4650] leading-relaxed shadow-sm">
          <p className="rounded-xl border border-[#E3E1DA] bg-paper/60 p-4 text-xs sm:text-sm text-[#0E1116]">
            <strong>Summary:</strong> USA orders ship via USPS Priority Mail Tracked ($15.00, 2–4
            business days) or UPS / FedEx Express Priority ($35.00 when ordered before 2 pm EST).
            Canada orders ship via USPS / UPS Tracked ($25.00 / $45.00), and worldwide orders via
            International Tracked Courier ($35.00) or DHL Express ($65.00). Unopened sealed items
            qualify for a 30-day return.
          </p>
          <div>
            <h2 className="font-display font-bold text-lg uppercase text-[#0E1116] mb-2">
              USA Domestic Shipping Rates
            </h2>
            <div className="border border-[#E3E1DA] rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs" aria-label="USA Shipping rates">
                <thead className="bg-paper border-b border-[#E3E1DA] font-bold text-[#0E1116] uppercase">
                  <tr>
                    <th scope="col" className="p-3">
                      Service
                    </th>
                    <th scope="col" className="p-3">
                      Transit Time
                    </th>
                    <th scope="col" className="p-3">
                      Cost
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3E1DA]">
                  <tr>
                    <td className="p-3 font-semibold">USPS Priority Mail Tracked</td>
                    <td className="p-3">2–4 business days</td>
                    <td className="p-3 font-bold">$15.00</td>
                  </tr>
                  <tr>
                    <td className="p-3 font-semibold">UPS / FedEx Express Priority</td>
                    <td className="p-3">1–2 business days (order by 2pm EST)</td>
                    <td className="p-3 font-bold">$35.00</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h2 className="font-display font-bold text-lg uppercase text-[#0E1116] mb-2">
              Canada &amp; North America Delivery
            </h2>
            <p className="mb-3">
              We ship to Canada via USPS / UPS Tracked Canada ($25.00, 4–7 business days) and DHL /
              FedEx Express Priority ($45.00, 2–3 business days) with cross-border customs
              documentation included.
            </p>
            <h2 className="font-display font-bold text-lg uppercase text-[#0E1116] mb-2 mt-5">
              Worldwide Delivery (UK, Europe &amp; International)
            </h2>
            <p>
              We ship worldwide from the USA via International Tracked Courier ($35.00, 7–12
              business days) or DHL Express Worldwide Priority ($65.00, 3–5 business days). Local
              import duties or taxes may apply upon arrival.
            </p>
          </div>

          <div>
            <h2 className="font-display font-bold text-lg uppercase text-[#0E1116] mb-2">
              30-Day Money Back Guarantee
            </h2>
            <p>
              We take extreme pride in our clinical-grade supplements. If you change your mind,
              return any unopened tub with safety induction seal intact within 30 days of receipt
              for an immediate, full refund.
            </p>
            <p className="text-xs text-[#5B6470] mt-4 pt-4 border-t border-[#E3E1DA]">
              Policy last updated: {LAST_UPDATED_ISO}
            </p>
          </div>
        </div>
      </div>
      <div className="mt-12">
        <FaqSection path="/shipping" />
      </div>
      <div>
        <InternalLinkHub path="/shipping" />
      </div>
    </div>
  )
}
