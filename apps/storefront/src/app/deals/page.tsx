import type { Metadata } from 'next'
import Link from 'next/link'
import Image from 'next/image'
import { brand } from '@/lib/brand'
import { products, getProductByHandle } from '@/lib/data'
import { getActiveSeasonalPromo, getSeasonalPromoRaw } from '@/lib/promo'
import {
  buildBreadcrumbSchema,
  buildCollectionSchema,
  buildFaqSchema,
  buildPageMetadata,
} from '@/lib/seo'
import ProductCard from '@/components/product-card'
import PromoCountdown from '@/components/promo-countdown'
import JsonLd from '@/components/json-ld'

export const revalidate = 300

const promoRaw = getSeasonalPromoRaw()

export async function generateMetadata(): Promise<Metadata> {
  const active = getActiveSeasonalPromo()
  if (!active) {
    return buildPageMetadata({
      title: 'Seasonal Deals & Storefront Offers',
      description: `Check current and upcoming seasonal offers, automatic 10–30% bulk tier discounts, and 5% cryptocurrency checkout savings on ${brand.domain}.`,
      path: '/deals',
    })
  }
  return buildPageMetadata({
    title: `${active.occasionName}: Spend $150+, Save 10%`,
    description: `${active.subheadline} Valid through Jan 15, 2027 (EST).`,
    path: '/deals',
  })
}

