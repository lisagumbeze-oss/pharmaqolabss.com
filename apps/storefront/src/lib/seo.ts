import type { Metadata } from 'next'
import { brand } from '@/lib/brand'

export const SITE_URL = brand.url.replace(/\/+$/, '')
export const ORG_ID = `${SITE_URL}/#organization`
export const WEBSITE_ID = `${SITE_URL}/#website`
export const LAST_UPDATED_ISO = '2026-12-14'

export interface PageMetadataOptions {
  /** Page title WITHOUT brand suffix (root layout template appends `| Pharmaqo`) */
  title: string
  description: string
  /** Relative path starting with `/` (e.g. `/about`, `/shop`, `/product/slug`) */
  path: string
  /** Optional OG image URL (relative or absolute) */
  image?: string
  imageAlt?: string
  type?: 'website' | 'article'
  noIndex?: boolean
}

export function buildAbsoluteUrl(path: string): string {
  if (!path || path === '/') return SITE_URL
  const clean = path.startsWith('/') ? path : `/${path}`
  return `${SITE_URL}${clean}`
}

export function buildPageMetadata(options: PageMetadataOptions): Metadata {
  const canonicalPath = options.path.startsWith('/') ? options.path : `/${options.path}`
  const absoluteUrl = buildAbsoluteUrl(canonicalPath)
  const ogImage = options.image || '/og-image.png'
  const ogAlt = options.imageAlt || `${options.title} — ${brand.name}`

  return {
    title: options.title,
    description: options.description,
    alternates: {
      canonical: canonicalPath,
    },
    ...(options.noIndex
      ? {
          robots: {
            index: false,
            follow: false,
          },
        }
      : {}),
    openGraph: {
      type: options.type || 'website',
      locale: brand.locale,
      url: absoluteUrl,
      siteName: brand.name,
      title: `${options.title} | ${brand.name}`,
      description: options.description,
      images: [
        {
          url: ogImage,
          width: 1200,
          height: 630,
          alt: ogAlt,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${options.title} | ${brand.name}`,
      description: options.description,
      images: [ogImage],
    },
  }
}

export function buildOrganizationAndWebsiteGraph(): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': ORG_ID,
        name: brand.name,
        legalName: brand.legalName,
        url: SITE_URL,
        logo: {
          '@type': 'ImageObject',
          url: `${SITE_URL}/images/logo.png`,
        },
        image: `${SITE_URL}/og-image.png`,
        email: brand.support.email,
        address: {
          '@type': 'PostalAddress',
          streetAddress: '1209 Orange Street',
          addressLocality: 'Wilmington',
          addressRegion: 'DE',
          postalCode: '19801',
          addressCountry: 'US',
        },
        contactPoint: [
          {
            '@type': 'ContactPoint',
            contactType: 'customer support',
            email: brand.support.email,
            areaServed: ['US', 'CA', 'GB', 'EU', 'Worldwide'],
            availableLanguage: ['English'],
          },
        ],
      },
      {
        '@type': 'WebSite',
        '@id': WEBSITE_ID,
        url: SITE_URL,
        name: brand.name,
        description:
          'USA-based Pharmaqo Labs storefront delivering lab-tested formulations with public batch verification, retail and wholesale bulk pricing in USD, and tracked US & worldwide delivery.',
        inLanguage: 'en-US',
        publisher: {
          '@id': ORG_ID,
        },
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `${SITE_URL}/shop?q={search_term_string}`,
          },
          'query-input': 'required name=search_term_string',
        },
      },
    ],
  }
}

export interface BreadcrumbItem {
  name: string
  path: string
}

export function buildBreadcrumbSchema(items: BreadcrumbItem[]): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: buildAbsoluteUrl(item.path),
    })),
  }
}

export function buildWebPageSchema(options: {
  type?: 'WebPage' | 'AboutPage' | 'ContactPage' | 'CollectionPage' | 'FAQPage'
  name: string
  description: string
  path: string
  dateModified?: string
}): Record<string, unknown> {
  const url = buildAbsoluteUrl(options.path)
  return {
    '@context': 'https://schema.org',
    '@type': options.type || 'WebPage',
    '@id': `${url}#webpage`,
    url,
    name: options.name,
    description: options.description,
    inLanguage: 'en-US',
    dateModified: options.dateModified || LAST_UPDATED_ISO,
    isPartOf: {
      '@id': WEBSITE_ID,
    },
    about: {
      '@id': ORG_ID,
    },
  }
}

export function buildFaqSchema(
  entries: { question: string; answer: string }[],
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: entries.map((entry) => ({
      '@type': 'Question',
      name: entry.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: entry.answer,
      },
    })),
  }
}

export function buildCollectionSchema(options: {
  name: string
  description: string
  path: string
  items: { name: string; path: string; image?: string }[]
}): Record<string, unknown> {
  const url = buildAbsoluteUrl(options.path)
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    '@id': `${url}#collection`,
    url,
    name: options.name,
    description: options.description,
    inLanguage: 'en-US',
    isPartOf: { '@id': WEBSITE_ID },
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: options.items.length,
      itemListElement: options.items.slice(0, 50).map((item, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: item.name,
        url: buildAbsoluteUrl(item.path),
        ...(item.image ? { image: buildAbsoluteUrl(item.image) } : {}),
      })),
    },
  }
}

