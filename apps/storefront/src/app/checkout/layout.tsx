import type { ReactNode } from 'react'
import { buildPageMetadata } from '@/lib/seo'

export const metadata = buildPageMetadata({
  title: 'Checkout',
  description:
    'Complete your Pharmaqo order with Cryptocurrency (5% off), Chime, Bank Transfer, Zelle, or Gift Card. Orders under $100 are payable by Cryptocurrency only.',
  path: '/checkout',
  noIndex: true,
})

export default function CheckoutLayout({ children }: { children: ReactNode }) {
  return <>{children}</>
}
