#!/usr/bin/env node
/* global process, console, fetch, AbortSignal, Buffer */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const REPO_ROOT = path.resolve(ROOT, '..', '..')

const CONFIG_PATH = path.join(ROOT, 'seo', 'blog.config.json')
const KEYWORDS_PATH = path.join(ROOT, 'seo', 'keywords.json')
const FACTS_PATH = path.join(ROOT, 'seo', 'facts.json')
const OUTBOUND_PATH = path.join(ROOT, 'seo', 'outbound-sources.json')
const CATALOG_PATH = path.join(ROOT, 'src', 'lib', 'pharmaqo_catalog.json')
const TOPIC_QUEUE_PATH = path.join(ROOT, 'seo', 'topic-queue.json')
const CALENDAR_JSON_PATH = path.join(ROOT, 'seo', 'content-calendar.json')
const CALENDAR_MD_PATH = path.join(REPO_ROOT, 'CONTENT_CALENDAR.md')
const KEYWORD_LOG_PATH = path.join(ROOT, 'seo', 'keyword-changes.log')
const UNPUBLISH_LOG_PATH = path.join(ROOT, 'seo', 'unpublish.log')
const IMAGE_MANIFEST_PATH = path.join(ROOT, 'seo', 'image-manifest.json')
const BLOG_DIR = path.join(ROOT, 'content', 'blog')
const QUARANTINE_DIR = path.join(ROOT, 'content', 'blog-quarantine')
const BLOG_IMG_DIR = path.join(ROOT, 'public', 'images', 'blog')
const PROMPT_PATH = path.join(ROOT, 'seo', 'prompts', 'blog-writer.md')
const BRAND_STYLE_PATH = path.join(ROOT, 'seo', 'brand-style.md')

const EXCLUDED_PATHS = new Set(['/cart', '/checkout', '/admin', '/styleguide'])

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
}

function readJson(p, fallback = null) {
  if (!fs.existsSync(p)) return fallback
  return JSON.parse(fs.readFileSync(p, 'utf-8'))
}

function writeJson(p, data) {
  ensureDir(path.dirname(p))
  fs.writeFileSync(p, JSON.stringify(data, null, 2) + '\n', 'utf-8')
}

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 72)
}

function stableHash(str) {
  return crypto.createHash('sha256').update(str).digest('hex').slice(0, 16)
}

function countWords(text) {
  return String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length
}

function cleanTitle(raw) {
  return String(raw || '')
    .replace(/\s*[–-]\s*(Pharmaqo\s*Labs?|PharmaQo\s*Labs?|PHARMAQO\s*LABS?)\s*$/i, '')
    .replace(/\s*\|\s*(Pharmaqo\s*Labs?|PharmaQo\s*Labs?)\s*$/i, '')
    .trim()
}