export interface ProductSeoOverride {
  title: string
  description: string
}

/**
 * Targeted title/description overrides for high-impression and striking-distance
 * USA & Worldwide organic ranking products.
 */
export const PRODUCT_SEO_OVERRIDES: Record<string, ProductSeoOverride> = {
  'hcg-5000iu-pharmaqo-labs': {
    title: 'HCG 5000iu Pharmaqo Labs USA — Lab Tested',
    description:
      'Order Pharmaqo Labs HCG 5000iu online in the USA with tracked USPS Priority or UPS/FedEx Express delivery, independent lab verification, and up to 30% bulk savings.',
  },
  'clenbuterol-pharmaqo-labs': {
    title: 'Buy Clenbuterol 40mcg Tablets USA (Clenbolic)',
    description:
      'Buy Pharmaqo Labs Clenbuterol 40mcg tablets (Clenbolic / Clen pills) online in the USA. Independently batch tested with tracked US & worldwide delivery and up to 30% bulk savings.',
  },
  'proviron-pharmaqo-labs-50tab-25mg': {
    title: 'Proviron 25mg (50 Tabs) — Pharmaqo Labs USA',
    description:
      'Buy authentic Pharmaqo Labs Proviron 25mg (50 tablets, Mesterolone) online in the USA. Batch verified, tracked US & worldwide dispatch, and 10–30% bulk tier discounts.',
  },
  'mt-2-melanotan-10mg-pharmaqo-labs': {
    title: 'MT-2 Melanotan 2 (10mg) USA — Pharmaqo Labs',
    description:
      'Order Pharmaqo Labs MT-2 (Melanotan 2, 10mg) with tracked USPS/UPS USA & worldwide delivery, public batch lab reports, and bulk tier savings up to 30%.',
  },
  'tri-ester-test-400-pharmaqo-labs': {
    title: 'Tri-Ester Test 400 (400mg/ml) — Pharmaqo Labs USA',
    description:
      'Shop Pharmaqo Labs Tri-Ester Test 400 online in the USA. Lab-verified formulation with tracked USPS & UPS/FedEx Express delivery and wholesale bulk discounts.',
  },
  'anavar-10mg-pharmaqo-labs': {
    title: 'Anavar 10mg (Oxandrolone) USA — Pharmaqo Labs',
    description:
      'Order lab-tested Pharmaqo Labs Anavar 10mg in the USA. Public batch certificates, tracked US & worldwide courier delivery, and automatic 10–30% wholesale tier discounts.',
  },
  'anavar-50mg-pharmaqo-labs': {
    title: 'Anavar 50mg (Oxandrolone) USA — Pharmaqo Labs',
    description:
      'Shop Pharmaqo Labs Anavar 50mg tablets online in the USA with independent batch lab testing, tracked US & worldwide delivery, and bulk tier pricing up to 30% off.',
  },
  'caber-cabergoline-pharmaqo-labs-10tab1mg': {
    title: 'Buy Cabergoline 1mg (10 Tabs) USA — Pharmaqo Labs',
    description:
      'Buy Pharmaqo Labs Cabergoline 1mg (10 tablets) online in the USA. Independently batch tested with fast tracked US & worldwide dispatch and bulk savings up to 30%.',
  },
  'primobolan-depot-pharmaqo-labs': {
    title: 'Primobolan Depot (100mg/ml) USA — Pharmaqo Labs',
    description:
      'Shop authentic Pharmaqo Labs Primobolan Depot online in the USA. Independent lab test verification, tracked US & worldwide delivery, and automatic bulk tier discounts.',
  },
  'testosterone-e-300mg-pharmaqo-labs-amps': {
    title: 'Testosterone E 300mg/ml Amps USA — Lab Tested',
    description:
      'Order Pharmaqo Labs Testosterone E 300mg/ml ampoules in the USA. Batch tested for purity and potency with tracked US & worldwide courier dispatch and bulk pricing.',
  },
  'testosterone-c-200mg-pharmaqo-labs-amps': {
    title: 'Pharmaqo Test C 200mg/ml Amps USA — Lab Tested',
    description:
      'Shop Pharmaqo Labs Testosterone C 200mg/ml ampoules (Pharmaqo Test C) online in the USA. Independent lab verification, tracked US & worldwide delivery, and up to 30% wholesale savings.',
  },
  'yk11-5mg-pharmaqo-labs': {
    title: 'YK-11 (5mg) SARMs USA — Pharmaqo Labs',
    description:
      'Order Pharmaqo Labs YK-11 5mg online in the USA. Lab-verified SARM formulation with tracked US & worldwide shipping and automatic 10–30% wholesale tier discounts.',
  },
  'clomid-50mg-pharmaqo-labs': {
    title: 'Buy Clomid 50mg (Clomiphene) USA — Lab Tested',
    description:
      'Buy authentic Pharmaqo Labs Clomid 50mg tablets online in the USA. Independently batch tested for purity and potency with tracked US & worldwide delivery and 10–30% bulk savings.',
  },
  'tamoxifen-nolvadex-20mg-pharmaqo-labs': {
    title: 'Buy Nolvadex 20mg USA (Tamoxifen) — Pharmaqo Labs',
    description:
      'Order lab-tested Pharmaqo Labs Tamoxifen (Nolvadex) 20mg tablets online in the USA. Public batch lab reports, tracked US & worldwide courier dispatch, and automatic wholesale tiers.',
  },
  'halotestin-pharmaqo-labs-10mg-60tabs': {
    title: 'Buy Halotestin 10mg (60 Tabs) USA — Lab Tested',
    description:
      'Check Pharmaqo Labs Halotestin 10mg (60 tablets) USD price and order online in the USA with independent lab verification, tracked US & worldwide delivery, and automatic 10–30% bulk discounts.',
  },
  'winstrol-100-inject-pharmaqo-labs': {
    title: 'Winstrol 100 Injection USA Price — Pharmaqo Labs',
    description:
      'Order Pharmaqo Labs Winstrol 100mg/ml injectable online in the USA. Transparent USD retail and bulk tier pricing, ISO/IEC 17025 lab testing, and tracked US & worldwide dispatch.',
  },
  'dhb-1-testosterone-cypionate-test-cyp-dhb-pharmaqo-labs': {
    title: 'DHB 1-Testosterone Cypionate USA — Lab Tested',
    description:
      'Shop Pharmaqo Labs DHB 1-Testosterone Cypionate online in the USA. Independently batch verified with tracked USPS & UPS/FedEx delivery and automatic bulk discounts up to 30%.',
  },
  'masteron-drostanolone-propionate-100mg-pharmaqo-labs-amps': {
    title: 'Masteron Propionate 100mg Amps USA — Lab Tested',
    description:
      'Buy Pharmaqo Labs Masteron (Drostanolone Propionate 100mg/ml ampoules) online in the USA. Independent lab certificates, tracked US & worldwide delivery, and up to 30% bulk savings.',
  },
}

