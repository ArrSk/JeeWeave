/**
 * 参赛网页本地预览服务器（零依赖）。
 *
 * 只用于本机肉眼检查 sites/jeeweave/dist 的静态构建产物：
 * 用 file:// 打开会因 CSP 与相对路径问题看不到真实效果，所以走 HTTP。
 *
 * 用法： node sites/jeeweave/preview.mjs [端口]
 *       默认 8788，根目录 sites/jeeweave/dist
 */
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { localAccounts } from './local-accounts.mjs'
import { randomBytes } from 'node:crypto'
import { createWatchaPay } from './watcha-pay.mjs'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'dist')
const INTERNAL_CONFIG = new URL('./internal-account.local', import.meta.url)

const ACCOUNTS_DIRECTORY = fileURLToPath(new URL('./accounts.local/', import.meta.url))
const WATCHA_SANDBOX_CONFIG = new URL('./watcha-sandbox.local', import.meta.url)
const MODEL_ENDPOINTS = new Map([
  ['deepseek', 'https://api.deepseek.com/chat/completions'],
  ['openai', 'https://api.openai.com/v1/chat/completions'],
])

async function relayModel(req, res, port) {
  const origin = 'http://127.0.0.1:' + port
  const respond = (status, body) => {
    if (res.destroyed) return
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(JSON.stringify(body))
  }
  if (req.method !== 'POST' || req.headers.host !== '127.0.0.1:' + port || req.headers.origin !== origin) {
    return respond(403, { error: '仅接受本机预览页面的模型请求。' })
  }
  const key = req.headers.authorization
  if (typeof key !== 'string' || !/^Bearer [!-~]{1,512}$/.test(key)) return respond(401, { error: '请填写此模型的 API Key。' })
  const controller = new AbortController()
  res.once('close', () => controller.abort())
  let input
  try {
    let length = 0
    const chunks = []
    for await (const chunk of req) {
      length += chunk.length
      if (length > 60_000) return respond(413, { error: '模型请求过长。' })
      chunks.push(chunk)
    }
    input = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    return respond(400, { error: '模型请求格式无效。' })
  }
  const endpoint = MODEL_ENDPOINTS.get(input?.provider)
  if (!endpoint || typeof input.model !== 'string' || !/^[\w.:/-]{1,100}$/.test(input.model) ||
      !Array.isArray(input.messages) || input.messages.length !== 2 || input.messages.some((entry, i) =>
        entry?.role !== ['system', 'user'][i] || typeof entry.content !== 'string' || entry.content.length > 15_000)) {
    return respond(400, { error: '模型服务、模型 ID 或输入格式无效。' })
  }
  try {
    const options = input.provider === 'openai' ? { max_completion_tokens: 2400 } : { max_tokens: 2400, thinking: { type: 'disabled' } }
    const upstream = await fetch(endpoint, {
      method: 'POST', redirect: 'error', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(50_000)]),
      headers: { Authorization: key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: input.model, messages: input.messages, stream: false, ...options }),
    })
    const errors = { 401: 'API Key 无效或已过期。', 403: '当前 Key 没有该模型的权限。', 404: '模型不存在或当前 Key 无权访问。', 429: '请求受限，请检查 API 额度或稍后重试。' }
    if (!upstream.ok) {
      await upstream.body?.cancel()
      return respond(upstream.status, { error: errors[upstream.status] || '模型服务拒绝了请求，请确认模型 ID 和额度。' })
    }
    const content = (await upstream.json()).choices?.[0]?.message?.content
    if (typeof content !== 'string' || !content.trim()) return respond(502, { error: '模型没有返回可用的草稿。' })
    return respond(200, { content: content.slice(0, 8000) })
  } catch {
    return respond(502, { error: '连接模型服务失败或超时，请稍后重试。' })
  }
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.pdf': 'application/pdf',
}

async function resolveFile(urlPath) {
  const clean = decodeURIComponent(urlPath.split('?')[0].split('#')[0])
  const target = path.join(ROOT, clean)
  // 防目录穿越：解析后必须仍在 ROOT 内
  const relative = path.relative(ROOT, target)
  if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) return null
  try {
    const info = await stat(target)
    if (info.isDirectory()) {
      const index = path.join(target, 'index.html')
      const idxInfo = await stat(index)
      return idxInfo.isFile() ? index : null
    }
    return info.isFile() ? target : null
  } catch {
    return null
  }
}

function serveFile(req, res) {
  return sendFile(req, res).catch((error) => {
    if (['ERR_STREAM_PREMATURE_CLOSE', 'ECONNRESET'].includes(error.code)) return
    console.error(error.message)
    if (!res.headersSent) res.writeHead(500)
    res.end()
  })
}