function computePublishSlots(count, startDate = new Date('2026-12-14T09:00:00Z')) {
  // Monday (1), Wednesday (3), Friday (5)
  const targetDays = new Set([1, 3, 5])
  const slots = []
  const cursor = new Date(startDate.getTime())
  while (slots.length < count) {
    if (targetDays.has(cursor.getUTCDay())) {
      const iso = cursor.toISOString().slice(0, 10)
      const weekNum = Math.floor(slots.length / 3) + 1
      slots.push({ date: iso, week: weekNum })
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }
  return slots
}

function getAllPublishedPosts() {
  if (!fs.existsSync(BLOG_DIR)) return []
  return fs
    .readdirSync(BLOG_DIR)
    .filter((f) => f.endsWith('.json') && !f.startsWith('_'))
    .map((f) => readJson(path.join(BLOG_DIR, f)))
    .filter(Boolean)
    .sort((a, b) => (b.datePublished || '').localeCompare(a.datePublished || ''))
}

function syncBlogManifest() {
  ensureDir(BLOG_DIR)
  const posts = getAllPublishedPosts()
  writeJson(path.join(BLOG_DIR, '_manifest.json'), posts)
}

function renderCalendarMarkdown(calendar) {
  const lines = [
    '# Pharmaqo Auto Blog — 12-Week Content Calendar',
    '',
    `- **Updated:** ${calendar.updatedAt}`,
    `- **Cadence:** ${calendar.postsPerWeek} posts/week (${calendar.publishDays.join(', ')} at ${calendar.publishTime} ${calendar.timezone})`,
    `- **Automation Enabled:** \`${calendar.enabled}\` | **Require Approval:** \`${calendar.requireApproval}\``,
    `- **Totals:** ${calendar.summary.total} topics (${calendar.summary.published} published, ${calendar.summary.scheduled} scheduled, ${calendar.summary.quarantined} quarantined)`,
    '',
    '| Week | Publish Date | Status | Type | Primary Keyword | Working Title | Target Page |',
    '|---:|---|---|---|---|---|---|',
  ]
  for (const item of calendar.entries) {
    const urlPart = item.url ? `[${item.workingTitle}](${item.url})` : item.workingTitle
    lines.push(
      `| W${item.week} | ${item.publishAt} | \`${item.status}\` | ${item.contentType} | ${item.keyword} | ${urlPart} | \`${item.targetPage}\` |`,
    )
  }
  lines.push(
    '',
    '## Weekly Promotion Checklist (Per Post)',
    '- Share published guide link on official social/community channels',
    '- Include featured guide in weekly Pharmaqo Training & Nutrition Notes newsletter',
    '- Reference guide in WhatsApp / email support replies where relevant',
    '',
  )
  return lines.join('\n')
}

function syncCalendar(queue, config) {
  const entries = queue.topics.slice(0, 36).map((t, idx) => ({
    week: t.week || Math.floor(idx / 3) + 1,
    publishAt: t.publishAt,
    topicId: t.id,
    keyword: t.keyword,
    contentType: t.contentType,
    workingTitle: t.workingTitle,
    targetPage: t.targetPage,
    status: t.status,
    url: t.url || null,
    wordCount: t.wordCount || null,
    gateResult: t.gateResult || null,
    quarantineReasons: t.quarantineReasons || [],
    promotionChecklist: [
      'Share guide in weekly newsletter',
      'Link from relevant support replies',
      'Verify Search Console indexing',
    ],
  }))

  const summary = {
    total: queue.topics.length,
    published: queue.topics.filter((t) => t.status === 'published').length,
    scheduled: queue.topics.filter((t) => t.status === 'scheduled' || t.status === 'queued').length,
    quarantined: queue.topics.filter((t) => t.status === 'quarantined').length,
    needsRefresh: queue.topics.filter((t) => t.status === 'needs-refresh').length,
  }

  const calendar = {
    updatedAt: new Date().toISOString(),
    enabled: config.enabled,
    requireApproval: config.requireApproval,
    postsPerWeek: config.postsPerWeek,
    publishDays: config.publishDays,
    publishTime: config.publishTime,
    timezone: config.timezone,
    summary,
    entries,
  }

  writeJson(CALENDAR_JSON_PATH, calendar)
  fs.writeFileSync(CALENDAR_MD_PATH, renderCalendarMarkdown(calendar), 'utf-8')
  return calendar
}

// ── PHASE 2: PLANNER ───────────────────────────────────────────────────────
function runPlan() {
  const config = readJson(CONFIG_PATH)
  const keywordsRaw = fs.readFileSync(KEYWORDS_PATH, 'utf-8')
  const keywordsData = JSON.parse(keywordsRaw)
  const keywordsHash = stableHash(keywordsRaw)

  const existingQueue = readJson(TOPIC_QUEUE_PATH, {
    version: 1,
    mode: keywordsData.mode || 'provided',
    keywordsHash: '',
    updatedAt: '',
    topics: [],
    archivedTopics: [],
  })

  const existingById = new Map((existingQueue.topics || []).map((t) => [t.id, t]))
  const currentKeywordsSet = new Set(keywordsData.keywords.map((k) => k.keyword.toLowerCase()))

  // Build 3 distinct angles per keyword (commercial, informational, guide) until we have >= 36 topics
  const sortedKeywords = [...keywordsData.keywords]
    .filter((k) => k.target && !EXCLUDED_PATHS.has(k.target))
    .sort((a, b) => (a.priority || 9) - (b.priority || 9))

  const hasUsa = (kw) => /\busa\b/i.test(String(kw || ''))
  const isQuestionKw = (kw) => /^is\s+/i.test(String(kw || '').trim())
  const isReviewKw = (kw) => /\breview$/i.test(String(kw || '').trim())
  const formatTitleSubject = (kw) =>
    String(kw || '')
      .replace(/^(buy|order)\s+/i, '')
      .trim()

  const angleBlueprints = [
    {
      slotType: 'commercial',
      contentType: 'buying-guide',
      makeTitle: (k) => {
        if (isQuestionKw(k.keyword))
          return `${k.keyword.replace(/^is\s+/i, 'Is ')}? USA Lab Reports & Specs`
        if (isReviewKw(k.keyword)) return `${k.keyword}: USA Lab Verification & Bulk Specs`
        return hasUsa(k.keyword)
          ? `${k.keyword}: Catalog Specs, Lab Verification & Bulk Pricing`
          : `${k.keyword}: USA Catalog Specs, Lab Verification & Bulk Pricing`
      },
      makeAngle: (k) =>
        `Verified USA catalog specifications, automatic 5–15% bulk tier discounts, and tracked shipping details for ${k.keyword}.`,
    },
    {
      slotType: 'informational',
      contentType: 'how-to-verify',
      makeTitle: (k) => {
        if (isQuestionKw(k.keyword)) {
          return `${k.keyword.replace(/^is\s+/i, 'Is ')}? How to Verify Batch Reports`
        }
        if (isReviewKw(k.keyword)) return `${k.keyword}: How to Verify USA Batch Reports`
        const subject = formatTitleSubject(k.keyword)
        return hasUsa(subject)
          ? `How to Verify ${subject} Batch Reports & Authenticity`
          : `How to Verify ${subject} Batch Reports & Authenticity in the USA`
      },
      makeAngle: (k) =>
        `Step-by-step guide to checking ISO/IEC 17025 lab certificates, tub batch codes, and packaging transparency for ${k.keyword}.`,
    },
    {
      slotType: 'guide',
      contentType: 'comparison-faq',
      makeTitle: (k) => {
        if (isQuestionKw(k.keyword))
          return `${k.keyword.replace(/^is\s+/i, 'Is ')}? USA Pricing, Shipping & FAQ`
        if (isReviewKw(k.keyword)) return `${k.keyword}: USA Retail, Bulk Pricing & FAQ`
        return hasUsa(k.keyword)
          ? `${k.keyword} Guide: Retail vs Bulk Pricing, Shipping & FAQ`
          : `${k.keyword} USA Guide: Retail vs Bulk Pricing, Shipping & FAQ`
      },
      makeAngle: (k) =>
        `Structured comparison of single-unit vs 10+/50+/100+ bulk tiers, USA & worldwide courier options, and payment methods for ${k.keyword}.`,
    },
  ]

  const candidatesByBucket = { commercial: [], informational: [], guide: [] }

  for (const kw of sortedKeywords) {
    for (const bp of angleBlueprints) {
      const id = `topic_${slugify(kw.keyword)}_${bp.slotType}`
      const existing = existingById.get(id)
      if (existing) {
        if (existing.status !== 'published') {
          existing.workingTitle = bp.makeTitle(kw)
          existing.angle = bp.makeAngle(kw)
        }
        candidatesByBucket[bp.slotType].push(existing)
      } else {
        candidatesByBucket[bp.slotType].push({
          id,
          keyword: kw.keyword,
          secondaryKeywords: (kw.variants || []).slice(0, 3),
          intent: kw.intent || bp.slotType,
          slotType: bp.slotType,
          contentType: bp.contentType,
          workingTitle: bp.makeTitle(kw),
          angle: bp.makeAngle(kw),
          questionsToAnswer: [
            `What should USA buyers verify before ordering ${kw.keyword}?`,
            `How do automatic 5% to 15% bulk discounts apply to ${kw.keyword}?`,
            `What are the USA, UK, EU, and worldwide shipping options for ${kw.keyword}?`,
          ],
          targetPage: kw.target,
          priority: kw.priority || 3,
          status: 'scheduled',
          publishAt: null,
          week: null,
          url: null,
        })
      }
    }
  }

  // Interleave into weekly 3-post mix: 1 commercial, 1 informational, 1 guide
  const ordered = []
  const maxLen = Math.max(
    candidatesByBucket.commercial.length,
    candidatesByBucket.informational.length,
    candidatesByBucket.guide.length,
  )
  for (let i = 0; i < maxLen && ordered.length < 48; i++) {
    for (const bucket of ['commercial', 'informational', 'guide']) {
      if (candidatesByBucket[bucket][i]) {
        ordered.push(candidatesByBucket[bucket][i])
      }
    }
  }

  // Archive unpublished topics whose keyword was removed from keywords.json
  const archived = [...(existingQueue.archivedTopics || [])]
  for (const old of existingQueue.topics || []) {
    if (!currentKeywordsSet.has(old.keyword.toLowerCase()) && old.status !== 'published') {
      if (!archived.some((a) => a.id === old.id)) {
        archived.push({ ...old, archivedAt: new Date().toISOString() })
      }
    }
  }

  // Assign Mon/Wed/Fri schedule slots starting 2026-12-14 for unpublished topics only
  const unpublished = ordered.filter((t) => t.status !== 'published')
  const slots = computePublishSlots(unpublished.length, new Date('2026-12-14T09:00:00Z'))
  let slotCursor = 0
  ordered.forEach((topic) => {
    if (topic.status === 'published') {
      if (!topic.publishAt) {
        topic.publishAt = (topic.publishedAt || new Date().toISOString()).slice(0, 10)
      }
      if (topic.publishedAt) {
        const ageMonths =
          (Date.now() - new Date(topic.publishedAt).getTime()) / (1000 * 60 * 60 * 24 * 30)
        if (ageMonths >= (config.refreshAfterMonths || 9)) {
          topic.status = 'needs-refresh'
        }
      }
      return
    }
    topic.publishAt = slots[slotCursor].date
    topic.week = slots[slotCursor].week
    slotCursor += 1
  })

  if (existingQueue.keywordsHash !== keywordsHash) {
    const logLine = `[${new Date().toISOString()}] keywords.json changed (${existingQueue.keywordsHash || 'init'} -> ${keywordsHash}): ${ordered.length} active topics, ${archived.length} archived.\n`
    fs.appendFileSync(KEYWORD_LOG_PATH, logLine, 'utf-8')
  }

  const nextQueue = {
    version: 1,
    mode: keywordsData.mode || 'provided',
    keywordsHash,
    updatedAt: new Date().toISOString(),
    topics: ordered,
    archivedTopics: archived,
  }

  writeJson(TOPIC_QUEUE_PATH, nextQueue)
  const calendar = syncCalendar(nextQueue, config)
  syncBlogManifest()
  console.log(
    `[blog:plan] Planned ${ordered.length} topics (${calendar.entries.length} in 12-week calendar, hash=${keywordsHash}).`,
  )
}

// ── PHASE 4: IMAGE PIPELINE (AI + BRANDED SVG / CATALOG FALLBACK) ──────────
function escapeXmlAttr(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function generateFallbackSvg(title, subtitle, accentHex = '#5D0261', width = 1200, height = 630) {
  // Clean architectural graphic with zero embedded body text issues
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXmlAttr(title)}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0E1116"/>
      <stop offset="60%" stop-color="#1A2029"/>
      <stop offset="100%" stop-color="${accentHex}"/>
    </linearGradient>
    <radialGradient id="glow" cx="78%" cy="32%" r="48%">
      <stop offset="0%" stop-color="#D98CE6" stop-opacity="0.35"/>
      <stop offset="100%" stop-color="#0E1116" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#bg)"/>
  <rect width="${width}" height="${height}" fill="url(#glow)"/>
  <g stroke="#FFFFFF" stroke-opacity="0.08" stroke-width="1">
    <line x1="0" y1="158" x2="${width}" y2="158"/>
    <line x1="0" y1="315" x2="${width}" y2="315"/>
    <line x1="0" y1="472" x2="${width}" y2="472"/>
    <line x1="300" y1="0" x2="300" y2="${height}"/>
    <line x1="600" y1="0" x2="600" y2="${height}"/>
    <line x1="900" y1="0" x2="900" y2="${height}"/>
  </g>
  <circle cx="940" cy="315" r="170" fill="none" stroke="#19C3A6" stroke-opacity="0.45" stroke-width="2"/>
  <circle cx="940" cy="315" r="118" fill="none" stroke="#D98CE6" stroke-opacity="0.55" stroke-width="2"/>
  <rect x="72" y="72" width="120" height="6" rx="3" fill="#19C3A6"/>
  <rect x="72" y="${height - 86}" width="240" height="4" rx="2" fill="#D98CE6" fill-opacity="0.7"/>
</svg>`
}

async function generateOpenAiImage(prompt, destPath, model) {
  const apiKey = (process.env.BLOG_IMAGE_API_KEY || '').trim()
  if (!apiKey) return null
  const baseUrl = (process.env.BLOG_IMAGE_BASE_URL || 'https://api.openai.com/v1').replace(
    /\/+$/,
    '',
  )
  const res = await fetch(`${baseUrl}/images/generations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    signal: AbortSignal.timeout(45000),
    body: JSON.stringify({
      model: model || 'gpt-image-1',
      prompt,
      size: '1536x1024',
      n: 1,
    }),
  })
  if (!res.ok) {
    throw new Error(`Image API HTTP ${res.status}: ${await res.text().catch(() => '')}`)
  }
  const data = await res.json()
  const item = data?.data?.[0]
  if (item?.b64_json) {
    fs.writeFileSync(destPath, Buffer.from(item.b64_json, 'base64'))
    return destPath
  }
  if (item?.url) {
    const imgRes = await fetch(item.url, { signal: AbortSignal.timeout(30000) })
    if (!imgRes.ok) throw new Error(`Image download HTTP ${imgRes.status}`)
    const buf = Buffer.from(await imgRes.arrayBuffer())
    fs.writeFileSync(destPath, buf)
    return destPath
  }
  throw new Error('Image API returned neither b64_json nor url')
}

