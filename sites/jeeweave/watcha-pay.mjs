import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import assistantPlan from './workbench/js/assistant-plan.js'

const WATCHA = 'https://pay.watcha.cn'
const DEEPSEEK = 'https://api.deepseek.com/chat/completions'
const purchaseUrls = value => {
  try {
    const url = new URL(value)
    if (url.username || url.password) return ''
    if (url.protocol === 'https:' || (url.protocol === 'alipays:' && url.hostname === 'platformapi' && url.pathname === '/startapp')) {
      return url.href
    }
  } catch { /* 无有效购买链接 */ }
  return ''
}
const hash = value => createHash('sha256').update(value).digest('hex')
const allowance = data => data?.entitlement?.type === 'quota' &&
  Number.isSafeInteger(data.entitlement.remaining) && data.entitlement.remaining >= 0
const result = (status, body) => ({ status, body })
const planCalls = { enhanced: 200, standard: 60 }

const readRecord = filename => readFile(filename, 'utf8').then(JSON.parse).catch(error => {
  if (error.code !== 'ENOENT') throw error
  return null
})

async function readOperation(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 48_000) return null
    chunks.push(chunk)
  }
  try {
    const { operation, text, mode } = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (typeof operation !== 'string' || !/^[0-9a-f-]{36}$/i.test(operation) || typeof text !== 'string' ||
        !text.trim() || !['draft', 'rewrite', 'commands'].includes(mode) ||
        text.length > (mode === 'commands' ? 15_000 : 1000)) return null
    const context = mode === 'commands' ? JSON.parse(text) : undefined
    if (context && (typeof context.text !== 'string' || !context.text.trim() || context.text.length > 1000 ||
        !Array.isArray(context.commands) || context.commands.length > 100 ||
        context.commands.some(entry => typeof entry?.name !== 'string' || !Array.isArray(entry.args)))) return null
    if (mode === 'commands' && !context) return null
    return { operation, text: text.trim(), mode, context }
  } catch { return null }
}

async function persist(filename, data) {
  await mkdir(path.dirname(filename), { recursive: true })
  const temporary = filename + '.' + randomUUID()
  try {
    await writeFile(temporary, JSON.stringify(data), { mode: 0o600, flag: 'wx' })
    await rename(temporary, filename)
  } finally {
    await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error })
  }
}

