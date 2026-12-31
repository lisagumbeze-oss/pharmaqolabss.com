import React from 'react'
import { buildBreadcrumbSchema, buildPageMetadata, buildWebPageSchema } from '@/lib/seo'
import JsonLd from '@/components/json-ld'
import CryptoGuideClient from './crypto-guide-client'

const PAGE_TITLE = 'How to Buy & Pay with Crypto (Save 5%)'
const PAGE_DESCRIPTION =
  'Step-by-step guide to paying with Bitcoin (BTC), USDT, or USDC on Pharmaqo Labs USA using MoonPay, buy.bitcoin.com, or Coinbase. Save 5% automatically at checkout.'

export const metadata = buildPageMetadata({
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  path: '/how-to-pay-with-crypto',
})

export default function HowToPayWithCryptoPage() {
  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: 'Home', path: '/' },
    { name: 'How to Pay with Crypto', path: '/how-to-pay-with-crypto' },
  ])
  const pageSchema = buildWebPageSchema({
    type: 'WebPage',
    name: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    path: '/how-to-pay-with-crypto',
  })

  return (
    <>
      <JsonLd data={breadcrumbSchema} />
      <JsonLd data={pageSchema} />
      <CryptoGuideClient />
    </>
  )
}