export const CATEGORY_SEO_OVERRIDES: Record<string, ProductSeoOverride> = {
  pharmagrade: {
    title: 'PHARMAGRADE Cycle Stacks USA (USD) — Pharmaqo Labs',
    description:
      'Shop Pharmaqo Labs PHARMAGRADE beginner & advanced cutting and bulking cycle stacks priced in USD with automatic 10–30% bulk tier discounts and tracked US & worldwide delivery.',
  },
  pct: {
    title: 'PCT Supplements & Post Cycle Support USA — Pharmaqo Labs',
    description:
      'Shop lab-tested Pharmaqo Labs PCT supplements and post-cycle support products in the USA with public batch reports, tracked US & worldwide delivery, and up to 30% bulk savings.',
  },
  sustanon: {
    title: 'Buy Sustanon 250 USA — Lab-Tested Pharmaqo Labs',
    description:
      'Buy authentic Pharmaqo Labs Sustanon online in the USA. Independently lab tested with tracked USPS & UPS/FedEx Express delivery and automatic 10–30% bulk tier discounts.',
  },
  sarms: {
    title: 'Buy SARMs Capsules USA — Lab-Tested Pharmaqo Labs',
    description:
      'Shop Pharmaqo Labs SARMs capsules online in the USA (including YK-11, MK-677 and more). Public third-party lab verification, tracked US & worldwide shipping, and up to 30% bulk savings.',
  },
  testosterone: {
    title: 'Pharmaqo Testosterone USA — Lab-Tested Formulations',
    description:
      'Order authentic Pharmaqo Labs Testosterone formulations online in the USA with independent batch certificates, tracked US & worldwide courier dispatch, and automatic bulk savings.',
  },
}
