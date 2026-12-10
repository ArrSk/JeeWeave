import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { link, mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { jsonRequest, readJson, sameOriginPost, sendJson } from './http-json.mjs'

const derivePassword = promisify(scrypt)
const emailPattern = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

async function readCredentials(req) {
  const { email, password } = await readJson(req, 2048) || {}
  if (typeof email !== 'string' || typeof password !== 'string') return null
  const normalized = email.trim().toLowerCase()
  if (normalized.length > 120 || !emailPattern.test(normalized) || password.length < 8 || password.length > 128) return null
  return { email: normalized, password }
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
  let authenticating = 0
  return async (req, res, origin, action) => {
    const respond = (status, body) => sendJson(res, status, body)
    if (!sameOriginPost(req, origin) || !jsonRequest(req)) {
      return respond(403, { error: '请从几微工作台使用账户。' })
    }
    if (authenticating >= 4) return respond(429, { error: '账户请求较多，请稍后重试。' })
    authenticating++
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
        const welcomeDate = new Date().toISOString().slice(0, 10)
        try {
          await saveAccount(directory, filename, { salt, digest: digest.toString('hex'), welcomeDate, welcomeClaimRequired: true })
        } catch (error) {
          if (error.code === 'EEXIST') return respond(409, { error: '此邮箱已注册，请登录。' })
          throw error
        }
        const userId = 'jw_' + salt
        return respond(201, startSession({ email, userId, developer: false, welcomeDate, welcomeClaimRequired: true }))
      }
      let valid
      let userId = 'jw_developer'
      let welcomeDate
      let welcomeClaimRequired
      if (developer) {
        const digest = developerAccount.salt
          ? await derivePassword(password, developerAccount.salt, 32)
          : createHash('sha256').update(password).digest()
        valid = timingSafeEqual(digest, developerAccount.digest)
      } else {
        const account = await readFile(filename, 'utf8').then(JSON.parse).catch(error => {
          if (error.code !== 'ENOENT') throw error
          return null
        })
        const digest = await derivePassword(password, account?.salt || 'missing-local-account', 32)
        valid = account && timingSafeEqual(digest, Buffer.from(account.digest, 'hex'))
        if (valid) {
          userId = 'jw_' + account.salt
          welcomeDate = account.welcomeDate
          welcomeClaimRequired = account.welcomeClaimRequired
        }
      }
      if (!valid) return respond(401, { error: '邮箱或密码不正确。' })
      return respond(200, startSession({ email, userId, developer, welcomeDate, welcomeClaimRequired }))
    } catch {
      if (!res.destroyed) respond(500, { error: '暂时无法读取或保存账户，请重试。' })
    } finally {
      authenticating--
    }
  }
}