async function resolvePostImages(slug, topic, catalogProduct, dryRun, config = {}) {
  ensureDir(BLOG_IMG_DIR)
  const useAiImage = Boolean((process.env.BLOG_IMAGE_API_KEY || '').trim()) && !dryRun
  const featuredExt = useAiImage ? 'png' : 'svg'
  let featuredRel = `/images/blog/${slug}-featured.${featuredExt}`
  let inPostRel = catalogProduct?.thumbnail || `/images/blog/${slug}-guide.svg`

  const featuredAlt = `Editorial laboratory visual for ${topic.workingTitle}`
  const inPostAlt = catalogProduct
    ? `${cleanTitle(catalogProduct.title)} product packaging from the Pharmaqo Labs USA catalog`
    : `Analytical quality verification diagram for ${topic.keyword}`

  let aiUsed = false
  let imagePromptUsed = null
  const imageModel = process.env.BLOG_IMAGE_MODEL || config.imageModel || 'gpt-image-1'

  if (!dryRun) {
    const styleGuide = fs.existsSync(BRAND_STYLE_PATH)
      ? fs.readFileSync(BRAND_STYLE_PATH, 'utf-8').slice(0, 700)
      : 'Dark architectural #0E1116 charcoal and #5D0261 violet laboratory aesthetic.'
    imagePromptUsed = `Editorial studio photography for "${topic.workingTitle}". Clean analytical chemistry laboratory glass and minimal architectural surfaces in deep charcoal #0E1116, warm paper #F6F5F1, and subtle violet #5D0261 lighting. Strict rules: no people, no faces, no text, no letters, no logos, no syringes. Style reference: ${styleGuide}`

    if (useAiImage) {
      for (let attempt = 1; attempt <= 2; attempt += 1) {
        try {
          await generateOpenAiImage(
            imagePromptUsed,
            path.join(BLOG_IMG_DIR, `${slug}-featured.png`),
            imageModel,
          )
          aiUsed = true
          break
        } catch (err) {
          console.warn(`[blog:image] Attempt ${attempt} failed for ${slug}: ${err.message}`)
        }
      }
    }

    if (!aiUsed) {
      featuredRel = `/images/blog/${slug}-featured.svg`
      fs.writeFileSync(
        path.join(BLOG_IMG_DIR, `${slug}-featured.svg`),
        generateFallbackSvg(topic.workingTitle, topic.keyword, '#5D0261', 1200, 630),
        'utf-8',
      )
    }

    if (!catalogProduct?.thumbnail) {
      inPostRel = `/images/blog/${slug}-guide.svg`
      fs.writeFileSync(
        path.join(BLOG_IMG_DIR, `${slug}-guide.svg`),
        generateFallbackSvg(topic.keyword, 'Lab QA', '#0B6B5B', 960, 540),
        'utf-8',
      )
    }

    const manifest = readJson(IMAGE_MANIFEST_PATH, { updatedAt: '', images: [] })
    manifest.updatedAt = new Date().toISOString()
    manifest.images = manifest.images.filter((i) => i.slug !== slug)
    manifest.images.push({
      slug,
      src: featuredRel,
      width: 1200,
      height: 630,
      alt: featuredAlt,
      generator: aiUsed
        ? `${config.imageProvider || 'openai'}:${imageModel}`
        : 'branded-svg-fallback',
      aiGenerated: aiUsed,
      ...(aiUsed && imagePromptUsed ? { prompt: imagePromptUsed } : {}),
      date: new Date().toISOString().slice(0, 10),
    })
    writeJson(IMAGE_MANIFEST_PATH, manifest)
  }

  return {
    featured: { src: featuredRel, width: 1200, height: 630, alt: featuredAlt },
    inPost: { src: inPostRel, width: 960, height: 540, alt: inPostAlt },
  }
}

// ── PHASE 3: DRAFT GENERATOR (LLM ADAPTER + GROUNDED FALLBACK) ────────────
function buildCategoryAndProductContext(topic, catalog) {
  const matchingProduct = catalog.products.find((p) => `/product/${p.slug}` === topic.targetPage)
  const categorySlug = topic.targetPage.startsWith('/category/')
    ? topic.targetPage.replace('/category/', '')
    : matchingProduct?.category_breadcrumb?.[0]
        ?.toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '') || null

  const categoryProducts = categorySlug
    ? catalog.products
        .filter((p) =>
          p.category_breadcrumb?.some(
            (c) =>
              c
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/(^-|-$)/g, '') === categorySlug,
          ),
        )
        .slice(0, 6)
    : catalog.products.slice(0, 6)

  const siblingsText = categoryProducts
    .filter((p) => !matchingProduct || p.slug !== matchingProduct.slug)
    .slice(0, 4)
    .map((p) => {
      const usd = p.price_usd || p.price_gbp || 4500
      return `${cleanTitle(p.title)} ($${(usd / 100).toFixed(2)})`
    })

  const specsMap = {}
  for (const s of matchingProduct?.specs || []) {
    specsMap[s.key] = String(s.value).replace(/\s+/g, ' ').trim()
  }

  return { matchingProduct, categorySlug, categoryProducts, siblingsText, specsMap }
}

