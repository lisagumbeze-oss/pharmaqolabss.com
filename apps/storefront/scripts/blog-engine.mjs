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

function getTodayInTimezone(tz = 'America/New_York') {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date())
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
}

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

  // Preserve existing publishAt/week on already-scheduled topics; only assign new slots to topics missing publishAt
  const existingDates = ordered
    .filter((t) => t.publishAt)
    .map((t) => t.publishAt)
    .sort()
  const lastExistingDate = existingDates[existingDates.length - 1]
  const slotStartDate = lastExistingDate
    ? new Date(new Date(`${lastExistingDate}T09:00:00Z`).getTime() + 24 * 60 * 60 * 1000)
    : new Date('2026-12-14T09:00:00Z')
  const needsSlot = ordered.filter((t) => t.status !== 'published' && !t.publishAt)
  const slots = needsSlot.length > 0 ? computePublishSlots(needsSlot.length, slotStartDate) : []
  let slotCursor = 0
  const maxExistingWeek = ordered.reduce((m, t) => Math.max(m, t.week || 0), 0)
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
    if (!topic.publishAt && slots[slotCursor]) {
      topic.publishAt = slots[slotCursor].date
      topic.week = maxExistingWeek + slots[slotCursor].week
      slotCursor += 1
    }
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
    datePublished: topic.publishAt || today,
    dateModified: topic.publishAt || today,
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
function buildGroundedDraft(
  topic,
  facts,
  keywordsData,
  outboundData,
  catalog,
  images,
  lensOffset = 0,
) {
  const slug = slugify(topic.workingTitle)
  const { matchingProduct, categorySlug, categoryProducts, specsMap } =
    buildCategoryAndProductContext(topic, catalog)
  const productName = matchingProduct ? cleanTitle(matchingProduct.title) : topic.keyword
  const categoryName =
    matchingProduct?.category_breadcrumb?.[0] ||
    catalog.meta?.categories?.find((c) => c.slug === categorySlug)?.name ||
    'USA Storefront Catalog'

  // Deterministic hash from topic.id so every topic gets a unique editorial lens & product slice
  const hashHex = crypto
    .createHash('sha256')
    .update(String(topic.id || slug))
    .digest('hex')
  const h1 = Number.parseInt(hashHex.slice(0, 8), 16)
  const h2 = Number.parseInt(hashHex.slice(8, 16), 16)
  const pool =
    categoryProducts.length >= 6
      ? categoryProducts
      : catalog.products && catalog.products.length > 0
        ? catalog.products
        : []
  const pickedProducts = []
  if (pool.length > 0) {
    const startIdx = h1 % pool.length
    const step = 1 + (h2 % Math.max(1, Math.min(7, pool.length - 1)))
    const seenSlugs = new Set()
    for (let i = 0; i < pool.length && pickedProducts.length < 6; i += 1) {
      const candidate = pool[(startIdx + i * step) % pool.length]
      if (!candidate || seenSlugs.has(candidate.slug)) continue
      seenSlugs.add(candidate.slug)
      pickedProducts.push(candidate)
    }
  }
  const formatProdLine = (p) => {
    const pPrice = `$${((p.price_usd || p.price_gbp || 4500) / 100).toFixed(2)}`
    const pCat = p.category_breadcrumb?.[0] || 'Catalog'
    const pActive =
      p.specs?.find((s) => /active ingredient|compound|trenbolone/i.test(s.key))?.value || pCat
    return `${cleanTitle(p.title)} (${pCat}, ${pActive}, ${pPrice})`
  }
  const spotlightLines = pickedProducts.map(formatProdLine)
  const spotlightSummary =
    spotlightLines.length > 0 ? spotlightLines.join('; ') : `${productName} (${categoryName})`
  const firstProd = pickedProducts[0] || matchingProduct
  const secondProd = pickedProducts[1] || matchingProduct
  const thirdProd = pickedProducts[2] || matchingProduct

  const priceUsdVal = matchingProduct
    ? matchingProduct.price_usd || matchingProduct.price_gbp || 4500
    : firstProd
      ? firstProd.price_usd || firstProd.price_gbp || 4500
      : 4500
  const unit6Val = Math.round(priceUsdVal * 0.9)
  const unit12Val = Math.round(priceUsdVal * 0.85)
  const unit25Val = Math.round(priceUsdVal * 0.8)
  const unit50Val = Math.round(priceUsdVal * 0.75)
  const unit100Val = Math.round(priceUsdVal * 0.7)
  const priceUsd = `$${(priceUsdVal / 100).toFixed(2)}`
  const bulk6 = `$${(unit6Val / 100).toFixed(2)}`
  const bulk12 = `$${(unit12Val / 100).toFixed(2)}`
  const bulk25 = `$${(unit25Val / 100).toFixed(2)}`
  const bulk50 = `$${(unit50Val / 100).toFixed(2)}`
  const bulk100 = `$${(unit100Val / 100).toFixed(2)}`
  const total6 = `$${((unit6Val * 6) / 100).toFixed(2)}`
  const total12 = `$${((unit12Val * 12) / 100).toFixed(2)}`
  const total25 = `$${((unit25Val * 25) / 100).toFixed(2)}`
  const total50 = `$${((unit50Val * 50) / 100).toFixed(2)}`
  const total100 = `$${((unit100Val * 100) / 100).toFixed(2)}`

  const activeCompound = specsMap['Active Ingredient'] || specsMap['Compound'] || categoryName
  const formatType = specsMap['Type'] || specsMap['Form'] || 'Pharmaceutical-grade formulation'
  const halfLife = specsMap['Half-life'] || specsMap['Half-Life'] || null
  const storageSpec = specsMap['Storage'] || 'cool, dry indoor storage away from sunlight'
  const totalSkus = catalog.products?.length || 102
  const catCount = catalog.meta?.categories?.length || 11
  const catalogSummaryText = (catalog.meta?.categories || [])
    .slice(0, 6)
    .map((c) => `${c.name} (${c.count} items)`)
    .join(', ')

  const primaryTitle =
    topic.workingTitle.length <= 68
      ? topic.workingTitle
      : `${topic.keyword}: USA Verification, Bulk Tiers & Shipping`

  const metaDescription =
    `USA guide to ${topic.keyword} on ${facts.brand.domain}: ISO 17025 lab testing, 10–30% mix-and-match bulk tiers, and tracked USA & worldwide shipping.`.slice(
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

  const fpName = firstProd ? cleanTitle(firstProd.title) : productName
  const spName = secondProd ? cleanTitle(secondProd.title) : categoryName
  const tpName = thirdProd ? cleanTitle(thirdProd.title) : 'catalog SKUs'
  const fpPrice = firstProd
    ? `$${((firstProd.price_usd || firstProd.price_gbp || 4500) / 100).toFixed(2)}`
    : priceUsd
  const spPrice = secondProd
    ? `$${((secondProd.price_usd || secondProd.price_gbp || 4500) / 100).toFixed(2)}`
    : priceUsd

  const quickAnswer =
    topic.contentType === 'how-to-verify'
      ? {
          question: `How can USA buyers verify ${topic.keyword} batch codes and ISO 17025 lab reports?`,
          answer: `Verify ${topic.keyword} listings such as ${fpName} (${fpPrice}) and ${spName} (${spPrice}) on ${facts.brand.domain} using public ISO/IEC 17025 reports on /lab-test and the 6-character batch code lookup on /batch-results, backed by sealed packaging and tracked USPS Priority ($15.00) or UPS/FedEx Express ($35.00) dispatch.`,
        }
      : topic.contentType === 'comparison-faq'
        ? {
            question: `How do retail vs 6–100+ unit wholesale tiers and shipping compare for ${topic.keyword}?`,
            answer: `On ${facts.brand.domain}, ${topic.keyword} items including ${fpName} (${fpPrice}) and ${spName} (${spPrice}) drop 10% to 30% automatically across whole-cart mix-and-match tiers from 6 to 100+ units. Minimum order is $100.00 via Cryptocurrency (extra 5% off), Chime, Bank Transfer, Zelle, or Gift Card.`,
          }
        : {
            question: `How do ${topic.keyword} specifications, lab reports, and bulk tiers work on ${facts.brand.domain}?`,
            answer: `${facts.brand.domain} (${facts.brand.legalName}) stocks ${totalSkus} formulations including ${fpName} (${fpPrice}) and ${spName} (${spPrice}) with open ISO/IEC 17025 lab certificates on /lab-test, automatic 10% to 30% mix-and-match bulk pricing from 6 units, and tracked USA USPS Priority ($15.00) or UPS/FedEx Express ($35.00) delivery.`,
          }

  const specsRows = (matchingProduct?.specs || [])
    .slice(0, 6)
    .map((s) => [s.key, String(s.value).replace(/\s+/g, ' ').trim()])

  // Select one of 6 distinct editorial lenses based on topic.id hash + contentType offset + lensOffset
  const ctOffset =
    topic.contentType === 'how-to-verify' ? 2 : topic.contentType === 'comparison-faq' ? 4 : 0
  const lensIndex = (h1 + ctOffset + lensOffset) % 6
  const tpPrice = thirdProd
    ? `$${((thirdProd.price_usd || thirdProd.price_gbp || 4500) / 100).toFixed(2)}`
    : priceUsd

  const lenses = [
    {
      name: 'Procurement & Unit-Cost Lens',
      s1h: `Evaluating Unit Economics for ${topic.keyword}`,
      s1b: `Serious purchasers researching ${topic.keyword} often focus strictly on sticker rates while overlooking landed cost per unit, batch accountability, and payment-rail reductions. Across our current ${totalSkus}-item roster spanning ${catCount} categories, comparing single-unit pricing against multi-SKU mix-and-match baskets reveals substantial margin differences. Representative listings such as ${fpName} (${fpPrice}), ${spName} (${spPrice}), and ${tpName} (${tpPrice}) illustrate how transparent USD quotes eliminate currency conversion surprises for domestic buyers.`,
      s2h: `Mix-and-Match Volume Matrix (${topic.keyword})`,
      s2b: `Rather than restricting discounts to one identical SKU, our storefront counts eligible quantities across the whole cart. Combining items like ${spotlightSummary} lets smaller clinics, gyms, and repeat purchasers cross the 6-unit entry point immediately. Starting at 10% off (6–11 units) and climbing cleanly in five-point increments to 30% off (100+ units), buyers see live per-unit savings before opening checkout. A downloadable proforma PDF invoice summarizes exact line items, weights, and tier reductions prior to payment.`,
      s3h: `Documentation Checks Before Submitting Funds`,
      s3b: `Cost efficiency never justifies skipping analytical screening when assessing ${topic.keyword}. Before transferring funds via Cryptocurrency, Chime, Bank Transfer, Zelle, or Gift Card (minimum order $100.00), open /lab-test to inspect published third-party ISO/IEC 17025 reports covering purity, potency alignment, stability, and microbial clearance. After the parcel lands, match the stamped 6-character batch code inside /batch-results to confirm traceability against the archived certificate.`,
      s4h: `Carrier Selection & Turnaround Budgeting`,
      s4b: `Freight costs impact final unit economics on modest orders. Dispatches finalized prior to 2 pm EST depart the same working day from US inventory. Standard USPS Priority Mail Tracked runs $15.00 (2–4 business days), while urgent UPS or FedEx Express runs $35.00 (1–2 business days). Buyers outside the United States can opt for tracked Canada ($25.00 / $45.00) or worldwide courier routes ($35.00 / $65.00), with customs obligations handled at destination.`,
      s5h: `Checkout Rails, Extra 5% Crypto Option & Return Safeguards`,
      s5b: `All five supported payment rails require a $100.00 basket minimum, led by Cryptocurrency (BTC, USDT, USDC), which trims an extra 5% off your order total on checkout confirmation. Chime, Bank Transfer, Zelle, and Gift Card instructions follow promptly after order placement. Sealed, unopened containers stay protected under our 30-day return guarantee — photograph packaging before opening and email ${facts.brand.contact.email} if any discrepancy arises. Information here is strictly reference material, never medical advice.`,
    },
    {
      name: 'Laboratory Audit & Traceability Lens',
      s1h: `Independent Audit Signals Behind ${topic.keyword}`,
      s1b: `Evaluating ${topic.keyword} begins with documentary proof rather than storefront adjectives. Every product lot distributed via ${facts.brand.domain} carries an external ISO/IEC 17025 analytical record accessible with zero login wall. Cross-referencing live catalog listings — for instance ${fpName} at ${fpPrice}, ${spName} at ${spPrice}, and ${tpName} at ${tpPrice} — against archived potency panels allows skeptical shoppers to verify label claims objectively before spending a dollar.`,
      s2h: `Reading Concentration, Format & Batch Identifiers`,
      s2b: `Accurate catalog auditing requires matching four core elements across label, invoice, and public database: SKU naming, stated milligram or unit strength, physical administration format (${formatType}), and the printed 6-character lot identifier beside the expiry stamp. Within our catalog snapshot (${spotlightSummary}), structured specification tables display ${activeCompound}${halfLife ? ` alongside reference half-life notes (${halfLife})` : ''} so side-by-side audits remain fast and unambiguous.`,
      s3h: `Physical Receiving Protocol Upon Delivery`,
      s3b: `When an order tied to ${topic.keyword} reaches your address, conduct a quick exterior-to-interior inspection prior to breaking any tamper seal. Confirm outer box integrity, intact heat-sealed induction foil, crisp lot printing, and matching item counts against your digital order confirmation. Never discard the shipping label until batch verification inside /batch-results confirms clean alignment with published documentation. Store verified containers in ${storageSpec}.`,
      s4h: `Spotting Counterfeit Listings & Price Anomalies`,
      s4b: `Illicit clones and unauthorized resellers commonly recycle stock photos, dodge third-party certificates, and quote erratic off-market prices. Consistent USD storefront pricing — backed by automated mix-and-match wholesale brackets from 6 units (10% off) through 100+ units (30% off) — provides a reliable benchmark against grey-market fakes. Direct checkout from ${facts.brand.legalName} maintains unbroken custody from fulfillment shelf through tracked USPS, UPS, FedEx, or DHL handoff.`,
      s5h: `Post-Purchase Governance, Support & Scope Notice`,
      s5b: `If a tamper liner appears compromised or a stamped identifier fails to resolve cleanly on /batch-results, keep the item sealed, capture clear photos, and contact ${facts.brand.contact.email} within 30 days for return authorization. All payment rails (Cryptocurrency with extra 5% savings, Chime, Bank Transfer, Zelle, Gift Card) enforce a $100.00 order minimum. Analytical summaries serve purely as quality-reference data; consult a qualified healthcare professional and observe applicable age rules.`,
    },
    {
      name: 'Fulfillment & Logistics Lens',
      s1h: `How ${topic.keyword} Orders Move from Warehouse to Door`,
      s1b: `Reliable inventory replenishment for ${topic.keyword} hinges on predictable dispatch cutoffs, protective discreet packaging, and transparent carrier handoffs. Operating from Wilmington, Delaware, our desk processes confirmed US orders placed before ${facts.shipping.cutoffTime} the same business day. Whether sourcing single containers like ${fpName} (${fpPrice}) or assembling multi-item crates mixing ${spName} (${spPrice}) and ${tpName} (${tpPrice}), customers receive tracking updates as soon as parcels scan into the courier network.`,
      s2h: `Domestic vs Cross-Border Transit Benchmarks`,
      s2b: `Transit speed depends on destination zone and service tier selected during checkout. Domestic shoppers typically balance economy USPS Priority Mail Tracked ($15.00, 2–4 business days) against accelerated UPS / FedEx Express ($35.00, 1–2 business days). Canadian customers choose tracked ground/air ($25.00, 4–7 days) or DHL/FedEx Express ($45.00, 2–3 days). Worldwide addresses outside North America ship via International Tracked Courier ($35.00) or DHL Express Worldwide ($65.00), each issued with a clickable tracking URL.`,
      s3h: `Bulk Carton Planning & Proforma Invoicing`,
      s3b: `Coordinating replenishment across teams becomes straightforward inside the /wholesale Bulk Order Builder. Mixing eligible products (${spotlightSummary}) counts toward one shared cart tier: 6–11 units unlock 10% off, 12–24 unlock 15%, 25–49 unlock 20%, 50–99 unlock 25%, and 100+ unlock 30%. Before committing funds, buyers can click Download your invoice for a Proforma PDF or email themselves a copy carrying a 7-day HMAC-signed resume link.`,
      s4h: `Payment Confirmation Timing & Order Verification`,
      s4b: `Fast payment confirmation keeps same-day shipping on schedule. Settling via Cryptocurrency (BTC, USDT, or USDC) clears quickly and applies an extra 5% reduction across the basket subtotal. Traditional alternatives — Chime, Bank Transfer, Zelle, and Gift Card — share the same $100.00 minimum subtotal and provide clear payment references immediately after checkout. Each confirmed shipment includes itemized USD records referencing verified batch lots archived on /lab-test.`,
      s5h: `Handling Exceptions, Returns & Buyer Reminders`,
      s5b: `Weather disruptions, address typos, or missing suite numbers are the primary causes of parcel delays. Double-check delivery details before submitting checkout, and reply promptly if our team sends an address-confirmation email. Unopened items preserving original induction seals qualify for 30-day return support via ${facts.brand.contact.email}. Content published here documents fulfillment mechanics strictly for reference — never as medical advice or dosing direction.`,
    },
    {
      name: 'Buyer Checklist & Due-Diligence Lens',
      s1h: `Practical Due-Diligence Checklist for ${topic.keyword}`,
      s1b: `Shoppers typing ${topic.keyword} into search engines generally want straight answers without hype or hidden terms. Our editorial checklist breaks verification into five tangible steps anchored to real storefront records. Across ${totalSkus} stocked items (${catalogSummaryText}), key picks like ${fpName} (${fpPrice}), ${spName} (${spPrice}), and ${tpName} (${tpPrice}) illustrate transparent USD rates, downloadable specification sheets, and open certificate archives designed for informed comparisons.`,
      s2h: `Step One & Two: Verify Entity Ownership & Lab Access`,
      s2b: `Confirm who operates the storefront and whether testing records require an account. ${facts.brand.domain} operates transparently as ${facts.brand.legalName} with reachable support at ${facts.brand.contact.email}. Public ISO/IEC 17025 analytical PDFs sit openly on /lab-test so any prospective buyer can evaluate purity, potency, stability, and microbiological results prior to adding items like ${spotlightSummary} into their basket.`,
      s3h: `Step Three & Four: Audit Tier Math & Final Checkout Rail`,
      s3b: `Check whether combining a few extra units reduces total net cost per container. Our whole-cart mix-and-match engine rewards 6+ units with 10% off, 12+ with 15%, 25+ with 20%, 50+ with 25%, and 100+ with 30% — computed in exact integer cents on both browser and server. At checkout ($100.00 minimum subtotal), compare Cryptocurrency (automatic extra 5% off) against Chime, Bank Transfer, Zelle, and Gift Card so final totals match your budget exactly.`,
      s4h: `Step Five: Confirm Tracking, Protection & Batch Lookup`,
      s4b: `Every parcel dispatches via tracked courier (USPS Priority $15.00, UPS/FedEx Express $35.00 domestically; $25.00–$65.00 internationally). Immediately upon delivery, match the physical 6-character code beside the expiry date inside /batch-results, photograph unbroken induction foil if archiving inventory records, and keep items stored in ${storageSpec}. Unopened products remain eligible for 30-day returns upon authorization.`,
      s5h: `Key Takeaways & Professional Reference Notice`,
      s5b: `Combining documented seller identity, open ISO 17025 lab files, deterministic USD bulk tiers, and tracked courier handoffs removes the guesswork commonly surrounding ${topic.keyword}. Buyers needing custom pallet quotes (500+ units) or invoice clarifications can submit the inquiry form on /wholesale or email ${facts.brand.contact.email}. Always consult a qualified healthcare professional before making personal decisions, and verify applicable legal and age requirements (18+ / 21+).`,
    },
    {
      name: 'Catalog Specification & Comparison Lens',
      s1h: `Structured Catalog Comparison: ${topic.keyword}`,
      s1b: `Comparing formulations accurately under ${topic.keyword} calls for structured technical fields instead of sprawling sales copy. Inside ${facts.brand.domain}, ${totalSkus} SKUs span ${catCount} organized categories with consistent specification keys, active ingredient listings, and USD retail pricing. Looking closely at sampled catalog references — ${fpName} (${fpPrice}), ${spName} (${spPrice}), and ${tpName} (${tpPrice}) — demonstrates how side-by-side records simplify shortlisting for repeat buyers and wholesale accounts alike.`,
      s2h: `Active Formulations, Formats & Shelf Storage`,
      s2b: `Each catalog entry separates dosage form, declared compound strength, administration route, and storage instructions cleanly. For ${productName} in ${categoryName}, published attributes highlight ${activeCompound} (${formatType})${halfLife ? ` with reference half-life ${halfLife}` : ''}. Complementary stocked SKUs in this rotation (${spotlightSummary}) follow identical formatting rules, ensuring zero confusion when compiling mixed-cart quotes or comparing proforma invoice PDFs.`,
      s3h: `Understanding Whole-Cart Wholesale Discounts`,
      s3b: `Wholesale pricing is intentionally public — zero trade applications, zero waiting periods, and zero hidden minimums beyond the $100.00 checkout subtotal. Add 6 to 11 mixed units for 10% off, 12 to 24 for 15% off, 25 to 49 for 20% off, 50 to 99 for 25% off, or 100+ for 30% off. Whenever an item carries a separate promotional markdown, our server automatically honors whichever single price saves you more without unexpected double-stacking.`,
      s4h: `Analytical Screening Standards & Post-Delivery Lookup`,
      s4b: `Every lot summarized in this guide reflects third-party ISO/IEC 17025 analytical testing spanning purity, potency verification, stability, and microbiological safety. Customers can review reference reports on /lab-test before purchasing and verify their physical container's 6-character code on /batch-results right after arrival. Consistent documentation keeps multi-month inventory records clean for teams managing repeat orders.`,
      s5h: `Shipping Tiers, Accepted Payments & Compliance Boundaries`,
      s5b: `Orders cleared before 2 pm EST depart the same business day via tracked USPS Priority ($15.00), UPS/FedEx Express ($35.00), Canada routes ($25.00/$45.00), or global DHL Express ($35.00/$65.00). Accepted payment rails: Cryptocurrency (extra 5% off), Chime, Bank Transfer, Zelle, and Gift Card. All unopened containers retain 30-day return coverage. Reference content on ${facts.brand.domain} never constitutes medical advice; consult a qualified professional regarding any health questions.`,
    },
    {
      name: 'Transparency & Risk-Reduction Lens',
      s1h: `Separating Verifiable Facts from Hype on ${topic.keyword}`,
      s1b: `Online searches for ${topic.keyword} frequently turn up unverified forum anecdotes, dead links, and conflicting pricing claims. This reference brief sticks exclusively to auditable records inside ${facts.brand.domain}: published USD catalog pricing, ISO/IEC 17025 analytical screening, deterministic shipping tables, and clear return terms. Representative catalog items such as ${fpName} (${fpPrice}), ${spName} (${spPrice}), and ${tpName} (${tpPrice}) anchor every figure to live inventory data.`,
      s2h: `Three Non-Negotiable Quality Benchmarks`,
      s2b: `Smart buyers vet three objective signals before sending payment: open laboratory reports, intact tamper-evident seals, and traceable shipping numbers. Across our active rotation (${spotlightSummary}), each item ties back to archived analytical scans on /lab-test and an on-demand 6-character lot checker on /batch-results. Keeping verification public ensures newcomers and seasoned wholesale buyers inspect the exact same underlying evidence.`,
      s3h: `Transparent Pricing Without Fake Urgency`,
      s3b: `Price integrity matters when planning repeat replenishment. Rather than artificial countdown timers or inflated reference tags, ${facts.brand.domain} publishes flat USD retail rates alongside permanent mix-and-match volume brackets: 10% off at 6+ units, 15% at 12+, 20% at 25+, 25% at 50+, and 30% at 100+. Buyers can lock a quote snapshot via Download your invoice inside /wholesale to circulate a Proforma PDF before paying.`,
      s4h: `Reliable Payment & Discreet Dispatch Expectations`,
      s4b: `Every checkout requires a $100.00 minimum subtotal and supports Cryptocurrency (BTC, USDT, USDC — automatic extra 5% savings), Chime, Bank Transfer, Zelle, and Gift Card. Confirmed in-stock orders placed ahead of 2 pm EST ship the same working day via tracked USPS Priority ($15.00), UPS/FedEx Express ($35.00), or international tracked couriers ($25.00–$65.00). Detailed email confirmations log carrier updates and invoice references automatically.`,
      s5h: `Return Protections, Support Channels & Advisory Note`,
      s5b: `Unopened items with intact safety seals remain eligible for 30-day return authorization by contacting ${facts.brand.contact.email}. For large-volume 500+ unit allocations, submit details through the /wholesale inquiry form for a dedicated turnaround schedule. Nothing on this storefront substitutes for licensed medical advice — verify applicable age requirements (18+ / 21+) and consult a qualified healthcare professional before personal use.`,
    },
  ]

  const lens = lenses[lensIndex]

  const sections = [
    {
      heading: lens.s1h,
      body: lens.s1b,
      bullets: [
        `Storefront focus: ${topic.keyword} (${categoryName}, ${totalSkus} catalog SKUs).`,
        `Sampled live listings: ${fpName} (${fpPrice}), ${spName} (${spPrice}), ${tpName} (${tpPrice}).`,
        `Direct support via ${facts.brand.contact.email} and the on-site WhatsApp link.`,
      ],
    },
    {
      heading: lens.s2h,
      body: lens.s2b,
      table: {
        headers: ['Specification / Tier', 'Detail', 'Rate / Reference'],
        rows:
          specsRows.length > 0 && topic.contentType !== 'comparison-faq'
            ? specsRows.map(([k, v]) => [k, v, priceUsd])
            : [
                ['Retail (1–5 units)', '0% discount (mix & match)', `${priceUsd}/ea`],
                ['Bulk 1 (6–11 units)', '10% automatic off', `${bulk6}/ea (${total6})`],
                ['Bulk 2 (12–24 units)', '15% automatic off', `${bulk12}/ea (${total12})`],
                ['Bulk 3 (25–49 units)', '20% automatic off', `${bulk25}/ea (${total25})`],
                ['Bulk 4 (50–99 units)', '25% automatic off', `${bulk50}/ea (${total50})`],
                ['Bulk 5 (100+ units)', '30% automatic off', `${bulk100}/ea (${total100})`],
              ],
      },
    },
    {
      heading: lens.s3h,
      body: lens.s3b,
      bullets: facts.labTesting.protocols,
    },
    {
      heading: lens.s4h,
      body: lens.s4b,
      table: {
        headers: ['Region', 'Courier Service', 'Transit Estimate', 'Rate (USD)'],
        rows: facts.shipping.carriers.map((c) => [c.region, c.service, c.deliveryTime, c.cost]),
      },
    },
    {
      heading: lens.s5h,
      body: lens.s5b,
      bullets: [
        `Minimum order subtotal: $100.00 across Cryptocurrency (5% off), Chime, Bank Transfer, Zelle, and Gift Card.`,
        `Whole-cart mix-and-match bulk savings from 6 units (10% off) up to 100+ units (30% off) with Proforma PDF invoicing before checkout.`,
        `Public batch verification on /lab-test and /batch-results, backed by our Wilmington, Delaware fulfillment desk.`,
        `30-day unopened return guarantee via ${facts.brand.contact.email} for sealed original packaging.`,
      ],
    },
  ]

  const faq = [
    {
      question: `How does ${topic.keyword} bulk pricing work on ${facts.brand.domain}?`,
      answer: `Our storefront applies whole-cart mix-and-match tiers automatically: 10% off at 6–11 units, 15% at 12–24, 20% at 25–49, 25% at 50–99, and 30% at 100+ units. No trade login or approval step is required, and savings recalculate live across product pages and the Bulk Order Builder.`,
    },
    {
      question: `Can I verify lab certificates for items like ${fpName} before ordering?`,
      answer: `Yes. Third-party ISO/IEC 17025 analytical reports covering purity, potency, stability, and microbiological safety are published openly on /lab-test, and delivered items carry a 6-character batch code you can check on /batch-results.`,
    },
    {
      question: `What are the shipping speeds and accepted payment rails for ${topic.keyword}?`,
      answer: `USPS Priority Tracked ($15.00, 2–4 business days) and UPS/FedEx Express ($35.00, 1–2 business days) ship same day before 2 pm EST. Minimum order is $100.00 via Cryptocurrency (extra 5% off), Chime, Bank Transfer, Zelle, or Gift Card.`,
    },
    {
      question: `How do I request a Proforma PDF invoice or 500+ unit quote?`,
      answer: `Select your quantities inside the /wholesale Bulk Order Builder and click Download your invoice or Send invoice by email for a 7-day resume link. For 500+ unit allocations, submit the wholesale inquiry form on /wholesale.`,
    },
  ]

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
    datePublished: topic.publishAt || today,
    dateModified: topic.publishAt || today,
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
  const hasExplicitCount = countIdx !== -1
  const dueOnly = args.includes('--due') || (mode === 'publish' && !dryRun && !hasExplicitCount)
  const count = hasExplicitCount
    ? Math.max(1, Number.parseInt(args[countIdx + 1], 10) || 1)
    : dueOnly
      ? Number.POSITIVE_INFINITY
      : 1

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

  const todayInTz = getTodayInTimezone(config.timezone || 'America/New_York')
  const scheduled = queue.topics
    .filter((t) => t.status === 'scheduled' || t.status === 'queued')
    .sort((a, b) => (a.publishAt || '').localeCompare(b.publishAt || ''))

  const candidates = dueOnly
    ? scheduled.filter((t) => t.publishAt && t.publishAt <= todayInTz)
    : scheduled

  if (candidates.length === 0) {
    console.log(
      dueOnly
        ? `[blog:publish] No posts due on or before ${todayInTz}.`
        : '[blog] No scheduled topics remaining in seo/topic-queue.json.',
    )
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
        for (let lensOffset = 0; lensOffset < 6; lensOffset += 1) {
          draft = buildGroundedDraft(
            topic,
            facts,
            keywordsData,
            outboundData,
            catalog,
            images,
            lensOffset,
          )
          gate = evaluateQualityGates(draft, { config, keywordsData, outboundData, existingPosts })
          if (gate.passed) break
        }
      } else {
        gate = evaluateQualityGates(draft, { config, keywordsData, outboundData, existingPosts })
      }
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
    topic.publishAt = topic.publishAt || draft.datePublished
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
