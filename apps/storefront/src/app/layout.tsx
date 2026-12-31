import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { Inter, Barlow_Condensed } from 'next/font/google'
import Script from 'next/script'
import { brand } from '@/lib/brand'
import { buildOrganizationAndWebsiteGraph } from '@/lib/seo'
import Header from '@/components/header'
import Footer from '@/components/footer'
import MobileBottomNav from '@/components/mobile-bottom-nav'
import ContactIconSprite from '@/components/contact-icon-sprite'
import FloatingContactDock from '@/components/floating-contact-dock'
import ScrollToTopOnLoad from '@/components/scroll-to-top'
import MotionProvider from '@/components/motion-provider'
import SocialProofToast from '@/components/social-proof-toast'
import { CartProvider } from '@/context/cart-context'
import CartDrawerShell from '@/components/cart-drawer-shell'
import JsonLd from '@/components/json-ld'
import './globals.css'

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-inter',
})

const barlowCondensed = Barlow_Condensed({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  display: 'swap',
  variable: '--font-barlow-condensed',
})

const DEFAULT_TITLE = 'Pharmaqo Labs USA — Official Storefront, Lab Tests & Bulk'
const DEFAULT_DESCRIPTION =
  'Official Pharmaqo Labs USA storefront: browse 101 lab-tested formulations with public batch verification, 10–30% wholesale tier discounts, and tracked USA & worldwide delivery.'

const googleVerification = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION?.trim()
const bingVerification = process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION?.trim()
const gaMeasurementId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim()

export const metadata: Metadata = {
  title: {
    default: DEFAULT_TITLE,
    template: `%s | ${brand.name}`,
  },
  description: DEFAULT_DESCRIPTION,
  metadataBase: new URL(brand.url),
  alternates: {
    canonical: '/',
  },
  ...(googleVerification || bingVerification
    ? {
        verification: {
          ...(googleVerification ? { google: googleVerification } : {}),
          ...(bingVerification ? { other: { 'msvalidate.01': bingVerification } } : {}),
        },
      }
    : {}),
  openGraph: {
    type: 'website',
    locale: brand.locale,
    siteName: brand.name,
    url: brand.url,
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    images: [
      {
        url: '/og-image.png',
        width: 1200,
        height: 630,
        alt: `${brand.name} Labs USA — ${brand.tagline}`,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    images: ['/og-image.png'],
  },
}

const siteGraph = buildOrganizationAndWebsiteGraph()

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-US" className={`${inter.variable} ${barlowCondensed.variable}`}>
      <body className="flex min-h-screen flex-col bg-paper text-ink selection:bg-accent selection:text-white">
        <Script id="js-progressive-motion" strategy="beforeInteractive">
          {`document.documentElement.classList.add('js');`}
        </Script>
        <MotionProvider />
        <JsonLd data={siteGraph} />
        <ContactIconSprite />
        <div id="page-top" tabIndex={-1} className="sr-only outline-none">
          Top of page
        </div>
        <div
          id="dock-scroll-sentinel"
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 h-[300px] w-px"
        />
        <CartProvider>
          <ScrollToTopOnLoad />
          <Header />
          <main className="flex-1 pb-20 md:pb-0">{children}</main>
          <Footer />
          <MobileBottomNav />
          <FloatingContactDock />
          <SocialProofToast />
          <CartDrawerShell />
        </CartProvider>
        {/* Smartsupp Live Chat script */}
        <Script id="smartsupp-live-chat" strategy="afterInteractive">
          {`
            var _smartsupp = _smartsupp || {};
            _smartsupp.key = '0bdb3fb9e0920fff6f5fa54237b5821e00ff112f';
            _smartsupp.orientation = 'right';
            _smartsupp.offsetY = window.innerWidth < 768 ? 78 : 20;
            window.smartsupp||(function(d) {
              var s,c,o=smartsupp=function(){ o._.push(arguments)};o._=[];
              s=d.getElementsByTagName('script')[0];c=d.createElement('script');
              c.type='text/javascript';c.charset='utf-8';c.async=true;
              c.src='https://www.smartsuppchat.com/loader.js?';s.parentNode.insertBefore(c,s);
            })(document);
          `}
        </Script>
        <noscript>
          Powered by{' '}
          <a href="https://www.smartsupp.com" target="_blank" rel="noopener noreferrer">
            Smartsupp
          </a>
        </noscript>
        {gaMeasurementId && (
          <>
            <Script
              src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaMeasurementId)}`}
              strategy="afterInteractive"
            />
            <Script id="ga4-init" strategy="afterInteractive">
              {`
                window.dataLayer = window.dataLayer || [];
                function gtag(){dataLayer.push(arguments);}
                gtag('js', new Date());
                gtag('config', ${JSON.stringify(gaMeasurementId)}, { anonymize_ip: true });
              `}
            </Script>
          </>
        )}
      </body>
    </html>
  )
}