async function generateLlmDraft(
  topic,
  facts,
  keywordsData,
  outboundData,
  catalog,
  images,
  config,
  previousFailures = [],
) {
  const apiKey = (process.env.BLOG_LLM_API_KEY || '').trim()
  if (!apiKey) return null

  const provider = (process.env.BLOG_LLM_PROVIDER || config.llmProvider || 'openai').toLowerCase()
  const model =
    process.env.BLOG_LLM_MODEL ||
    config.llmModel ||
    (provider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini')

  const systemPrompt = fs.existsSync(PROMPT_PATH)
    ? fs.readFileSync(PROMPT_PATH, 'utf-8')
    : 'You are an accurate, factual editorial writer for pharmaqolabss.com.'

  const { matchingProduct, categoryProducts, specsMap } = buildCategoryAndProductContext(
    topic,
    catalog,
  )

  const allowedLinks = keywordsData.keywords
    .filter((k) => k.target && !EXCLUDED_PATHS.has(k.target))
    .slice(0, 12)
    .map((k) => ({
      href: k.target,
      allowedAnchors: [k.keyword, ...(k.variants || [])],
    }))

  const payload = {
    topic,
    wordCountTarget: { min: Math.max(850, config.minWords || 1200), max: config.maxWords || 2000 },
    verifiedFacts: {
      brand: facts.brand,
      shipping: facts.shipping,
      payments: facts.payments,
      returns: facts.returns,
      labTesting: facts.labTesting,
      wholesale: facts.wholesale,
      compliance: facts.compliance,
    },
    matchingProduct: matchingProduct
      ? {
          title: cleanTitle(matchingProduct.title),
          slug: matchingProduct.slug,
          priceUsd: `$${((matchingProduct.price_usd || matchingProduct.price_gbp || 4500) / 100).toFixed(2)}`,
          categories: matchingProduct.category_breadcrumb,
          specs: specsMap,
        }
      : null,
    relatedCatalogItems: categoryProducts.map((p) => ({
      title: cleanTitle(p.title),
      href: `/product/${p.slug}`,
      priceUsd: `$${((p.price_usd || p.price_gbp || 4500) / 100).toFixed(2)}`,
    })),
    allowedInternalLinks: allowedLinks,
    vettedOutboundSources: (outboundData.sources || []).slice(0, 5),
    previousGateFailuresToFix: previousFailures,
  }

  const userPrompt = `Write a unique, factual, SEO & GEO optimized article in JSON format strictly following the system prompt schema.
Requirements:
- Return ONLY valid JSON (no markdown code fences).
- Must include 5 to 7 distinct sections (with non-repetitive, original prose tailored specifically to "${topic.keyword}" and "${topic.contentType}"), total words >= 900.
- Include at least 4 internalLinks using ONLY href + allowedAnchors from allowedInternalLinks (must include "${topic.targetPage}").
- Include 2 to 3 outboundSources copied verbatim from vettedOutboundSources.
- Include 3 to 5 unique FAQs and a 40-60 word quickAnswer.
- claimsToVerify MUST be [].
- Never include raw phone digits (e.g. 912-838-9469).

Context JSON:
${JSON.stringify(payload, null, 2)}`

  let rawText = ''
  if (provider === 'gemini') {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(60000),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature: 0.4,
            responseMimeType: 'application/json',
          },
        }),
      },
    )
    if (!res.ok)
      throw new Error(`Gemini API HTTP ${res.status}: ${await res.text().catch(() => '')}`)
    const data = await res.json()
    rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || ''
  } else {
    const baseUrl = (process.env.BLOG_LLM_BASE_URL || 'https://api.openai.com/v1').replace(
      /\/+$/,
      '',
    )
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: AbortSignal.timeout(60000),
      body: JSON.stringify({
        model,
        temperature: 0.4,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    })
    if (!res.ok) throw new Error(`LLM API HTTP ${res.status}: ${await res.text().catch(() => '')}`)
    const data = await res.json()
    rawText = data?.choices?.[0]?.message?.content || ''
  }

  const parsed = JSON.parse(
    rawText
      .replace(/^```json\s*/i, '')
      .replace(/```$/i, '')
      .trim(),
  )
  const slug = slugify(parsed.slug || topic.workingTitle)
  const sections = Array.isArray(parsed.sections) ? parsed.sections : []
  const faq = Array.isArray(parsed.faq) ? parsed.faq : []
  const quickAnswer = parsed.quickAnswer || {
    question: `What should buyers check about ${topic.keyword}?`,
    answer: '',
  }
  const title = String(parsed.title || topic.workingTitle).slice(0, 75)
  const allText = [
    title,
    quickAnswer.answer || '',
    ...sections.map((s) => [s.heading, s.body, ...(s.bullets || [])].join(' ')),
    ...faq.map((f) => `${f.question} ${f.answer}`),
  ].join(' ')
  const wordCount = countWords(allText)
  const today = new Date().toISOString().slice(0, 10)

  return {
    slug,
    topicId: topic.id,
    title,
    metaDescription: String(parsed.metaDescription || '').slice(0, 165),
    excerpt: String(parsed.excerpt || topic.angle || ''),
    keyword: topic.keyword,
    secondaryKeywords: topic.secondaryKeywords || [],
    intent: topic.intent,
    contentType: topic.contentType,
    targetPage: topic.targetPage,
    category: matchingProduct
      ? matchingProduct.category_breadcrumb?.[0] || 'Guides'
      : 'USA Storefront Guides',
    tags: [topic.keyword, topic.contentType, 'Pharmaqo Labs USA'],
    author: config.author || {
      name: 'Pharmaqo Editorial Team',
      role: 'USA Quality & Formulation Desk',
      bio: 'USA-based catalog, laboratory verification, and fulfillment editorial desk for Pharmaqo Labs USA LLC (Wilmington, DE, USA).',
      url: '/about',
    },
    aiAssistedDisclosure: config.aiAssistedDisclosure !== false,
    datePublished: today,
    dateModified: today,
    wordCount,
    readingTimeMinutes: Math.max(4, Math.round(wordCount / 220)),
    images,
    quickAnswer,
    sections,
    faq,
    internalLinks: Array.isArray(parsed.internalLinks) ? parsed.internalLinks : [],
    outboundSources: Array.isArray(parsed.outboundSources) ? parsed.outboundSources : [],
    reciprocalLinks: [],
    claimsToVerify: Array.isArray(parsed.claimsToVerify) ? parsed.claimsToVerify : [],
  }
}
function buildGroundedDraft(topic, facts, keywordsData, outboundData, catalog, images) {
  const slug = slugify(topic.workingTitle)
  const { matchingProduct, categorySlug, categoryProducts, siblingsText, specsMap } =
    buildCategoryAndProductContext(topic, catalog)
  const productName = matchingProduct ? cleanTitle(matchingProduct.title) : topic.keyword
  const categoryName =
    matchingProduct?.category_breadcrumb?.[0] ||
    catalog.meta?.categories?.find((c) => c.slug === categorySlug)?.name ||
    'USA Storefront Catalog'
  const priceUsdVal = matchingProduct
    ? matchingProduct.price_usd || matchingProduct.price_gbp || 4500
    : 4500
  const unit10Val = Math.round(priceUsdVal * 0.95)
  const unit50Val = Math.round(priceUsdVal * 0.9)
  const unit100Val = Math.round(priceUsdVal * 0.85)
  const priceUsd = matchingProduct ? `$${(priceUsdVal / 100).toFixed(2)}` : '$45.00+'
  const bulk10 = matchingProduct ? `$${(unit10Val / 100).toFixed(2)}` : '5% off'
  const bulk50 = matchingProduct ? `$${(unit50Val / 100).toFixed(2)}` : '10% off'
  const bulk100 = matchingProduct ? `$${(unit100Val / 100).toFixed(2)}` : '15% off'
  const total10 = matchingProduct
    ? `$${((unit10Val * 10) / 100).toFixed(2)}`
    : '5% basket reduction'
  const total50 = matchingProduct
    ? `$${((unit50Val * 50) / 100).toFixed(2)}`
    : '10% basket reduction'
  const total100 = matchingProduct
    ? `$${((unit100Val * 100) / 100).toFixed(2)}`
    : '15% basket reduction'

  const activeCompound = specsMap['Active Ingredient'] || specsMap['Compound'] || categoryName
  const formatType = specsMap['Type'] || specsMap['Form'] || 'Pharmaceutical-grade formulation'
  const halfLife = specsMap['Half-life'] || specsMap['Half-Life'] || null
  const storageSpec = specsMap['Storage'] || 'cool, dry indoor storage away from sunlight'
  const catalogSummaryText = (catalog.meta?.categories || [])
    .slice(0, 6)
    .map((c) => `${c.name} (${c.count} items)`)
    .join(', ')
  const relatedListText =
    siblingsText.length > 0
      ? siblingsText.join(', ')
      : catalog.products
          .slice(0, 4)
          .map(
            (p) =>
              `${cleanTitle(p.title)} ($${((p.price_usd || p.price_gbp || 4500) / 100).toFixed(2)})`,
          )
          .join(', ')

  const primaryTitle =
    topic.workingTitle.length <= 68
      ? topic.workingTitle
      : `${topic.keyword}: USA Verification, Bulk Tiers & Shipping`

  const metaDescription =
    `Factual USA guide to ${topic.keyword} on ${facts.brand.domain}: verified lab testing, ${facts.wholesale.tiers[1].discountPercent}–${facts.wholesale.tiers[3].discountPercent}% bulk discounts, and tracked USA & worldwide delivery.`.slice(
      0,
      158,
    )

  // Pick 6 unique internal links strictly from seo/keywords.json (always including targetPage and /)
  const internalLinks = []
  const seenTargets = new Set()
  const priorityTargets = [
    topic.targetPage,
    '/',
    '/shop',
    '/wholesale',
    '/lab-test',
    '/shipping',
    '/batch-results',
  ]
  for (const t of priorityTargets) {
    if (!t || seenTargets.has(t) || EXCLUDED_PATHS.has(t)) continue
    const kwEntry = keywordsData.keywords.find((k) => k.target === t)
    if (!kwEntry) continue
    seenTargets.add(t)
    internalLinks.push({
      href: t,
      anchor: t === topic.targetPage ? kwEntry.keyword : kwEntry.variants?.[0] || kwEntry.keyword,
    })
  }

  // Pick strictly 3 vetted outbound sources from seo/outbound-sources.json
  const outboundSources = (outboundData.sources || []).slice(0, 3).map((s) => ({
    href: s.url,
    anchor: s.anchors[0],
    domain: s.domain,
  }))

  const quickAnswer = {
    question: `What should USA buyers verify about ${topic.keyword} on ${facts.brand.domain}?`,
    answer: `${facts.brand.domain} (operated by ${facts.brand.legalName} in the USA) supplies lab-tested ${productName} with public third-party ISO/IEC 17025 verification, automatic 5% to 15% bulk discounts from 10 units, and tracked USA USPS Priority ($15.00), UPS/FedEx Express ($35.00), and worldwide delivery. Review specifications and lab reports before ordering.`,
  }

  const specsRows = (matchingProduct?.specs || [])
    .slice(0, 6)
    .map((s) => [s.key, String(s.value).replace(/\s+/g, ' ').trim()])

  let sections = []
  let faq = []

  if (topic.contentType === 'how-to-verify') {
    sections = [
      {
        heading: `Authenticity Checklist for ${productName} in the ${categoryName} Line`,
        body: `Before finalizing an order for ${topic.keyword} (${productName}), smart buyers confirm product identity, third-party analytical screening, and sealed packaging integrity. Within our ${categoryName} catalog (${categoryProducts.length} listed formulations including ${relatedListText}), each SKU lists its exact active specification (${activeCompound}) and format (${formatType})${halfLife ? ` alongside published half-life data (${halfLife})` : ''}. Reviewing these catalog records alongside public Certificates of Analysis prevents guesswork and ensures full clarity prior to checkout.`,
        bullets: [
          `Product classification: ${productName} in ${categoryName} (${formatType}, ${activeCompound}).`,
          `Public certificate scans published openly on /lab-test with zero account gates.`,
          `Interactive 6-character batch code lookup hosted on /batch-results for physical tub verification.`,
        ],
      },
      {
        heading: `Four-Point Inspection Flow for ${topic.keyword} Deliveries`,
        body: `Upon parcel arrival from our Wilmington, Delaware distribution desk, inspect the exterior shipping box, tamper-evident induction foil, and printed alphanumeric batch stamp (such as PQ-2401). Match that code inside the Batch Results portal to confirm compound identity, concentration (${activeCompound}), and expiration alignment before opening any seal.`,
        table: {
          headers: ['Checkpoint', 'Physical / Catalog Target', 'Confirmation Source'],
          rows: [
            ['1. Tamper Foil', 'Unbroken heat-sealed induction liner', 'Physical lid inspection'],
            [
              '2. Batch Stamp',
              '6-character alphanumeric ID next to expiry',
              '/batch-results lookup tool',
            ],
            [
              '3. Analytical PDF',
              'ISO/IEC 17025 contaminant & assay summary',
              '/lab-test public archive',
            ],
            [
              '4. SKU Pricing',
              `${priceUsd} retail | ${bulk10} at 10+ units`,
              `${topic.targetPage}`,
            ],
          ],
        },
      },
      {
        heading: `What ISO/IEC 17025 Analytical Screening Covers`,
        body: `Accredited third-party laboratory testing verifies four distinct safety and quality pillars for ${productName}: chemical purity screening against heavy metals and residual synthesis byproducts, active ingredient potency matching label claims (${activeCompound}), shelf-life stability benchmarks, and microbiological screening. All published test data is provided strictly as reference documentation and never as medical guidance.`,
        bullets: facts.labTesting.protocols,
      },
      {
        heading: `Detecting Grey-Market Discrepancies & Unverified Sellers`,
        body: `Unauthorized third-party marketplaces often omit batch numbers, ship containers lacking induction seals, or quote erratic off-catalog pricing. Authentic ${facts.brand.brandLine} inventory maintains consistent USD rates (${priceUsd} single unit, ${total10} for 10 units, ${total50} for 50 units, and ${total100} for 100 units) and dispatches strictly with tracked USPS Priority ($15.00), UPS/FedEx Express ($35.00), or DHL Express Worldwide documentation. Never open a compromised seal; photograph the parcel and contact ${facts.brand.contact.email}.`,
        bullets: [
          `Unopened containers with intact seals qualify for full 30-day return authorization.`,
          `Live support operates via ${facts.brand.contact.email} and the on-site WhatsApp link.`,
          `Compare related ${categoryName} SKUs (${relatedListText}) directly in our shop.`,
        ],
      },
      {
        heading: `Proper Storage & Order Documentation Best Practices`,
        body: `After confirming your ${productName} batch record, keep containers in ${storageSpec}. Archive your digital PQ-ORD order email showing itemized USD pricing, selected courier, and payment method (Cryptocurrency with 5% off, or Chime, Bank Transfer, Zelle, or Gift Card on orders $100.00+) alongside a clear photo of the batch stamp for seamless future reorders or bulk tier planning.`,
      },
      {
        heading: `Ordering Verified ${topic.keyword} Directly from ${facts.brand.domain}`,
        body: `Sourcing ${productName} directly through ${facts.brand.domain} avoids third-party resellers and connects your order straight to our US inventory and public analytical archive. Single units start at ${priceUsd}, while volume buyers automatically unlock ${bulk10} per unit at 10–49 units (${total10} total), ${bulk50} per unit at 50–99 units (${total50} total), and ${bulk100} per unit at 100+ units (${total100} total). Remember that all specifications are provided for catalog reference only — consult a qualified healthcare professional before starting any regimen and verify applicable age requirements.`,
      },
    ]

    faq = [
      {
        question: `Where is the batch code printed on ${productName}?`,
        answer: `Every authentic container displays a 6-character alphanumeric batch identifier (such as PQ-2401) right beside the expiration date on the outer label. Enter that code on /batch-results to view its record.`,
      },
      {
        question: `Can I inspect ${topic.keyword} analytical reports before buying?`,
        answer: `Yes. Scanned third-party laboratory reports are publicly accessible on /lab-test without creating an account or submitting a trade application.`,
      },
      {
        question: `Which analytical checks are performed under ISO/IEC 17025?`,
        answer: `Testing evaluates chemical purity, active ingredient potency against stated label claims, stability across shelf life, and microbiological safety.`,
      },
      {
        question: `How do I report a damaged seal or mismatched batch identifier?`,
        answer: `Keep the container sealed, take clear photographs, and email ${facts.brand.contact.email} with your order reference. Unopened items qualify for our 30-day return window.`,
      },
    ]
  } else if (topic.contentType === 'comparison-faq') {
    sections = [
      {
        heading: `Retail vs Automatic Bulk Tier Breakdown for ${productName}`,
        body: `Planning unit costs accurately for ${topic.keyword} (${productName}, ${categoryName}) starts with understanding how our real-time volume brackets work. Rather than forcing buyers through manual trade applications, ${facts.brand.domain} applies tiered discounts dynamically in the basket, on product pages, and inside the Bulk Order Builder. A single unit retails at ${priceUsd}, while 10 units drop to ${bulk10} each (${total10} subtotal), 50 units drop to ${bulk50} each (${total50} subtotal), and 100+ units reach ${bulk100} each (${total100} subtotal).`,
        table: {
          headers: [
            'Quantity Tier',
            'Unit Range',
            'Automatic Reduction',
            'Unit Rate (USD)',
            'Example Bracket Total',
          ],
          rows: [
            ['Standard Retail', '1–9 units', '0%', priceUsd, priceUsd],
            ['Bulk Tier 1', '10–49 units', '5% automatic', bulk10, total10],
            ['Bulk Tier 2', '50–99 units', '10% automatic', bulk50, total50],
            ['Bulk Tier 3', '100+ units', '15% automatic', bulk100, total100],
            [
              'Pallet / Trade',
              '500+ units',
              'Custom quote',
              'Via /wholesale',
              'Bespoke allocation',
            ],
          ],
        },
      },
      {
        heading: `Catalog Context: ${categoryName} & Related Formulations`,
        body: `Within the broader ${facts.brand.brandLine} catalog of 101 stocked SKUs across 11 categories (${catalogSummaryText}), ${productName} stands out in the ${categoryName} range as a ${formatType} featuring ${activeCompound}${halfLife ? ` (listed half-life: ${halfLife})` : ''}. Buyers building multi-SKU baskets frequently compare ${productName} alongside complementary catalog items such as ${relatedListText}, all of which share the same automatic 5% to 15% quantity thresholds and public batch verification standards.`,
        table: {
          headers: ['Specification Key', 'Verified Catalog Value'],
          rows:
            specsRows.length > 0
              ? specsRows
              : [
                  ['Category', categoryName],
                  ['Active Compound', activeCompound],
                  ['Format', formatType],
                  ['Storage', storageSpec],
                ],
        },
      },
      {
        heading: `Stacking Rules: Sale Markdowns vs Cryptocurrency Savings`,
        body: `To keep checkout calculations predictable, automatic bulk brackets do not double-stack onto promotional sale prices; instead, the cart engine automatically chooses whichever single unit price is lowest. However, choosing Cryptocurrency (BTC, USDT, or USDC) at checkout adds an extra 5% reduction across your entire basket subtotal and serves as the sole accepted payment rail for orders under $100.00. Orders totaling $100.00 or more also unlock Chime, Bank Transfer, Zelle, and Gift Card.`,
        bullets: [
          `Lowest-price engine automatically compares sale rates against 5%, 10%, and 15% bulk tiers.`,
          `Extra 5% checkout savings on BTC, USDT, and USDC payments (required under $100.00).`,
          `Chime, Bank Transfer, Zelle, and Gift Card enabled at $100.00+ via our on-site WhatsApp link.`,
        ],
      },
      {
        heading: `Domestic USA, Canada, UK & Worldwide Courier Comparison`,
        body: `Selecting the right shipping speed keeps inventory schedules tight. In-stock orders for ${productName} confirmed prior to ${facts.shipping.cutoffTime} ship the same business day from US inventory. Domestic USA customers choose between economical USPS Priority Mail Tracked ($15.00, 2–4 business days) and rapid UPS / FedEx Express Priority ($35.00, 1–2 business days), while Canadian, UK, European, and global orders dispatch via tracked international couriers or DHL Express.`,
        table: {
          headers: ['Destination', 'Courier Service', 'Transit Window', 'Rate (USD)'],
          rows: facts.shipping.carriers.map((c) => [c.region, c.service, c.deliveryTime, c.cost]),
        },
      },
      {
        heading: `Pre-Checkout Verification & Compliance Checklist`,
        body: `Before submitting your ${topic.keyword} order, double-check four essentials: verify whether adding one or two units unlocks the next 10, 50, or 100-unit discount tier; inspect relevant analytical certificates on /lab-test; confirm your shipping zone and courier rate; and note that all catalog details are provided purely for informational reference rather than medical guidance. Always consult a qualified healthcare professional and respect 18+ / 21+ age requirements.`,
      },
      {
        heading: `Returns, Invoice Support & USA Desk Turnaround`,
        body: `Every order is billed transparently in USD ($) with a downloadable confirmation summary. Unopened containers retaining intact induction seals are eligible for ${facts.returns.window} returns upon authorization through ${facts.brand.contact.email}. For 500+ unit wholesale pro-forma invoices or batch questions, contact ${facts.brand.contact.email} or click our on-site WhatsApp button — our USA team answers within 24 business hours.`,
      },
    ]

    faq = [
      {
        question: `Is a trade login needed to access bulk pricing on ${productName}?`,
        answer: `No. Automatic discounts of 5% (10–49 units), 10% (50–99 units), and 15% (100+ units) apply immediately inside the shopping cart and Bulk Order Builder with no approval wait.`,
      },
      {
        question: `Which payment options work for orders under and over $100.00?`,
        answer: `Orders under $100.00 require Cryptocurrency (BTC, USDT, or USDC, which includes 5% off). Orders of $100.00 or more also accept Chime, Bank Transfer, Zelle, and Gift Card.`,
      },
      {
        question: `Which courier delivers ${productName} fastest in the USA and abroad?`,
        answer: `Within the USA, UPS / FedEx Express Priority ($35.00, 1–2 business days before 2 pm EST) is fastest. Internationally, DHL / FedEx Express handles Canada in 2–3 business days ($45.00) and DHL Express Worldwide reaches global destinations in 3–5 business days ($65.00).`,
      },
      {
        question: `Does the 5% crypto checkout discount combine with bulk tier rates?`,
        answer: `Yes. Your basket applies the qualifying 5%–15% bulk tier first, and paying via Cryptocurrency deducts an additional 5% from the subtotal at checkout.`,
      },
    ]
  } else {
    sections = [
      {
        heading: `Catalog Profile: ${productName} (${categoryName})`,
        body: `Buyers evaluating ${topic.keyword} across the United States and international markets need clear specifications, transparent USD pricing, and verifiable batch testing rather than vague marketing claims. Operated by ${facts.brand.legalName} (${facts.brand.location}), ${facts.brand.domain} stocks 101 formulations across 11 categories (${catalogSummaryText}). Inside the ${categoryName} section, ${productName} is listed at ${priceUsd} retail with active specification ${activeCompound} and format ${formatType}${halfLife ? `, plus a listed half-life of ${halfLife}` : ''}.`,
        bullets: [
          `Direct US fulfillment from ${facts.brand.legalName} with support at ${facts.brand.contact.email}.`,
          `Related ${categoryName} options available in-store: ${relatedListText}.`,
          `Public third-party ISO/IEC 17025 lab certificates accessible prior to ordering.`,
        ],
      },
      {
        heading: `Technical Specifications & Reference Data for ${productName}`,
        body: `Reliable sourcing depends on documented product attributes. Our storefront pulls structured technical parameters directly from the catalog database for ${productName}, allowing buyers to compare active compound concentration, delivery format, and storage guidance (${storageSpec}) side by side with sibling ${categoryName} listings. All catalog data on ${facts.brand.domain} is published strictly for informational reference and does not constitute medical advice, diagnosis, or treatment.`,
        table: {
          headers: ['Catalog Field', 'Verified Specification'],
          rows:
            specsRows.length > 0
              ? specsRows
              : [
                  ['Brand Line', facts.brand.brandLine],
                  ['Category', categoryName],
                  ['Active Compound', activeCompound],
                  ['Retail Rate (USD)', priceUsd],
                  ['Bulk 10 / 50 / 100 Unit Rates', `${bulk10} / ${bulk50} / ${bulk100}`],
                  ['Return Policy', `${facts.returns.window} (${facts.returns.condition})`],
                ],
        },
      },
      {
        heading: `Third-Party Analytical Verification & Batch Code Lookup`,
        body: `Every production run offered on ${facts.brand.domain} undergoes accredited ISO/IEC 17025 testing to confirm chemical purity, active ingredient potency against stated label claims, shelf-life stability, and microbiological safety. Customers can review full scanned Certificates of Analysis on /lab-test at any time or enter a container's 6-character batch stamp (e.g., PQ-2401) into /batch-results upon delivery.`,
        bullets: facts.labTesting.protocols,
      },
      {
        heading: `Volume Brackets & Instant USD Wholesale Calculations`,
        body: `Instead of locking wholesale rates behind private portals, ${facts.brand.domain} computes volume savings live across product pages and the Bulk Order Builder. Ordering 10 units of ${productName} lowers the unit rate to ${bulk10} (${total10} total), 50 units lowers it to ${bulk50} (${total50} total), and 100 units brings it down to ${bulk100} (${total100} total). When sale markdowns exist, the cart automatically picks whichever price is lower, while 500+ unit buyers can request custom quotes via /wholesale.`,
        table: {
          headers: ['Volume Tier', 'Units', 'Discount', 'Unit Price (USD)', 'Bracket Subtotal'],
          rows: [
            ['Retail', '1–9', '0%', priceUsd, priceUsd],
            ['Bulk 1', '10–49', '5% off', bulk10, total10],
            ['Bulk 2', '50–99', '10% off', bulk50, total50],
            ['Bulk 3', '100+', '15% off', bulk100, total100],
          ],
        },
      },
      {
        heading: `Tracked USA Domestic & International Dispatch Schedule`,
        body: `In-stock ${productName} orders received before ${facts.shipping.cutoffTime} leave our US warehouse the same business day. Domestic buyers select between USPS Priority Mail Tracked ($15.00, 2–4 business days) and UPS / FedEx Express Priority ($35.00, 1–2 business days). Shipments to Canada, the UK, Europe, and worldwide travel via tracked international couriers ($25.00–$35.00) or expedited DHL / FedEx Express ($45.00–$65.00), subject to destination customs rules.`,
        table: {
          headers: ['Region', 'Carrier Service', 'Transit Estimate', 'Rate (USD)'],
          rows: facts.shipping.carriers.map((c) => [c.region, c.service, c.deliveryTime, c.cost]),
        },
      },
      {
        heading: `Checkout Payment Rails, 5% Crypto Savings & Returns`,
        body: `Orders totaling $100.00 or more support Chime, Bank Transfer, Zelle, Gift Card, and Cryptocurrency (BTC, USDT, USDC), whereas orders under $100.00 settle exclusively via Cryptocurrency — which automatically trims an extra 5% off your subtotal. Payment instructions are delivered via our on-site WhatsApp link or email immediately after checkout. Unopened items with intact induction seals are backed by a 30-day return guarantee through ${facts.brand.contact.email}.`,
        bullets: [
          `Cryptocurrency (BTC, USDT, USDC): 5% automatic checkout discount (mandatory below $100.00).`,
          `Chime, Bank Transfer, Zelle & Gift Card: unlocked on orders of $100.00+ via WhatsApp or email.`,
          `30-day unopened return window with prepaid return label upon authorization.`,
        ],
      },
      {
        heading: `Compliance Notes & Ordering Next Steps for ${topic.keyword}`,
        body: `Before completing your ${productName} purchase, confirm batch records on /lab-test, pick your target unit bracket, and consult a qualified healthcare professional regarding any personal health considerations. Observe all age rules (18+ general catalog, 21+ stimulant items). Need help with a 500+ unit wholesale quote or courier update? Reach our USA desk via /contact, ${facts.brand.contact.email}, or our on-site WhatsApp button.`,
      },
    ]

    faq = [
      {
        question: `How fast does ${productName} ship within the USA and internationally?`,
        answer: `In-stock orders placed before 2:00 pm EST ship the same business day via USA USPS Priority ($15.00, 2–4 days) or UPS/FedEx Express ($35.00, 1–2 days), plus tracked Canada ($25–$45) and global options ($35–$65).`,
      },
      {
        question: `What are the automatic wholesale prices for ${productName}?`,
        answer: `Retail is ${priceUsd} per unit, dropping automatically to ${bulk10} at 10+ units (5% off), ${bulk50} at 50+ units (10% off), and ${bulk100} at 100+ units (15% off). Custom 500+ quotes are available on /wholesale.`,
      },
      {
        question: `How do I verify ${productName} laboratory certificates?`,
        answer: `Visit /lab-test to inspect published ISO/IEC 17025 lab scans before ordering, or enter your physical container's 6-character batch code on /batch-results after delivery.`,
      },
      {
        question: `Which payment methods and return protections apply?`,
        answer: `Cryptocurrency (BTC, USDT, USDC) takes 5% off all orders and is required under $100.00; Chime, Bank Transfer, Zelle, and Gift Card unlock at $100.00+. Unopened sealed products have a 30-day return window.`,
      },
    ]
  }

  const allText = [
    primaryTitle,
    quickAnswer.answer,
    ...sections.map((s) => [s.heading, s.body, ...(s.bullets || [])].join(' ')),
    ...faq.map((f) => `${f.question} ${f.answer}`),
  ].join(' ')

  const wordCount = countWords(allText)
  const readingTimeMinutes = Math.max(4, Math.round(wordCount / 220))
  const today = new Date().toISOString().slice(0, 10)

  return {
    slug,
    topicId: topic.id,
    title: primaryTitle,
    metaDescription,
    excerpt: `${topic.angle} Verified against ${facts.brand.domain} catalog data, ISO/IEC 17025 lab testing protocols, and current USA & worldwide shipping rates.`,
    keyword: topic.keyword,
    secondaryKeywords: topic.secondaryKeywords || [],
    intent: topic.intent,
    contentType: topic.contentType,
    targetPage: topic.targetPage,
    category: matchingProduct
      ? matchingProduct.category_breadcrumb?.[0] || 'Guides'
      : 'USA Storefront Guides',
    tags: [topic.keyword, topic.contentType, 'Pharmaqo Labs USA'],
    author: {
      name: 'Pharmaqo Editorial Team',
      role: 'USA Quality & Formulation Desk',
      bio: 'USA-based catalog, laboratory verification, and fulfillment editorial desk for Pharmaqo Labs USA LLC (Wilmington, DE, USA).',
      url: '/about',
    },
    aiAssistedDisclosure: true,
    datePublished: today,
    dateModified: today,
    wordCount,
    readingTimeMinutes,
    images,
    quickAnswer,
    sections,
    faq,
    internalLinks,
    outboundSources,
    reciprocalLinks: [],
    claimsToVerify: [],
  }
}