async function sendFile(req, res) {
  const file = await resolveFile(req.url || '/')
  if (!file) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('404 ' + (req.url || '/'))
    return
  }
  if (path.extname(file) === '.onnx') {
    const { size } = await stat(file)
    res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': size,
      'cache-control': 'public, max-age=31536000, immutable' })
    await pipeline(createReadStream(file), res)
    return
  }
  const body = await readFile(file)
  const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream'
  res.writeHead(200, {
    'content-type': type,
    'cache-control': 'no-store',
    'service-worker-allowed': '/',
  })
  res.end(body)
}

async function watchaSandboxOptions() {
  let config
  try {
    config = JSON.parse(await readFile(WATCHA_SANDBOX_CONFIG, 'utf8'))
    if (!config || typeof config !== 'object' || Array.isArray(config)) throw Error('Invalid configuration')
  } catch (error) {
    if (error.code !== 'ENOENT') throw Error('无法读取爱猹收沙箱配置，请检查 watcha-sandbox.local 的 JSON 格式。')
    config = {}
  }
  if (config.environment && config.environment !== 'sandbox') {
    throw Error('本机预览仅支持爱猹收沙箱配置。')
  }
  const entitlementId = config.entitlementId || process.env.JEEWEAVE_WATCHA_SANDBOX_ENTITLEMENT_ID
  const environmentKey = process.env.JEEWEAVE_WATCHA_SANDBOX_KEY
  const keyMatches = !process.env.JEEWEAVE_WATCHA_SANDBOX_ENTITLEMENT_ID ||
    process.env.JEEWEAVE_WATCHA_SANDBOX_ENTITLEMENT_ID === entitlementId
  return {
    key: config.key || (keyMatches ? environmentKey : undefined),
    entitlementId,
    plans: config.plans,
    modelKey: config.modelKey || process.env.JEEWEAVE_MEMBER_DEEPSEEK_KEY,
    directory: fileURLToPath(new URL('./watcha-operations.local/', import.meta.url)),
  }
}

export async function startPreview(port = 8788, account, accountsDirectory = ACCOUNTS_DIRECTORY, watchaOptions) {
  if (account === undefined) {
    const config = await readFile(INTERNAL_CONFIG, 'utf8').catch(error => {
      if (error.code !== 'ENOENT') throw error
      return '{}'
    })
    const { email, passwordHash } = JSON.parse(config)
    if (typeof email === 'string' && /^[a-f0-9]{64}$/.test(passwordHash)) {
      account = { email, digest: Buffer.from(passwordHash, 'hex') }
    }
  }
  const sessions = new Map()
  const accountRequest = localAccounts(accountsDirectory, account, identity => {
    const now = Date.now()
    for (const [token, session] of sessions) {
      if (session.expires <= now) sessions.delete(token)
    }
    const token = randomBytes(32).toString('base64url')
    const session = { ...identity, expires: now + 8 * 60 * 60 * 1000 }
    sessions.set(token, session)
    return { ...session, session: token }
  })
  const watcha = createWatchaPay(watchaOptions || await watchaSandboxOptions())
  const server = createServer((req, res) => {
    if (req.url === '/__jeeweave/accounts/login') return accountRequest(req, res, server.address().port, 'login')
    if (req.url === '/__jeeweave/accounts/register') return accountRequest(req, res, server.address().port, 'register')
    const token = /^Bearer ([\w-]{43})$/.exec(req.headers.authorization || '')?.[1]
    if (req.url === '/__jeeweave/accounts/session') {
      const host = '127.0.0.1:' + server.address().port
      const session = sessions.get(token)
      const valid = req.method === 'POST' && req.headers.host === host && req.headers.origin === 'http://' + host
      const active = valid && session?.expires > Date.now()
      res.writeHead(active ? 200 : valid ? 401 : 403, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      return res.end(JSON.stringify(active ? { ...session, session: token } : { error: '请重新登录。' }))
    }
    if (req.url === '/__jeeweave/accounts/logout') {
      const host = '127.0.0.1:' + server.address().port
      const valid = req.method === 'POST' && req.headers.host === host && req.headers.origin === 'http://' + host
      if (valid) sessions.delete(token)
      res.writeHead(valid ? 204 : 403, { 'Cache-Control': 'no-store' })
      return res.end()
    }
    const watchaAction = /^\/__jeeweave\/watcha\/(access|draft|plans)$/.exec(req.url)?.[1]
    if (watchaAction) {
      const session = sessions.get(token)
      const userId = session?.expires > Date.now() ? session.userId : null
      return watcha(req, res, server.address().port, userId, watchaAction)
    }
    if (req.url === '/__jeeweave/model') return relayModel(req, res, server.address().port)
    return serveFile(req, res)
  })
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => {
      server.removeListener('error', reject)
      resolve(server)
    })
  })
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const server = await startPreview(Number(process.argv[2] ?? 8788))
  console.log('preview: http://127.0.0.1:' + server.address().port + '/')
  console.log('root:    ' + ROOT)
}
