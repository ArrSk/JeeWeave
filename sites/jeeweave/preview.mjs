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
import { pipeline } from 'node:stream/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'dist')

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

export function startPreview(port = 8788) {
  const server = createServer(serveFile)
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