// ── PHASE 5: 10 AUTOMATED QUALITY GATES ────────────────────────────────────
function jaccardSimilarity(a, b) {
  const tok = (s) =>
    new Set(
      String(s || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 3),
    )
  const sa = tok(a)
  const sb = tok(b)
  if (sa.size === 0 || sb.size === 0) return 0
  let inter = 0
  for (const w of sa) if (sb.has(w)) inter += 1
  return inter / (sa.size + sb.size - inter)
}

function evaluateQualityGates(draft, { config, keywordsData, outboundData, existingPosts }) {
  const failures = []
  const fullText = [
    draft.title,
    draft.quickAnswer?.answer || '',
    ...(draft.sections || []).map((s) => [s.heading, s.body, ...(s.bullets || [])].join(' ')),
    ...(draft.faq || []).map((f) => `${f.question} ${f.answer}`),
  ].join(' ')

  // Gate 1: Relevance & intent
  if (
    !draft.keyword ||
    !draft.targetPage ||
    !fullText.toLowerCase().includes(draft.keyword.toLowerCase())
  ) {
    failures.push('Gate 1 (Relevance): Primary keyword missing from draft or targetPage unset.')
  }

  // Gate 2: Grounding & zero unverified claims / fake stats
  if (Array.isArray(draft.claimsToVerify) && draft.claimsToVerify.length > 0) {
    failures.push(`Gate 2 (Grounding): Unresolved claimsToVerify (${draft.claimsToVerify.length}).`)
  }
  if (
    /(clinical trial showed \d+%|99\.\d% guaranteed|\b\d+% guaranteed\b|proven by \d+ doctors|harvard study found)/i.test(
      fullText,
    )
  ) {
    failures.push('Gate 2 (Grounding): Unverified or fabricated statistical/study claim detected.')
  }

  // Gate 3: Sensitive-claims detector (regulated niche protection + WhatsApp privacy)
  if (
    /\b(inject \d+\s*mg|take \d+\s*mg daily|recommended cycle dosage|cures? cancer|treats? depression|guaranteed muscle gain|100% side[- ]effect free)\b/i.test(
      fullText,
    )
  ) {
    failures.push(
      'Gate 3 (Sensitive Claims): Medical/dosing advice or unsupported health outcome claim detected.',
    )
  }
  if (fullText.includes('7447')) {
    failures.push('Gate 3 (Privacy): Raw WhatsApp phone number leaked in draft body.')
  }

  // Gate 4: Originality / similarity against existing published posts
  const maxSim = config.qualityGates?.maxSimilarityScore ?? 0.72
  for (const existing of existingPosts) {
    if (existing.slug === draft.slug) continue
    const existingText = (existing.sections || []).map((s) => s.body).join(' ')
    const draftText = (draft.sections || []).map((s) => s.body).join(' ')
    const sim = jaccardSimilarity(draftText, existingText)
    if (sim > maxSim) {
      failures.push(
        `Gate 4 (Originality): Similarity ${sim.toFixed(2)} vs ${existing.slug} exceeds ${maxSim}.`,
      )
      break
    }
  }

  // Gate 5: SEO checks (word count, metadata, Quick Answer, FAQ count)
  const wc = countWords(fullText)
  if (wc < 700 || wc > (config.maxWords || 2500)) {
    failures.push(
      `Gate 5 (SEO): Word count ${wc} outside acceptable bounds [700..${config.maxWords || 2500}].`,
    )
  }
  if (!draft.title || draft.title.length < 25 || draft.title.length > 75) {
    failures.push(`Gate 5 (SEO): Title length ${draft.title?.length || 0} outside [25..75].`)
  }
  if (
    !draft.metaDescription ||
    draft.metaDescription.length < 90 ||
    draft.metaDescription.length > 170
  ) {
    failures.push(
      `Gate 5 (SEO): Meta description length ${draft.metaDescription?.length || 0} outside [90..170].`,
    )
  }
  const qaWords = countWords(draft.quickAnswer?.answer || '')
  if (qaWords < 35 || qaWords > 70) {
    failures.push(`Gate 5 (SEO): Quick Answer word count ${qaWords} outside [35..70].`)
  }
  const faqCount = (draft.faq || []).length
  if (
    faqCount < (config.qualityGates?.minFaqCount || 3) ||
    faqCount > (config.qualityGates?.maxFaqCount || 6)
  ) {
    failures.push(`Gate 5 (SEO): FAQ count ${faqCount} outside [3..6].`)
  }

  // Gate 6: Links (internal registry + targetPage + strict 2-3 vetted outbound)
  const allowedAnchors = new Set()
  for (const k of keywordsData.keywords || []) {
    allowedAnchors.add(k.keyword.toLowerCase())
    for (const v of k.variants || []) allowedAnchors.add(v.toLowerCase())
  }
  const internal = draft.internalLinks || []
  if (internal.length < (config.qualityGates?.minInternalLinks || 4)) {
    failures.push(`Gate 6 (Links): Only ${internal.length} internal links (min 4).`)
  }
  if (!internal.some((l) => l.href === draft.targetPage)) {
    failures.push(`Gate 6 (Links): Missing internal link to targetPage ${draft.targetPage}.`)
  }
  for (const l of internal) {
    if (EXCLUDED_PATHS.has(l.href))
      failures.push(`Gate 6 (Links): Link to excluded page ${l.href}.`)
    if (!allowedAnchors.has(String(l.anchor || '').toLowerCase())) {
      failures.push(
        `Gate 6 (Links): Internal anchor "${l.anchor}" not in seo/keywords.json registry.`,
      )
    }
  }
  const vettedUrls = new Set((outboundData.sources || []).map((s) => s.url))
  const outbound = draft.outboundSources || []
  if (outbound.length < 2 || outbound.length > 3) {
    failures.push(`Gate 6 (Links): Outbound link count ${outbound.length} outside strict [2..3].`)
  }
  for (const o of outbound) {
    if (!vettedUrls.has(o.href)) {
      failures.push(
        `Gate 6 (Links): Outbound URL ${o.href} is not in vetted seo/outbound-sources.json.`,
      )
    }
  }

  // Gate 7: Images
  if (
    !draft.images?.featured?.src ||
    !draft.images?.featured?.alt ||
    !draft.images?.featured?.width
  ) {
    failures.push('Gate 7 (Images): Featured image missing src, alt, or explicit dimensions.')
  }

  // Gate 8: Schema readiness
  if (!draft.datePublished || !draft.author?.name || !draft.slug) {
    failures.push(
      'Gate 8 (Schema): Missing required BlogPosting metadata (datePublished, author, slug).',
    )
  }

  // Gate 9: Deduplication / cannibalization
  for (const existing of existingPosts) {
    if (
      existing.slug !== draft.slug &&
      existing.keyword?.toLowerCase() === draft.keyword?.toLowerCase() &&
      existing.intent === draft.intent &&
      existing.contentType === draft.contentType
    ) {
      failures.push(
        `Gate 9 (Cannibalization): Existing post ${existing.slug} already targets "${draft.keyword}" (${draft.contentType}).`,
      )
    }
  }

  // Gate 10: Tone, AI cliché & raw phone number filter
  if (
    /\b(in today's fast-paced world|delve into|unlock your full potential|game-changing secret)\b/i.test(
      fullText,
    )
  ) {
    failures.push('Gate 10 (Tone): Prohibited AI cliché phrasing detected.')
  }
  if (/\+?1?[\s.-]*\(?912\)?[\s.-]*838[\s.-]*9469/.test(fullText)) {
    failures.push('Gate 10 (Privacy): Raw WhatsApp phone number detected in post copy.')
  }

  return { passed: failures.length === 0, failures, wordCount: wc }
}

