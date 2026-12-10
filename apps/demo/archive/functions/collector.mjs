// Public-page capture for the browser build. Mirrors desktop/web-collector.cjs,
// with a server-side guard because the fetch runs from the site function.
const MAX_BYTES = 2 * 1024 * 1024
const MAX_REDIRECTS = 4
const ALLOWED_PORTS = new Set(['', '80', '443'])

function stripHtml (value) {
  return String(value || '').replace(/<[^>]+>/g, ' ')
    .replace(/&#(x[0-9a-f]+|\d+);/gi, (_, code) => {
      const point = code[0].toLowerCase() === 'x' ? parseInt(code.slice(1), 16) : Number(code)
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : ' '
    })
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#39;/g, "'")
    .replace(/[\t \r]+/g, ' ').trim()
}

export function parsePublicHtml (html, url) {
  const title = stripHtml(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '') || new URL(url).hostname
  const clean = html.replace(/<(script|style|nav|footer|header|aside)\b[^>]*>[\s\S]*?<\/\1>/gi, '\n').replace(/<input\b[^>]*>/gi, '')
  const content = clean.match(/<(?:article|main)\b[^>]*>([\s\S]*?)<\/(?:article|main)>/i)?.[1] || clean.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] || clean
  const text = stripHtml(content.replace(/<\/?(?:p|div|li|h[1-6]|tr|br|section)\b[^>]*>/gi, '\n'))
    .split('\n').map(line => line.trim()).filter(Boolean).join('\n').slice(0, 32000)
  const links = [...content.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)].map(match => {
    try {
      const href = new URL(match[1], url)
      return ['http:', 'https:'].includes(href.protocol) ? { text: stripHtml(match[2]).slice(0, 120), href: href.href } : null
    } catch { return null }
  }).filter(link => link?.text).slice(0, 20)
  return { title, text, links }
}

function privateIpv4 (host) {
  const parts = host.split('.').map(Number)
  if (parts.length !== 4 || parts.some(part => !Number.isInteger(part) || part < 0 || part > 255)) return true
  const [a, b] = parts
  if (a === 0 || a === 10 || a === 127) return true
  if (a === 169 && b === 254) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a === 100 && b >= 64 && b <= 127) return true
  if (a === 192 && b === 0 && parts[2] === 0) return true
  if (a === 198 && (b === 18 || b === 19)) return true
  return a >= 224
}

function privateIpv6 (host) {
  const value = host.toLowerCase()
  if (value === '::' || value === '::1') return true
  if (/^f[cd]/.test(value) || /^fe[89ab]/.test(value)) return true
  const mapped = value.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
  return mapped ? privateIpv4(mapped[1]) : false
}

// Blocks obvious internal targets. DNS answers are not re-resolved here, so this
// is a best-effort guard rather than a complete egress control.
export function assertPublicUrl (value) {
  let url
  try { url = new URL(value) } catch { throw new Error('网页地址必须是 HTTP 或 HTTPS 地址。') }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('网页地址必须是 HTTP 或 HTTPS 地址。')
  if (url.username || url.password) throw new Error('网页地址不能包含账号或密码。')
  if (!ALLOWED_PORTS.has(url.port)) throw new Error('仅支持 80 或 443 端口的公开网页。')
  const host = url.hostname.toLowerCase().replace(/\.$/, '')
  if (!host) throw new Error('网页地址无效。')
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) throw new Error('不能采集本地或内网地址。')
  if (host.startsWith('[') || host.includes(':')) {
    if (privateIpv6(host.replace(/^\[|\]$/g, ''))) throw new Error('不能采集本地或内网地址。')
    return url
  }
  if (!host.includes('.')) throw new Error('请填写完整的公开网页地址。')
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) && privateIpv4(host)) throw new Error('不能采集本地或内网地址。')
  return url
}

async function readCapped (response) {
  const reader = response.body?.getReader()
  if (!reader) {
    const text = await response.text()
    if (text.length > MAX_BYTES) throw new Error('网页内容超过 2 MB，请选择具体文章或通知页面。')
    return text
  }
  const decoder = new TextDecoder()
  let text = '', size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_BYTES) {
        await reader.cancel()
        throw new Error('网页内容超过 2 MB，请选择具体文章或通知页面。')
      }
      text += decoder.decode(value, { stream: true })
    }
    text += decoder.decode()
  } finally { reader.releaseLock() }
  return text
}

export async function collectPublicPage (value, { fetcher = fetch } = {}) {
  let current
  try { current = assertPublicUrl(String(value || '').trim()) } catch (error) { return { ok: false, message: error.message } }
  const signal = AbortSignal.timeout(15000)
  try {
    let response = null
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      response = await fetcher(current.href, {
        redirect: 'manual',
        signal,
        headers: { accept: 'text/html,application/xhtml+xml,text/plain;q=0.9', 'user-agent': 'JeeWeaveCapture/1.0' },
      })
      if (![301, 302, 303, 307, 308].includes(response.status)) break
      const location = response.headers.get('location')
      if (!location) return { ok: false, message: '网页跳转缺少目标地址。' }
      if (hop === MAX_REDIRECTS) return { ok: false, message: '网页跳转次数过多。' }
      try { current = assertPublicUrl(new URL(location, current).href) } catch { return { ok: false, message: '网页跳转到了不可采集的地址。' } }
    }
    if (!response.ok) return { ok: false, message: `网页返回了 ${response.status}。` }
    const type = response.headers.get('content-type') || ''
    if (type && !/html|text\/plain/i.test(type)) return { ok: false, message: '请填写网页地址，当前返回的不是可读取的文本页面。' }
    const html = await readCapped(response)
    const url = current.href
    const parsed = parsePublicHtml(html, url)
    if (!parsed.text) return { ok: false, message: '没有读取到正文，当前仅支持无需登录的静态网页。' }
    return { ok: true, url, ...parsed, capturedAt: new Date().toISOString() }
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') return { ok: false, message: '网页抓取超时，请稍后再试。' }
    if (/2 MB/.test(error?.message || '')) return { ok: false, message: error.message }
    return { ok: false, message: '网页抓取失败，请确认地址可公开访问。' }
  }
}
