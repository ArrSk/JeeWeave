export function sameOriginPost(req, origin) {
  return req.method === 'POST' && req.headers.host === new URL(origin).host && req.headers.origin === origin
}

export function jsonRequest(req) {
  return /^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')
}

export function readJson(req, limit) {
  return new Promise(resolve => {
    let size = 0
    const chunks = []
    req.on('data', chunk => {
      if (size > limit) return
      size += chunk.length
      if (size > limit) {
        chunks.length = 0
        resolve(null)
      } else chunks.push(chunk)
    })
    req.once('end', () => {
      if (size > limit) return
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))) }
      catch { resolve(null) }
    })
    req.once('error', () => resolve(null))
    req.once('aborted', () => resolve(null))
  })
}

export function sendJson(res, status, data) {
  if (res.destroyed) return
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(JSON.stringify(data))
}
