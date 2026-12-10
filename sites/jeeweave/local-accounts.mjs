import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { link, mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'

const derivePassword = promisify(scrypt)
const emailPattern = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

async function readCredentials(req) {
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > 2048) return null
    chunks.push(chunk)
  }
  try {
    const { email, password } = JSON.parse(Buffer.concat(chunks).toString('utf8')) || {}
    if (typeof email !== 'string' || typeof password !== 'string') return null
    const normalized = email.trim().toLowerCase()
    if (normalized.length > 120 || !emailPattern.test(normalized) || password.length < 8 || password.length > 128) return null
    return { email: normalized, password }
  } catch {
    return null
  }
}

async function saveAccount(directory, filename, account) {
  await mkdir(directory, { recursive: true })
  const temporary = filename + '.' + randomBytes(12).toString('hex')
  try {
    await writeFile(temporary, JSON.stringify(account), { mode: 0o600, flag: 'wx' })
    await link(temporary, filename)
  } finally {
    await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error })
  }
}

export function localAccounts(directory, developerAccount, startSession) {
  return async (req, res, port, action) => {
    const respond = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(body))
    }
    const host = '127.0.0.1:' + port
    if (req.method !== 'POST' || req.headers.host !== host || req.headers.origin !== 'http://' + host ||
        req.headers['content-type'] !== 'application/json') {
      return respond(403, { error: '请在本机预览中使用账户。' })
    }
    try {
      const credentials = await readCredentials(req)
      if (!credentials) return respond(400, { error: '请输入有效邮箱和 8–128 位密码。' })
      const { email, password } = credentials
      const developer = developerAccount?.email === email
      const filename = path.join(directory, createHash('sha256').update(email).digest('hex') + '.json')
      if (action === 'register') {
        if (developer) return respond(409, { error: '此邮箱已注册，请登录。' })
        const salt = randomBytes(16).toString('hex')
        const digest = await derivePassword(password, salt, 32)
        try {
          await saveAccount(directory, filename, { salt, digest: digest.toString('hex') })
        } catch (error) {
          if (error.code === 'EEXIST') return respond(409, { error: '此邮箱已注册，请登录。' })
          throw error
        }
        const userId = 'jw_' + salt
        return respond(201, startSession({ email, userId, developer: false }))
      }
      let valid
      let userId = 'jw_developer'
      if (developer) {
        const digest = createHash('sha256').update(password).digest()
        valid = timingSafeEqual(digest, developerAccount.digest)
      } else {
        const account = await readFile(filename, 'utf8').then(JSON.parse).catch(error => {
          if (error.code !== 'ENOENT') throw error
          return null
        })
        const digest = await derivePassword(password, account?.salt || 'missing-local-account', 32)
        valid = account && timingSafeEqual(digest, Buffer.from(account.digest, 'hex'))
        if (valid) userId = 'jw_' + account.salt
      }
      if (!valid) return respond(401, { error: '邮箱或密码不正确。' })
      return respond(200, startSession({ email, userId, developer }))
    } catch {
      if (!res.destroyed) respond(500, { error: '本机无法读取或保存账户，请重试。' })
    }
  }
}
