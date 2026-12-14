import type { ReactNode } from 'react'
import { buildPageMetadata } from '@/lib/seo'

export const metadata = buildPageMetadata({
  title: 'Checkout',
  description:
    'Complete your Pharmaqo order with Cash App, Zelle, Chime, Bank Transfer, or Cryptocurrency (5% off). Orders under $100 are payable by Cryptocurrency only.',
  path: '/checkout',
  noIndex: true,
})

export default function CheckoutLayout({ children }: { children: ReactNode }) {
  return <>{children}</>
}
