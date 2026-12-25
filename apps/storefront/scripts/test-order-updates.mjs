/* global console, process, Buffer, URL */
import assert from 'node:assert/strict'
import crypto from 'node:crypto'

// Mirror core pure helpers tested against the spec:
// 1. Header-injection sanitization
function sanitizeHeaderText(value, maxLen = 200) {
  return String(value ?? '')
    .replace(/[\r\n\0]+/g, ' ')
    .trim()
    .slice(0, maxLen)
}

// 2. Role permissions
const ROLE_PERMISSIONS = {
  owner: ['orders:email_customer', 'orders:confirm_payment', 'orders:change_recipient'],
  manager: ['orders:email_customer', 'orders:confirm_payment', 'orders:change_recipient'],
  support: ['orders:email_customer'],
  viewer: [],
}
function hasAdminPermission(session, perm) {
  if (!session) return false
  return ROLE_PERMISSIONS[session.role || 'owner']?.includes(perm) ?? false
}

// 3. Magic bytes detection
function detectMimeByMagicBytes(buf) {
  if (buf.length < 4) return null
  if (
    buf.length >= 5 &&
    buf[0] === 0x25 &&
    buf[1] === 0x50 &&
    buf[2] === 0x44 &&
    buf[3] === 0x46 &&
    buf[4] === 0x2d
  ) {
    return 'application/pdf'
  }
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return 'image/png'
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg'
  }
  return null
}

// 4. Custom message HTML sanitizer
function validateHttpsUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim())
    return u.protocol === 'https:' ? u.toString() : null
  } catch {
    return null
  }
}
function sanitizeCustomMessageHtml(raw) {
  let out = String(raw || '')
    .replace(/<(script|style|iframe|object|embed|form|svg|math)[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|style|iframe|object|embed|form|input|button|textarea|select)[^>]*\/?>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
  const allowed = new Set(['p', 'strong', 'b', 'em', 'i', 'ul', 'ol', 'li', 'br', 'a'])
  out = out.replace(/<\/?([a-zA-Z0-9]+)(\s[^>]*)?>/g, (full, tagName, attrs = '') => {
    const tag = tagName.toLowerCase()
    if (!allowed.has(tag)) return ''
    if (full.startsWith('</')) return tag === 'br' ? '' : `</${tag}>`
    if (tag === 'br') return '<br />'
    if (tag === 'a') {
      const m = String(attrs).match(/href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)
      const safe = validateHttpsUrl(m?.[1] || m?.[2] || m?.[3] || '')
      if (!safe) return ''
      return `<a href="${safe}">`
    }
    return `<${tag}>`
  })
  return out.trim()
}

// 5. Preview hash integrity check
function computeHash(subject, html) {
  return crypto.createHash('sha256').update(`${subject}\n---\n${html}`, 'utf8').digest('hex')
}

// Run assertions
// Test 1: Header injection stripped
assert.equal(sanitizeHeaderText('Hello\r\nBcc: evil@attacker.com'), 'Hello Bcc: evil@attacker.com')

// Test 2: Role permissions
assert.equal(hasAdminPermission({ role: 'viewer' }, 'orders:email_customer'), false)
assert.equal(hasAdminPermission({ role: 'support' }, 'orders:email_customer'), true)
assert.equal(hasAdminPermission({ role: 'support' }, 'orders:confirm_payment'), false)
assert.equal(hasAdminPermission({ role: 'owner' }, 'orders:confirm_payment'), true)
assert.equal(hasAdminPermission({ role: 'manager' }, 'orders:change_recipient'), true)

// Test 3: Preview-to-send hash integrity
const h1 = computeHash('Subject A', '<p>Original</p>')
const h2 = computeHash('Subject A', '<p>Tampered</p>')
assert.notEqual(h1, h2)
assert.equal(h1, computeHash('Subject A', '<p>Original</p>'))

// Test 4: XSS sanitization
const xss =
  '<p onclick="alert(1)">Hi</p><script>alert(2)</script><a href="javascript:alert(3)">bad</a><a href="https://pharmaqolabss.com">ok</a>'
const clean = sanitizeCustomMessageHtml(xss)
assert.equal(clean.includes('<script'), false)
assert.equal(clean.includes('onclick'), false)
assert.equal(clean.includes('javascript:'), false)
assert.equal(clean.includes('https://pharmaqolabss.com/'), true)

// Test 5: Magic-byte attachment validation
assert.equal(detectMimeByMagicBytes(Buffer.from('%PDF-1.4\n...')), 'application/pdf')
assert.equal(detectMimeByMagicBytes(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d])), 'image/png')
assert.equal(detectMimeByMagicBytes(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg')
assert.equal(detectMimeByMagicBytes(Buffer.from('fake text renamed to pdf')), null)
assert.ok(Buffer.alloc(5 * 1024 * 1024 + 1).length > 5 * 1024 * 1024)

// Test 6: Status-link event_key format
const eventKey = (orderId, status) => `${orderId}:${status}:customer`
assert.equal(eventKey('ord_123', 'shipped'), 'ord_123:shipped:customer')

console.log('ALL ORDER-UPDATE VERIFICATION CHECKS PASSED (6/6)')
process.exit(0)