function addReciprocalLinksToOlderPosts(newPost) {
  const existing = getAllPublishedPosts()
    .filter((p) => p.slug !== newPost.slug)
    .slice(0, 2)
  for (const old of existing) {
    old.reciprocalLinks = Array.isArray(old.reciprocalLinks) ? old.reciprocalLinks : []
    const href = `/blog/${newPost.slug}`
    if (!old.reciprocalLinks.some((r) => r.href === href)) {
      old.reciprocalLinks.push({ href, anchor: newPost.title })
      writeJson(path.join(BLOG_DIR, `${old.slug}.json`), old)
    }
  }
}

async function pingIndexNow(url) {
  const key = (process.env.INDEXNOW_KEY || '').trim()
  if (!key) return false
  try {
    const res = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        host: 'pharmaqolabss.com',
        key,
        urlList: [url],
      }),
    })
    return res.ok
  } catch {
    return false
  }
}

async function runGenerateOrPublish(mode) {
  const args = process.argv.slice(3)
  const dryRun = args.includes('--dry-run') || mode === 'generate'
  const countIdx = args.indexOf('--count')
  const count = countIdx !== -1 ? Math.max(1, Number.parseInt(args[countIdx + 1], 10) || 1) : 1

  const config = readJson(CONFIG_PATH)
  if (process.env.BLOG_AUTOMATION_ENABLED === 'false' || config.enabled === false) {
    console.log(
      '[blog] Kill switch is active (enabled=false). Stopping without generating or publishing.',
    )
    return
  }

  if (!fs.existsSync(TOPIC_QUEUE_PATH)) runPlan()
  const queue = readJson(TOPIC_QUEUE_PATH)
  const keywordsData = readJson(KEYWORDS_PATH)
  const facts = readJson(FACTS_PATH)
  const outboundData = readJson(OUTBOUND_PATH)
  const catalog = readJson(CATALOG_PATH)

  const candidates = queue.topics.filter((t) => t.status === 'scheduled' || t.status === 'queued')
  if (candidates.length === 0) {
    console.log('[blog] No scheduled topics remaining in seo/topic-queue.json.')
    return
  }

  let processed = 0
  for (const topic of candidates) {
    if (processed >= count) break
    const existingPosts = getAllPublishedPosts()
    const matchingProduct = catalog.products.find((p) => `/product/${p.slug}` === topic.targetPage)
    const slug = slugify(topic.workingTitle)
    const images = await resolvePostImages(slug, topic, matchingProduct, dryRun, config)
    const maxAttempts = (process.env.BLOG_LLM_API_KEY || '').trim() ? 3 : 1
    let draft = null
    let gate = { passed: false, failures: [], wordCount: 0 }
    let previousFailures = []

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      if ((process.env.BLOG_LLM_API_KEY || '').trim()) {
        try {
          draft = await generateLlmDraft(
            topic,
            facts,
            keywordsData,
            outboundData,
            catalog,
            images,
            config,
            previousFailures,
          )
        } catch (err) {
          console.warn(
            `[blog:llm] Attempt ${attempt} failed for ${topic.id}: ${err.message}. Using grounded fallback.`,
          )
          draft = null
        }
      }
      if (!draft) {
        draft = buildGroundedDraft(topic, facts, keywordsData, outboundData, catalog, images)
      }
      gate = evaluateQualityGates(draft, { config, keywordsData, outboundData, existingPosts })
      if (gate.passed) break
      previousFailures = gate.failures
    }

    if (!gate.passed) {
      console.warn(`[blog] QUARANTINED ${topic.id}: ${gate.failures.join(' | ')}`)
      if (!dryRun) {
        ensureDir(QUARANTINE_DIR)
        writeJson(path.join(QUARANTINE_DIR, `${draft.slug}.json`), {
          ...draft,
          quarantinedAt: new Date().toISOString(),
          failures: gate.failures,
        })
        topic.status = 'quarantined'
        topic.gateResult = 'failed'
        topic.quarantineReasons = gate.failures
      }
      continue
    }

    processed += 1
    if (dryRun || config.requireApproval) {
      console.log(
        `[blog:${dryRun ? 'dry-run' : 'approval-queue'}] PASSED all 10 gates: "${draft.title}" (/blog/${draft.slug}, ${gate.wordCount} words, ${draft.internalLinks.length} internal, ${draft.outboundSources.length} outbound)`,
      )
      if (!dryRun && config.requireApproval) {
        topic.status = 'drafting'
        topic.wordCount = gate.wordCount
        topic.gateResult = 'passed-awaiting-approval'
      }
      continue
    }

    ensureDir(BLOG_DIR)
    writeJson(path.join(BLOG_DIR, `${draft.slug}.json`), draft)
    addReciprocalLinksToOlderPosts(draft)
    topic.status = 'published'
    topic.publishAt = draft.datePublished
    topic.publishedAt = new Date().toISOString()
    topic.url = `/blog/${draft.slug}`
    topic.wordCount = gate.wordCount
    topic.gateResult = 'passed'
    topic.quarantineReasons = []

    const indexed = await pingIndexNow(`https://pharmaqolabss.com/blog/${draft.slug}`)
    console.log(
      `[blog:publish] PUBLISHED /blog/${draft.slug} (${gate.wordCount} words, indexNow=${indexed}).`,
    )
  }

  if (!dryRun) {
    queue.updatedAt = new Date().toISOString()
    writeJson(TOPIC_QUEUE_PATH, queue)
    syncCalendar(queue, config)
    syncBlogManifest()
  }
}

