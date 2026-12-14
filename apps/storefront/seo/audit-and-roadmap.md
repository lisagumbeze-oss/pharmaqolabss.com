# Pharmaqo Labs USA (`pharmaqolabss.com`) — SEO + GEO Audit, Roadmap & AI Citation Baseline

**Date:** 2026-12-14  
**Target Domain:** `https://pharmaqolabss.com` (Next.js App Router storefront in `apps/storefront`)  
**Target Markets:** United States (primary domestic fulfillment, USD), Canada, UK, Europe, Worldwide (`en-US`)

---

## 1. Area-by-Area Audit Scorecard

| Area                       | Pre-Audit Score | Post-Implementation Score | Status / Notes                                                                                                                                                                                                                                                                                                                                      |
| -------------------------- | --------------: | ------------------------: | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Crawling & Indexing        |        82 / 100 |                  92 / 100 | Dynamic `sitemap.xml` & `robots.txt` allowing search + AI retrieval bots (`OAI-SearchBot`, `ChatGPT-User`, `PerplexityBot`, `Claude-SearchBot`, `Applebot`, `Googlebot`, `Bingbot`). Fixed `/admin` disallow rule and deduplicated product `generateStaticParams()`.                                                                                |
| Technical & Rendering      |        76 / 100 |                  82 / 100 | Next.js SSR/SSG across `/shop`, `/category/*`, `/product/*`, `/blog/*`, `/wholesale`, `/about`, `/lab-test`, `/shipping`. Flagged `'use client'` pages (`/`, `/batch-results`, `/calculators`, `/faq`, `/contact`) and `images.unoptimized: true` for follow-up.                                                                                    |
| Security & Mobile          |        85 / 100 |                  94 / 100 | Added `Strict-Transport-Security` (HSTS) header alongside `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, and `Permissions-Policy`. Mobile bottom nav and 44px+ tap targets in place.                                                                                                                                               |
| Structured Data (JSON-LD)  |        72 / 100 |                  93 / 100 | Connected `@id` graph (`Organization`, `WebSite`, `WebPage`, `BlogPosting`, `CollectionPage`, `BreadcrumbList`, `FAQPage`, `Product`). Fixed relative product/collection image URLs, updated `MerchantReturnPolicy` to include `US`/`CA`, added `OfferShippingDetails`, and wired working `WebSite.potentialAction` (`SearchAction` -> `/shop?q=`). |
| On-Page & Metadata         |        82 / 100 |                  91 / 100 | Shared `buildPageMetadata` helper with self-referencing canonicals, OG/Twitter 1200x630 tags, and `noIndex` on `/cart`, `/checkout`, `/admin`, `/styleguide`. Tightened oversized `PRODUCT_SEO_OVERRIDES` titles to fit ~50–60 chars and removed hardcoded stale product count (`96` -> dynamic `101`) on `/wholesale`.                             |
| Content & E-E-A-T          |        80 / 100 |                  83 / 100 | Strong `QuickAnswer`, `QuestionBlock`, `FaqSection`, `InternalLinkHub`, `/lab-test`, `/batch-results`, `/about`, `/shipping`, `/privacy`, `/terms`. Needs real individual author bios/credentials, real customer reviews (do not fabricate), and `301` cleanup of legacy `-uk` blog slugs.                                                          |
| GEO (AI Search Visibility) |        80 / 100 |                  88 / 100 | Answer-first `QuickAnswer` blocks, structured comparison/spec tables, `/llms.txt`, AI search referral tracking (`detectAiReferrer` in `analytics.ts`), and GA4 + Search Console/Bing verification env hooks. Needs real `sameAs` social URLs and live IndexNow / third-party corroboration.                                                         |

---

## 2. Prioritized Findings & Implementation Status

### Critical

1. **Product JSON-LD `applicableCountry`, shipping details, and relative image URLs (`apps/storefront/src/app/product/[handle]/page.tsx`) — FIXED**
   - `hasMerchantReturnPolicy.applicableCountry` previously listed `['GB', 'EU']` on a US storefront (`pharmaqolabss.com`), lacked `returnMethod`/`returnFees`, omitted `OfferShippingDetails`, and emitted relative `/images/...` paths in `Product.image`.
   - Fixed with `buildAbsoluteUrl()`, `['US', 'CA', 'GB', 'EU']`, `ReturnByMail` / `FreeReturn`, and USPS Priority Tracked `OfferShippingDetails` (`$15.00 USD`, 0–1 handling, 2–4 transit days).
2. **Duplicate `generateStaticParams()` entries (`apps/storefront/src/app/product/[handle]/page.tsx`) — FIXED**
   - `product.handle` and `product.id` are identical (`p.slug`), causing 2x duplicate static param entries. Deduplicated with a `Set`.
3. **Client-only `'use client'` page files (`src/app/page.tsx`, `faq/page.tsx`, `batch-results/page.tsx`, `calculators/page.tsx`, `contact/page.tsx`) — DEFERRED / REPORT**
   - Note: Next.js App Router pre-renders the initial HTML shell of `'use client'` routes during SSR/SSG, so static copy is still delivered in HTML, **except** `src/app/page.tsx` lacks a server-side `metadata` export (it inherits root layout defaults) and cannot pass server-fetched dynamic state directly. Converting `page.tsx` and `faq/page.tsx` to Server Components wrapping interactive client islands is recommended in Week 1–2 (excluded from automated edits today due to active in-progress homepage edits).

### High

4. **Working `SearchAction` & `/shop?q=` query support (`apps/storefront/src/lib/seo.ts`, `apps/storefront/src/components/shop-catalog-client.tsx`) — FIXED**
   - Added `WebSite.potentialAction` (`SearchAction`) pointing to `https://pharmaqolabss.com/shop?q={search_term_string}` and hydrated `ShopCatalogClient` search input from `?q=` on mount.