export default function DealsPage() {
  const active = getActiveSeasonalPromo()
  const cfg = active || promoRaw

  const featuredProducts = cfg.featuredHandles
    .map((h) => getProductByHandle(h))
    .filter((p): p is NonNullable<typeof p> => Boolean(p))
  const displayProducts = featuredProducts.length > 0 ? featuredProducts : products.slice(0, 6)

  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: 'Home', path: '/' },
    { name: 'Seasonal Deals', path: '/deals' },
  ])

  const collectionSchema = buildCollectionSchema({
    name: active ? `${active.occasionName} — ${brand.name}` : `Seasonal Deals — ${brand.name}`,
    description: active
      ? active.subheadline
      : `Explore authentic ${brand.name} Labs formulations with automatic bulk tiers and crypto savings.`,
    path: '/deals',
    items: displayProducts.map((p) => ({
      name: p.name,
      path: `/product/${p.handle}`,
      image: p.image,
    })),
  })

  const faqEntries = [
    {
      question: `How does the ${cfg.occasionName} offer at ${brand.name} work?`,
      answer: active
        ? `Orders of $150.00+ automatically receive 10% off in your basket (no coupon code required), and USA standard USPS Priority shipping ($15.00) becomes free on orders of $175.00+.`
        : `Our ${cfg.occasionName} campaign has ended, but you can still save 10–30% automatically on 6+ unit bulk orders and 5% at checkout with Cryptocurrency.`,
    },
    {
      question: 'Can I combine the seasonal 10% offer with wholesale bulk tiers?',
      answer:
        'To protect consistent pricing, seasonal spend discounts and wholesale bulk tiers (10% at 6+, 15% at 12+, 20% at 25+, 25% at 50+, 30% at 100+ units) use a best-of rule — your basket automatically applies whichever discount is larger, never double-stacked.',
    },
    {
      question: 'Does the 5% Cryptocurrency discount apply on top?',
      answer:
        'Yes. Paying with Cryptocurrency (BTC, USDT, or USDC) at checkout deducts an additional 5% from your basket subtotal (minimum order subtotal is $100.00).',
    },
    {
      question: 'Which shipping methods qualify for Free USA Delivery at $175+?',
      answer:
        'USA Domestic USPS Priority Tracked ($15.00, 2–4 business days) is automatically waived ($0.00) when your USA order subtotal is $175.00 or more. Express UPS/FedEx ($35.00) and international couriers remain at standard rates.',
    },
  ]

  const faqSchema = buildFaqSchema(faqEntries)

  return (
    <div className="w-full bg-[#F6F5F1] py-10 sm:py-14">
      <JsonLd data={breadcrumbSchema} />
      <JsonLd data={collectionSchema} />
      <JsonLd data={faqSchema} />

      <div className="max-w-[1280px] mx-auto px-6 sm:px-8 flex flex-col gap-10">
        <nav className="flex items-center gap-2 text-xs text-[#5B6470]">
          <Link href="/" className="hover:text-accent">
            Home
          </Link>
          <span>/</span>
          <span className="text-[#0E1116] font-medium">Deals</span>
        </nav>

        {/* Hero Banner (Active vs Ended State) */}
        {active ? (
          <section className="rounded-2xl bg-[#0E1116] text-[#F6F5F1] border border-[#2B3440] p-7 sm:p-10 lg:p-12 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8">
            <div className="max-w-2xl flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#19C3A6]/15 border border-[#19C3A6]/40 font-display text-xs font-bold uppercase tracking-[0.16em] text-[#19C3A6]">
                  {active.badgeLabel} · {active.occasionName}
                </span>
                <PromoCountdown endAt={active.endAt} />
              </div>
              <h1 className="font-display font-bold text-4xl sm:text-5xl lg:text-6xl uppercase tracking-tight text-white">
                {active.headline}
              </h1>
              <p className="text-sm sm:text-base text-[#C9CDD2] leading-relaxed">
                {active.subheadline}
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <Link
                  href="/shop"
                  className="inline-flex items-center justify-center min-h-[48px] px-7 bg-accent text-white font-display font-bold text-xs uppercase tracking-wider rounded-md hover:bg-accent-bright transition-colors"
                >
                  Shop Eligible Catalog →
                </Link>
                <Link
                  href="/wholesale"
                  className="inline-flex items-center justify-center min-h-[48px] px-7 border border-[#F6F5F1] text-[#F6F5F1] font-display font-bold text-xs uppercase tracking-wider rounded-md hover:bg-white/10 transition-colors"
                >
                  Bulk Order Builder (Up to 30% Off)
                </Link>
              </div>
            </div>

            <div className="bg-[#1A2029] border border-[#2B3440] rounded-xl overflow-hidden max-w-sm w-full flex flex-col text-xs">
              <div className="relative h-44 w-full overflow-hidden border-b border-[#2B3440]">
                <Image
                  src="/images/brand/athlete-strength-training.jpg"
                  alt="Strength athlete training — Year-End & New Year Kickoff"
                  width={760}
                  height={440}
                  priority
                  className="h-full w-full object-cover object-top"
                />
              </div>
              <div className="p-6 flex flex-col gap-3">
                <span className="font-display font-bold uppercase tracking-wider text-sm text-[#D98CE6]">
                  3-Step Automatic Checkout
                </span>
                <div className="border-t border-[#2B3440] pt-3 space-y-2.5 text-[#C9CDD2]">
                  <p>
                    <strong className="text-white">1. Build $150+ Basket:</strong> 10% seasonal
                    savings apply automatically (or higher 6+/12+/25+/50+/100+ bulk tier).
                  </p>
                  <p>
                    <strong className="text-white">2. Reach $175+ (USA):</strong> USPS Priority
                    Tracked ($15.00) drops to $0.00 automatically.
                  </p>
                  <p>
                    <strong className="text-white">3. Pay via Crypto (+5%):</strong> Optional extra
                    5% off subtotal with BTC, USDT, or USDC.
                  </p>
                </div>
              </div>
            </div>
          </section>
        ) : (
          <section className="rounded-2xl bg-[#0E1116] text-[#F6F5F1] border border-[#2B3440] p-7 sm:p-10 flex flex-col gap-4">
            <span className="text-xs font-bold uppercase tracking-[0.16em] text-[#D98CE6]">
              Seasonal Campaign Update
            </span>
            <h1 className="font-display font-bold text-3xl sm:text-5xl uppercase text-white">
              Our {cfg.occasionName} Offer Has Ended
            </h1>
            <p className="text-sm sm:text-base text-[#C9CDD2] max-w-2xl leading-relaxed">
              Next scheduled event: <strong className="text-white">{cfg.nextCampaignTeaser}</strong>
              . Everyday savings remain active: automatic 10–30% wholesale bulk tiers (6+ units) and
              5% off Cryptocurrency checkout.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                href="/shop"
                className="inline-flex items-center justify-center min-h-[48px] px-7 bg-accent text-white font-display font-bold text-xs uppercase tracking-wider rounded-md hover:bg-accent-bright transition-colors"
              >
                Browse Full Catalog
              </Link>
              <Link
                href="/wholesale"
                className="inline-flex items-center justify-center min-h-[48px] px-7 border border-[#F6F5F1] text-[#F6F5F1] font-display font-bold text-xs uppercase tracking-wider rounded-md hover:bg-white/10 transition-colors"
              >
                Bulk Tier Pricing
              </Link>
            </div>
          </section>
        )}

        {/* Quick Answer */}
        <section className="bg-white border border-[#E3E1DA] rounded-xl p-6 shadow-sm">
          <h2 className="font-display font-bold text-lg uppercase text-[#0E1116]">
            Quick Answer: {cfg.occasionName} Savings &amp; Shipping Rules
          </h2>
          <p className="mt-2 text-xs sm:text-sm text-[#3D4650] leading-relaxed">
            {active
              ? `During the ${active.occasionName} window (Dec 14, 2026 – Jan 15, 2027 EST), orders of $150.00 or more automatically receive 10% off (using a best-of rule alongside 10–30% bulk tiers), and USA orders of $175.00 or more qualify for Free USPS Priority Tracked Shipping ($15.00 waived). All totals are re-verified on the server at checkout.`
              : `Everyday storefront savings on ${brand.domain} include automatic 10% (6–11 units), 15% (12–24), 20% (25–49), 25% (50–99), and 30% (100+ units) bulk tier discounts plus 5% off Cryptocurrency checkout.`}
          </p>
        </section>

        {/* Featured Eligible Products */}
        <section className="flex flex-col gap-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display font-bold text-2xl sm:text-3xl uppercase text-[#0E1116]">
                Featured Lab-Tested Picks
              </h2>
              <p className="text-xs sm:text-sm text-[#5B6470] mt-1">
                Eligible across all 101 stocked catalog items with public batch verification.
              </p>
            </div>
            <Link
              href="/shop"
              className="text-xs font-bold uppercase tracking-wider text-[#5D0261] underline"
            >
              View All {products.length} Products →
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {displayProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>

        {/* Plain-Language Terms & FAQ */}
        <section className="grid gap-8 lg:grid-cols-2">
          <div className="bg-white border border-[#E3E1DA] rounded-xl p-6 sm:p-7 shadow-sm flex flex-col gap-3">
            <h2 className="font-display font-bold text-xl uppercase text-[#0E1116]">
              Offer Terms &amp; Transparency
            </h2>
            <ul className="text-xs sm:text-sm text-[#3D4650] space-y-2 list-disc pl-5 leading-relaxed">
              <li>
                <strong>Promotion Period:</strong> Dec 14, 2026 (00:00 EST) – Jan 15, 2027 (23:59
                EST). Operated by {brand.legalName}.
              </li>
              <li>
                <strong>Best-of Stacking:</strong> Spend $150+ (10% off) does not double-stack with
                wholesale bulk tiers (10–30% off) or sale prices; your cart automatically applies
                whichever unit subtotal is lower.
              </li>
              <li>
                <strong>Free USA Standard Shipping:</strong> Automatically waives the $15.00 USPS
                Priority fee on US orders ≥ $175.00 post-promo subtotal. Express UPS/FedEx ($35.00)
                and international rates are unchanged.
              </li>
              <li>
                <strong>Returns &amp; Payments:</strong> Unopened sealed items qualify for 30-day
                returns. Minimum order subtotal is $100.00.
              </li>
            </ul>
          </div>

          <div className="bg-white border border-[#E3E1DA] rounded-xl p-6 sm:p-7 shadow-sm flex flex-col gap-4">
            <h2 className="font-display font-bold text-xl uppercase text-[#0E1116]">
              Frequently Asked Questions
            </h2>
            <div className="space-y-4">
              {faqEntries.map((item) => (
                <div key={item.question} className="border-b border-[#E3E1DA] pb-3 last:border-0">
                  <h3 className="font-semibold text-sm text-[#0E1116]">{item.question}</h3>
                  <p className="text-xs sm:text-sm text-[#5B6470] mt-1 leading-relaxed">
                    {item.answer}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