function runCheck() {
  const testGates = process.argv.includes('--test-gates')
  const config = readJson(CONFIG_PATH)
  const keywordsData = readJson(KEYWORDS_PATH)
  const facts = readJson(FACTS_PATH)
  const outboundData = readJson(OUTBOUND_PATH)
  const catalog = readJson(CATALOG_PATH)
  const published = getAllPublishedPosts()

  let errors = 0
  for (const post of published) {
    const gate = evaluateQualityGates(post, {
      config,
      keywordsData,
      outboundData,
      existingPosts: published,
    })
    if (!gate.passed) {
      errors += 1
      console.error(`[blog:check] FAILED ${post.slug}:`, gate.failures)
    }
  }

  if (testGates) {
    const queue = readJson(TOPIC_QUEUE_PATH)
    const sampleTopic = queue.topics[0]
    const baseDraft = buildGroundedDraft(
      sampleTopic,
      facts,
      keywordsData,
      outboundData,
      catalog,
      resolvePostImages('gate-test', sampleTopic, null, true),
    )

    const flawedCases = [
      {
        name: 'Fake statistic',
        mutate: (d) => {
          d.sections[0].body += ' A clinical trial showed 98% guaranteed outcomes.'
        },
      },
      {
        name: 'Broken/unvetted outbound link',
        mutate: (d) => {
          d.outboundSources = [
            { href: 'https://unvetted-spam-example.invalid', anchor: 'bad', domain: 'invalid' },
          ]
        },
      },
      {
        name: 'Medical/dosing claim',
        mutate: (d) => {
          d.sections[0].body += ' You should inject 500 mg daily for guaranteed muscle gain.'
        },
      },
      {
        name: 'Duplicate keyword+intent',
        mutate: () => {},
        existingOverride: [{ ...baseDraft, slug: 'already-published-duplicate' }],
      },
    ]

    for (const tc of flawedCases) {
      const clone = JSON.parse(JSON.stringify(baseDraft))
      tc.mutate(clone)
      const res = evaluateQualityGates(clone, {
        config,
        keywordsData,
        outboundData,
        existingPosts: tc.existingOverride || [],
      })
      if (res.passed) {
        console.error(
          `[blog:check --test-gates] ERROR: Flawed case "${tc.name}" was NOT quarantined!`,
        )
        process.exit(1)
      }
      console.log(`[blog:check --test-gates] QUARANTINED "${tc.name}" -> ${res.failures[0]}`)
    }
  }

  console.log(`[blog:check] Audited ${published.length} published posts | errors=${errors}`)
  if (errors > 0) process.exit(1)
}

