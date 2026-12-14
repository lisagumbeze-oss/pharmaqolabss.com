import type { ReactNode } from 'react'
import { buildBreadcrumbSchema, buildPageMetadata, buildWebPageSchema } from '@/lib/seo'
import JsonLd from '@/components/json-ld'
import QuickAnswer from '@/components/quick-answer'
import InternalLinkHub from '@/components/internal-link-hub'

const CONTACT_TITLE = 'Contact USA Support — Order, Batch & Wholesale Help'
const CONTACT_DESC =
  'Contact the Pharmaqo USA support team via email (info@pharmaqolabss.com) or WhatsApp only (+1 (912) 838-9469) for order queries, batch verification, or wholesale inquiries.'

export const metadata = buildPageMetadata({
  title: CONTACT_TITLE,
  description: CONTACT_DESC,
  path: '/contact',
})

export default function ContactLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <JsonLd
        data={buildBreadcrumbSchema([
          { name: 'Home', path: '/' },
          { name: 'Contact', path: '/contact' },
        ])}
      />
      <JsonLd
        data={buildWebPageSchema({
          type: 'ContactPage',
          name: CONTACT_TITLE,
          description: CONTACT_DESC,
          path: '/contact',
        })}
      />
      <QuickAnswer path="/contact" includeSchema={false} />
      {children}
      <InternalLinkHub path="/contact" />
    </>
  )
}