5. **Absolute URLs in `CollectionPage` `ItemList` & tightened `<title>` overrides (`apps/storefront/src/lib/seo.ts`) — FIXED**
   - Wrapped `item.image` in `buildAbsoluteUrl()` and shortened 9 `PRODUCT_SEO_OVERRIDES` titles that exceeded 60 chars when combined with ` | Pharmaqo`.
6. **`robots.ts` `/admin` disallow + `Applebot` allow (`apps/storefront/src/app/robots.ts`) — FIXED**
   - Changed `/admin/` to `/admin` so `/admin` itself is covered, and added `Applebot` to search/retrieval bots.
7. **Security HSTS header & domain remotePattern (`apps/storefront/next.config.ts`) — FIXED**
   - Added `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` and replaced `*.pharmaqo.co.uk` in `images.remotePatterns` with `pharmaqolabss.com` and `*.pharmaqolabss.com`.
8. **Unoptimized images (`images.unoptimized: true` in `next.config.ts`) — OWNER CONFIRMATION REQUIRED**
   - Disabling Next.js image optimization serves full-size `.jpg`/`.png` assets without automatic AVIF/WebP negotiation or responsive `srcset` resizing, hurting LCP on mobile. Confirm hosting supports `/_next/image` (Vercel/Node server) before enabling optimization.

### Medium

9. **Wholesale metadata hardcoded stale count & duplicated tags (`apps/storefront/src/app/wholesale/page.tsx`) — FIXED**
   - Switched to shared `buildPageMetadata()` with dynamic `${products.length}` (`101 products`).
10. **GA4 & Search Console / Bing verification hooks (`apps/storefront/src/app/layout.tsx`, `apps/storefront/.env.example`) — FIXED**
    - Added optional `NEXT_PUBLIC_GA_MEASUREMENT_ID`, `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION`, and `NEXT_PUBLIC_BING_SITE_VERIFICATION` support so existing `trackAiReferralIfPresent()` and `trackWholesaleEvent()` fire into GA4 once env vars are populated.
11. **Legacy `-uk` slugs in published blog posts (`apps/storefront/content/blog/`) — REQUIRES OWNER CONFIRMATION FOR 301 REDIRECTS**
    - Two live blog posts currently use UK-era slugs (`how-to-verify-pharmaqo-batch-reports-authenticity-in-the-uk` and `pharmaqo-uk-catalog-specs-lab-verification-bulk-pricing`) even though their titles/content target USA. **Do not rename slugs without adding permanent `301` redirects in `next.config.ts`**, updating `_manifest.json`, and resubmitting `sitemap.xml`.