function runUnpublish(slug) {
  if (!slug) {
    console.error('Usage: node scripts/blog-engine.mjs unpublish <slug>')
    process.exit(1)
  }
  const file = path.join(BLOG_DIR, `${slug}.json`)
  if (!fs.existsSync(file)) {
    console.error(`[blog:unpublish] Post not found: ${slug}`)
    process.exit(1)
  }
  fs.unlinkSync(file)
  const queue = readJson(TOPIC_QUEUE_PATH)
  const config = readJson(CONFIG_PATH)
  if (queue) {
    const match = queue.topics.find((t) => t.url === `/blog/${slug}`)
    if (match) {
      match.status = 'archived'
      match.url = null
    }
    writeJson(TOPIC_QUEUE_PATH, queue)
    syncCalendar(queue, config)
  }
  fs.appendFileSync(
    UNPUBLISH_LOG_PATH,
    `[${new Date().toISOString()}] UNPUBLISHED /blog/${slug} -> recommended action: 301 redirect to /blog or 410 Gone\n`,
    'utf-8',
  )
  console.log(
    `[blog:unpublish] Removed /blog/${slug} and logged rollback decision in seo/unpublish.log.`,
  )
}

const cmd = process.argv[2]
if (cmd === 'plan') {
  runPlan()
} else if (cmd === 'generate') {
  await runGenerateOrPublish('generate')
} else if (cmd === 'publish') {
  await runGenerateOrPublish('publish')
} else if (cmd === 'check') {
  runCheck()
} else if (cmd === 'unpublish') {
  runUnpublish(process.argv[3])
} else {
  console.log('Usage: node scripts/blog-engine.mjs <plan|generate|publish|check|unpublish>')
}
