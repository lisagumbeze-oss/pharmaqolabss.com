import type { MetadataRoute } from 'next'
import { brand } from '@/lib/brand'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${brand.name} — ${brand.tagline}`,
    short_name: brand.name,
    description:
      'USA-based Pharmaqo Labs storefront delivering lab-tested formulations with public batch verification, retail and wholesale bulk pricing, and tracked USA & worldwide delivery.',
    start_url: '/',
    display: 'standalone',
    background_color: '#F6F5F1',
    theme_color: '#0E1116',
    icons: [
      {
        src: '/images/logo.png',
        sizes: 'any',
        type: 'image/png',
      },
    ],
  }
}