12. **Missing `Organization.sameAs` & real `author` Person entities (`apps/storefront/src/lib/seo.ts`, `content/blog/`) — OWNER INPUT REQUIRED**
    - `brand.config.ts` has `@pharmaqo` handles, not verified full URLs, and blog posts attribute `Organization` (`Pharmaqo Editorial Team`). Supply real social/directory URLs and real named author/reviewer profiles if available.

---

## 3. Owner Action List (Cannot Be Done in Code)

1. **Set production environment variables** in hosting:
   - `NEXT_PUBLIC_SITE_URL=https://pharmaqolabss.com`
   - `NEXT_PUBLIC_GA_MEASUREMENT_ID=G-XXXXXXXXXX`
   - `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION=<token>`
   - `NEXT_PUBLIC_BING_SITE_VERIFICATION=<token>`
2. **Verify & submit `https://pharmaqolabss.com/sitemap.xml`** in **Google Search Console** and **Bing Webmaster Tools** (Bing feeds Microsoft Copilot citations).
3. **Confirm AI training-bot policy:** Currently `robots.ts` allows all bots by default while explicitly listing search retrieval bots. Decide whether to disallow training-only bots (`GPTBot`, `ClaudeBot`, `Google-Extended`, `CCBot`, `Applebot-Extended`).
4. **Confirm Image Optimization (`images.unoptimized`):** Verify whether your deployment environment supports Next.js Image Optimization (`/ _next/image`); if hosted on Node/Vercel, switching `unoptimized: false` will improve LCP and PageSpeed scores.
5. **Confirm 301 Redirect Plan for Legacy Blog Slugs:** Approve renaming the two `-uk` blog slugs to `-usa` with permanent `301` redirects in `next.config.ts`.
6. **Supply real `sameAs` social/profile URLs** (Instagram, X/Twitter, YouTube, LinkedIn, Trustpilot/directory profiles) and any verified batch lab PDFs/certificates to expand `Organization.sameAs` and `/lab-test`.
7. **GA4 Custom Channel Group:** In GA4 Admin, create a Channel Group or Exploration matching referral domains `chatgpt.com`, `perplexity.ai`, `gemini.google.com`, `copilot.microsoft.com`, `claude.ai`, and track the `ai_search_referral` event already emitted by `src/lib/analytics.ts`.

---

## 4. 30 / 60 / 90-Day SEO + GEO Roadmap

| Window                                          | Owner           | Priorities & Tasks                                                                                                                                                                                                                                                                                                                         | Target KPIs                                                                                                                                                                                         |
| ----------------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Days 1–30** (Foundation & Indexing)           | Dev + Owner     | Deploy updated schema/headers; configure GA4 + GSC + Bing Webmaster Tools; submit `sitemap.xml`; run baseline Lighthouse (mobile/desktop) & Rich Results validation; decide on `images.unoptimized: false` and `-uk` -> `-usa` 301 redirects; convert `app/page.tsx` and `faq/page.tsx` to Server Components with dedicated metadata.      | 100% valid `Product` / `Organization` / `FAQPage` schema; 0 crawl/indexing errors in GSC; mobile LCP ≤ 2.5s, CLS ≤ 0.1.                                                                             |
| **Days 31–60** (Content & Authority)            | Content + Owner | Publish 6–8 US-focused topic cluster guides from `seo/topic-queue.json` (batch verification, PHARMAGRADE stack breakdowns, shipping & payment walkthroughs, compound spec comparisons); add real author/reviewer bios; launch IndexNow ping script on blog/catalog updates; run second monthly AI Citation Baseline test.                  | Top-20 rankings on priority `PRODUCT_SEO_OVERRIDES` terms; +25% non-branded organic impressions; clean US-centric URLs.                                                                             |
| **Days 61–90** (GEO Corroboration & Conversion) | Owner + Dev     | Build genuine third-party brand mentions (reputable fitness/supplement directories, verified customer review collection widget feeding real `aggregateRating` schema only once genuine reviews exist); refresh top landing pages with updated batch dates and lab certificates; run Q1 technical re-audit & monthly AI citation benchmark. | Tracked AI referral sessions (`ai_search_referral`), growing brand mention & link-citation rate across ChatGPT/Perplexity/Google AI Overviews, bulk-tier conversion rate lift (`bulk_add_to_cart`). |

