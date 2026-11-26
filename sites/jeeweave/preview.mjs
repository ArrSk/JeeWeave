/**
 * 参赛网页本地预览服务器（零依赖）。
 *
 * 只用于本机肉眼检查 sites/jeeweave/dist 的静态构建产物：
 * 用 file:// 打开会因 CSP 与相对路径问题看不到真实效果，所以走 HTTP。
 *
 * 用法： node sites/jeeweave/preview.cjs [端口]
 *       默认 8788，根目录 sites/jeeweave/dist
 */
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const PORT = Number(process.argv[2] || 8788)
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'dist')

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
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
  if (!path.resolve(target).startsWith(path.resolve(ROOT))) return null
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

const server = createServer(async (req, res) => {
  const file = await resolveFile(req.url || '/')
  if (!file) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('404 ' + (req.url || '/'))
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
})

server.listen(PORT, '127.0.0.1', () => {
  console.log('preview: http://127.0.0.1:' + PORT + '/')
  console.log('root:    ' + ROOT)
})