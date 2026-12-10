// Same-origin business handler for the public web build.
//
// The browser never holds an API key: assistant requests are rebuilt here from
// the validated text, catalog and context, then forwarded to the model with the
// site Secret. Web capture fetches run here so the browser is not blocked by CORS.
import { intentRequest, normalizeDraft, parseDraftContent, fallbackDraft } from './vendor/assistant-core.mjs'
import { collectPublicPage } from './collector.mjs'

const MAX_REQUEST = 256 * 1024
const MAX_MODEL_RESPONSE = 128 * 1024
const MODEL_ENDPOINT = 'https://api.deepseek.com/chat/completions'
const DEFAULT_MODEL = 'deepseek-chat'
const ASSISTANT_LIMIT = { count: 20, windowMs: 10 * 60 * 1000 }
const CAPTURE_LIMIT = { count: 20, windowMs: 10 * 60 * 1000 }

const json = (value, status = 200) => new Response(JSON.stringify(value), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
})

function readPayload (request) {
  return (async () => {
    const length = Number(request.headers.get('content-length') || 0)
    if (Number.isFinite(length) && length > MAX_REQUEST) throw new Error('请求内容过大。')
    const text = await request.text()
    if (text.length > MAX_REQUEST) throw new Error('请求内容过大。')
    let value
    try { value = JSON.parse(text) } catch { throw new Error('请求格式无效。') }
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('请求格式无效。')
    return value
  })()
}

async function readModelText (response) {
  const reader = response.body?.getReader()
  if (!reader) {
    const text = await response.text()
    if (text.length > MAX_MODEL_RESPONSE) throw new Error('模型响应过大。')
    return text
  }
  const decoder = new TextDecoder()
  let text = '', size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_MODEL_RESPONSE) {
        await reader.cancel()
        throw new Error('模型响应过大。')
      }
      text += decoder.decode(value, { stream: true })
    }
    text += decoder.decode()
  } finally { reader.releaseLock() }
  return text
}

export function createHandler ({ env = name => Deno.env.get(name), fetcher = (...args) => fetch(...args), now = () => Date.now() } = {}) {
  const buckets = new Map()
  const allow = (key, { count, windowMs }) => {
    const at = now()
    const recent = (buckets.get(key) || []).filter(time => at - time < windowMs)
    if (recent.length >= count) { buckets.set(key, recent); return false }
    recent.push(at)
    buckets.set(key, recent)
    if (buckets.size > 4000) for (const [name, times] of buckets) if (!times.some(time => at - time < 60 * 60 * 1000)) buckets.delete(name)
    return true
  }
  const clientKey = request => {
    const header = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || ''
    return header.split(',')[0].trim().slice(0, 64) || 'anonymous'
  }

  async function assistant (body) {
    const text = typeof body.text === 'string' ? body.text : ''
    if (!text.trim()) return { ok: false, message: '先输入文字描述。' }
    if (text.length > 4000) return { ok: false, message: '请将本次输入控制在4000字以内。' }
    if (body.image) return { ok: false, message: '网页版暂不支持图片识别，请用文字描述。' }
    const secret = String(env('DEEPSEEK_API_KEY') || '').trim()
    if (!secret) return { ok: false, code: 'service_not_configured', message: '站点尚未配置 AI 服务密钥，请使用本地草稿或稍后再试。' }
    const catalog = Array.isArray(body.catalog)
      ? body.catalog.filter(item => item && typeof item.name === 'string').slice(0, 120)
      : []
    const context = Array.isArray(body.context) ? body.context.slice(0, 40) : []
    if (JSON.stringify(context).length > 12000) return { ok: false, message: '相关资料过多，请简化后重试。' }
    const model = String(env('DEEPSEEK_MODEL') || '').trim() || DEFAULT_MODEL
    const signal = AbortSignal.timeout(60000)
    const request = async payload => {
      const response = await fetcher(MODEL_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${secret}` },
        body: JSON.stringify(payload),
        redirect: 'error',
        signal,
      })
      if (!response.ok) {
        console.error('assistant upstream status', response.status)
        throw new Error('AI 服务暂时不可用，请稍后再试。')
      }
      let reply
      try { reply = JSON.parse(await readModelText(response)) } catch (error) {
        if (error?.message === '模型响应过大。') throw error
        throw new Error('AI 服务返回格式异常，请稍后再试。')
      }
      const choice = reply?.choices?.[0]
      if (!choice?.message) throw new Error('AI 服务没有返回内容，请稍后再试。')
      return {
        content: choice.message.content || '',
        finish: choice.finish_reason,
        tokens: typeof reply.usage?.total_tokens === 'number' ? reply.usage.total_tokens : null,
      }
    }

    const bodyText = intentRequest(text, '', new Date(), catalog, context)
    const payload = { ...bodyText, model, stream: false }
    let reply = await request(payload)
    let intent = null, problem = '', repaired = false, tokens = 0, usageKnown = true
    const addTokens = value => {
      if (typeof value === 'number') tokens += value
      else usageKnown = false
    }
    addTokens(reply.tokens)
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        if (reply.finish !== 'stop') throw new Error(reply.finish === 'length' ? '模型回复达到输出长度上限' : '模型回复未正常完成')
        intent = normalizeDraft(parseDraftContent(reply.content), text, now(), catalog)
        break
      } catch (error) { problem = String(error?.message || error).slice(0, 240) }
      if (attempt === 0) {
        repaired = true
        reply = await request({
          ...payload,
          max_tokens: 3072,
          messages: [...payload.messages,
            { role: 'assistant', content: reply.content.slice(0, 16000) },
            { role: 'user', content: '程序校验未通过：' + problem + '。请仅修复返回格式，保持原需求、已知编号和关联目标不变。使用系统定义的draft/steps，公共命令必须action=call、name为目录名、args为数组；只能使用已注册命令。不要把原需求改写成笔记，不增加额外事项。只输出完整JSON。' }],
        })
        addTokens(reply.tokens)
      }
    }
    let notice = ''
    if (!intent) {
      intent = fallbackDraft(text)
      notice = '草稿校验未通过：' + problem + '。原输入已保留，未执行任何操作。'
    } else if (repaired) notice = '已自动修正模型返回格式，请核对草稿后确认。'
    return { ok: true, intent, notice, model, repaired, tokens: usageKnown ? tokens : null }
  }

  return async function handler (request) {
    if (request.method === 'GET') return json({ ok: true, service: 'jeeweave-web' })
    if (request.method !== 'POST') return json({ ok: false, message: '仅支持 POST 请求。' }, 405)
    let body
    try { body = await readPayload(request) } catch (error) { return json({ ok: false, message: error.message }, error.message.includes('过大') ? 413 : 400) }
    const key = clientKey(request)
    try {
      if (body.action === 'assistant') {
        if (!allow('assistant:' + key, ASSISTANT_LIMIT)) return json({ ok: false, message: '请求太频繁，请稍后再试。' }, 429)
        return json(await assistant(body))
      }
      if (body.action === 'collect') {
        if (!allow('collect:' + key, CAPTURE_LIMIT)) return json({ ok: false, message: '抓取太频繁，请稍后再试。' }, 429)
        return json(await collectPublicPage(String(body.url || ''), { fetcher }))
      }
      return json({ ok: false, message: '不支持的服务操作。' }, 400)
    } catch (error) {
      console.error('web function failure', error?.message || error)
      return json({ ok: false, message: '服务暂时不可用，请稍后再试。' }, 502)
    }
  }
}