export function createWatchaPay({ key, entitlementId, plans, modelKey, model = 'deepseek-flash', directory, request = fetch }) {
  const running = new Map()
  const periodWrites = new Map()
  const configuredPlans = Object.entries(planCalls)
    .filter(([tier]) => /^ent_[\w-]+$/.test(plans?.[tier]?.entitlementId || ''))
  const configured = Boolean(key && /^ent_[\w-]+$/.test(entitlementId || ''))
  const failure = result(502, { error: '爱猹收暂未确认权益，请稍后重试。', retry: true })
  const short = result(409, { error: 'AI 整理次数不足，请购买后重试。', retry: false })
  async function post(url, token, body, timeout) {
    const response = await request(url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeout),
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    return { ok: response.ok, status: response.status, data: await response.json().catch(() => null) }
  }

  async function access(userId) {
    const response = await post(WATCHA + '/v1/entitlements/access', key, { entitlement_id: entitlementId, user_id: userId }, 7000)
    const data = response.data
    if (!response.ok || !allowance(data)) return failure
    const suspended = data.access === 'unavailable' && data.reason?.code === 'purchasing_suspended'
    if (!suspended && !['granted', 'purchase_required'].includes(data.access)) return failure
    return result(200, {
      remaining: data.entitlement.remaining,
      purchaseUrl: suspended ? '' : purchaseUrls(data.purchase?.url),
      modelReady: Boolean(modelKey),
    })
  }

  async function planOffer(userId, tier, limit) {
    const planId = plans[tier].entitlementId
    const response = await post(WATCHA + '/v1/entitlements/access', key, { entitlement_id: planId, user_id: userId }, 7000)
    const data = response.data
    if (!response.ok) throw Error('会员权益查询失败')
    if (data?.access === 'unavailable' && data.reason?.code === 'purchasing_suspended') return { tier }
    if (data?.entitlement?.type !== 'duration') throw Error('会员商品类型不匹配')
    if (data.access === 'purchase_required') return { tier, purchaseUrl: purchaseUrls(data.purchase?.url) }
    const { starts_at: startsAt, expires_at: expiresAt } = data.entitlement
    if (data.access !== 'granted' || !Number.isSafeInteger(startsAt) || !Number.isSafeInteger(expiresAt) || expiresAt <= startsAt) {
      throw Error('会员期限不可用')
    }
    const now = Date.now() / 1000
    if (now < startsAt || now >= expiresAt) return { tier }
    return { tier, limit, startsAt, expiresAt, period: hash(userId + ':' + planId + ':' + startsAt) }
  }

  function periodFile(period) {
    return path.join(directory, 'membership', period + '.json')
  }

  async function membership(userId) {
    const offers = await Promise.all(configuredPlans.map(([tier, limit]) => planOffer(userId, tier, limit)))
    const active = offers.find(offer => offer.period)
    if (!active) return { offers, active: null }
    const consumed = await readRecord(periodFile(active.period)) || []
    return { offers, active: { ...active, remaining: Math.max(0, active.limit - consumed.length) } }
  }

  function chargeMember(userId, member, operation, content) {
    const previous = periodWrites.get(member.period) || Promise.resolve()
    const pending = previous.catch(() => {}).then(async () => {
      const filename = periodFile(member.period)
      const consumed = await readRecord(filename) || []
      const receipt = remaining => result(200, { content, memberRemaining: remaining, memberTier: member.tier })
      if (consumed.includes(operation)) return receipt(Math.max(0, member.limit - consumed.length))
      const verified = await planOffer(userId, member.tier, member.limit)
      if (verified.period !== member.period || consumed.length >= member.limit) {
        return result(409, { error: '本期会员已到期或次数已用完，请刷新权益后重试。', retry: false })
      }
      await persist(filename, [...consumed, operation])
      return receipt(member.limit - consumed.length - 1)
    }).finally(() => {
      if (periodWrites.get(member.period) === pending) periodWrites.delete(member.period)
    })
    periodWrites.set(member.period, pending)
    return pending
  }

  async function generate(userId, operation, fingerprint, filename, input) {
    let saved = await readRecord(filename)
    if (saved && saved.fingerprint !== fingerprint) return result(409, { error: '这次整理的内容已变，请重新提交。', retry: false })
    if (saved?.result) return saved.result
    if (!saved) {
      const { active } = await membership(userId)
      const member = active?.remaining ? active : null
      if (!member) {
        const available = await access(userId)
        if (available.status !== 200) return available
        if (!available.body.remaining) return short
      }
      const instructions = input.mode === 'rewrite'
        ? '改写一条待办标题，保留原意。'
        : '从原文提取最多六条待办，保留原文提供的日期时间，不补写未知信息。'
      const draft = await post(DEEPSEEK, modelKey, {
        model, thinking: { type: 'disabled' }, max_tokens: input.context ? 2400 : 1024, response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: input.context ? assistantPlan.instructions :
            instructions + '仅输出 JSON 对象，键 lines 的值为非空字符串数组。没有可整理的事项则返回空数组。' },
          { role: 'user', content: input.text },
        ],
      }, 35000)
      const choice = draft.data?.choices?.[0]
      let content
      try {
        if (input.context) content = JSON.stringify(assistantPlan.parse(choice?.message?.content, input.context.commands))
        else {
          const lines = JSON.parse(choice?.message?.content).lines
          if (Array.isArray(lines) && lines.length && lines.length <= (input.mode === 'rewrite' ? 1 : 6) &&
              lines.every(line => typeof line === 'string' && line.trim() && line.length <= 320)) {
            content = JSON.stringify(lines.map(line => line.trim()))
          }
        }
      } catch { /* 无可用草稿 */ }
      if (!draft.ok || choice?.finish_reason !== 'stop' || !content) {
        return result(502, { error: '模型未返回有效草稿，未扣减次数。', retry: false })
      }
      if (input.context && JSON.parse(content).kind === 'question') {
        const clarification = result(200, { content })
        await persist(filename, { fingerprint, result: clarification })
        return clarification
      }
      saved = { fingerprint, content, member }
      await persist(filename, saved)
    }

    if (saved.member) {
      const completed = await chargeMember(userId, saved.member, operation, saved.content)
      await persist(filename, { fingerprint, result: completed })
      return completed
    }
    const payment = await post(WATCHA + '/v1/entitlements/consume', key, {
      entitlement_id: entitlementId, user_id: userId, amount: 1, idempotency_key: operation,
    }, 7000)
    let completed
    if (payment.status === 409 && payment.data?.error?.code === 'insufficient_quota') completed = short
    else if (payment.ok && payment.data?.consumed === 1 && allowance(payment.data)) {
      completed = result(200, { content: saved.content, remaining: payment.data.entitlement.remaining })
    } else return failure
    await persist(filename, { fingerprint, result: completed })
    return completed
  }

  return async function handleWatcha(req, res, port, userId, action) {
    const host = '127.0.0.1:' + port
    let response
    if (req.method !== 'POST' || req.headers.host !== host || req.headers.origin !== 'http://' + host ||
        req.headers['content-type'] !== 'application/json') response = result(403, { error: '请在当前本机预览使用。' })
    else if (!userId) response = result(401, { error: '请先登录几微账户。' })
    else if (!configured) response = result(503, { error: '爱猹收沙箱尚未配置。' })
    else if (action === 'draft' && !modelKey) response = result(503, { error: '服务端模型尚未配置。' })
    else {
      try {
        if (action === 'access') response = await access(userId)
        else if (action === 'plans') {
          const { offers, active } = await membership(userId)
          response = result(200, {
            offers: Object.fromEntries(offers.map(offer => [offer.tier, !active && offer.purchaseUrl || ''])),
            active: active && { tier: active.tier, startsAt: active.startsAt, expiresAt: active.expiresAt, remaining: active.remaining },
            modelReady: Boolean(modelKey),
          })
        }
        else {
          const input = await readOperation(req)
          if (!input) response = result(400, { error: '请提供有效的待整理文字。', retry: false })
          else {
            const operation = hash(userId + ':' + entitlementId + ':' + input.operation)
            const fingerprint = hash(input.mode + ':' + input.text)
            const existing = running.get(operation)
            if (existing && existing.fingerprint !== fingerprint) {
              response = result(409, { error: '这次整理的内容已变，请重新提交。', retry: false })
            } else {
              const pending = existing?.pending || generate(userId, operation, fingerprint, path.join(directory, operation + '.json'), input)
                .finally(() => running.delete(operation))
              if (!existing) running.set(operation, { fingerprint, pending })
              response = await pending
            }
          }
        }
      } catch { response = failure }
    }
    if (res.destroyed) return
    res.writeHead(response.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(response.body))
  }
}