---

## 5. AI Citation Baseline Protocol (25 Test Prompts)

Run these 25 prompts monthly across **Google AI Overviews / AI Mode**, **ChatGPT Search**, **Perplexity**, **Gemini**, **Claude**, and **Microsoft Copilot**. Record: **Mentioned (Y/N)**, **Cited w/ Link (Y/N)**, **Facts Accurate (Y/N)**, **Competitors Cited**, and **Source URLs Cited**.

|   # | Category               | Prompt                                                                         | Mentioned | Cited Link | Accurate | Notes / Competitors |
| --: | ---------------------- | ------------------------------------------------------------------------------ | --------: | ---------: | -------: | ------------------- |
|   1 | Brand / Nav            | What is pharmaqolabss.com and is it an official Pharmaqo Labs USA storefront?  |           |            |          |                     |
|   2 | Brand / Verification   | How do I verify a Pharmaqo Labs batch code in the USA?                         |           |            |          |                     |
|   3 | Brand / Lab Testing    | Does Pharmaqo Labs publish ISO/IEC 17025 lab test reports?                     |           |            |          |                     |
|   4 | Brand / Reviews        | Is Pharmaqo Labs legit and how can I check product authenticity?               |           |            |          |                     |
|   5 | Wholesale              | Where can I buy Pharmaqo Labs products in bulk or wholesale in the USA?        |           |            |          |                     |
|   6 | Wholesale              | What are Pharmaqo Labs USA wholesale quantity discount tiers?                  |           |            |          |                     |
|   7 | Shipping               | How fast is Pharmaqo Labs USA shipping and which carriers are used?            |           |            |          |                     |
|   8 | Shipping               | Does Pharmaqo Labs USA ship to Canada, UK, and Europe?                         |           |            |          |                     |
|   9 | Payments               | What payment methods does pharmaqolabss.com accept?                            |           |            |          |                     |
|  10 | Payments               | Does Pharmaqo Labs USA offer a crypto payment discount?                        |           |            |          |                     |
|  11 | Returns                | What is Pharmaqo Labs USA's return and refund policy?                          |           |            |          |                     |
|  12 | Product (Oral)         | Pharmaqo Labs Anavar 10mg vs 50mg specs and batch verification                 |           |            |          |                     |
|  13 | Product (Oral)         | Where to buy lab-tested Pharmaqo Labs Clenbuterol 40mcg (Clenbolic) in the USA |           |            |          |                     |
|  14 | Product (Oral)         | Pharmaqo Labs Proviron 25mg 50 tablets specs and pricing                       |           |            |          |                     |
|  15 | Product (Oral)         | Pharmaqo Labs Halotestin 10mg 60 tablets price in USD                          |           |            |          |                     |
|  16 | Product (PCT)          | Pharmaqo Labs Clomid 50mg vs Tamoxifen Nolvadex 20mg for PCT                   |           |            |          |                     |
|  17 | Product (PCT)          | Pharmaqo Labs HCG 5000iu USA availability and batch testing                    |           |            |          |                     |
|  18 | Product (Injectable)   | Pharmaqo Labs Testosterone E 300mg/ml vs Testosterone C 200mg/ml ampoules      |           |            |          |                     |
|  19 | Product (Injectable)   | Pharmaqo Labs Tri-Ester Test 400mg/ml USA pricing and specs                    |           |            |          |                     |
|  20 | Product (Injectable)   | Pharmaqo Labs Primobolan Depot 100mg/ml batch verification and shipping        |           |            |          |                     |
|  21 | Product (Injectable)   | Pharmaqo Labs Sustanon 250 USA lab test results and bulk pricing               |           |            |          |                     |
|  22 | Product (Injectable)   | Pharmaqo Labs Winstrol 100mg/ml injectable USD price and availability          |           |            |          |                     |
|  23 | Product (Peptide/SARM) | Pharmaqo Labs MT-2 Melanotan 2 10mg USA & worldwide shipping                   |           |            |          |                     |
|  24 | Product (SARM)         | Pharmaqo Labs YK-11 5mg SARMs capsules lab verification                        |           |            |          |                     |
|  25 | Collection             | What is included in Pharmaqo PHARMAGRADE cycle stacks?                         |           |            |          |                     |
