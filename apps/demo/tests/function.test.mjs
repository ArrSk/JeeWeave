import test from 'node:test'
import assert from 'node:assert/strict'
import { createHandler } from '../archive/functions/handler.mjs'

const post = (handler, body) => handler(new Request('https://example.test/functions/v1/app', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7' },
  body: JSON.stringify(body),
}))
const payload = async response => response.json()
const env = name => (name === 'DEEPSEEK_API_KEY' ? 'test-secret' : '')

test('健康检查只接受 GET，未知操作被拒绝', async () => {
  const handler = createHandler({ env: () => '' })
  const health = await handler(new Request('https://example.test/functions/v1/app'))
  assert.deepEqual(await payload(health), { ok: true, service: 'jeeweave-web' })
  const unknown = await post(handler, { action: 'shutdown' })
  assert.equal(unknown.status, 400)
  assert.equal((await payload(unknown)).ok, false)
})

test('未配置密钥时明确返回业务错误，不暴露内部信息', async () => {
  const handler = createHandler({ env: () => '', fetcher: async () => { throw new Error('must not call') } })
  const result = await payload(await post(handler, { action: 'assistant', text: '明天交作业', catalog: [], context: [] }))
  assert.equal(result.ok, false)
  assert.equal(result.code, 'service_not_configured')
  assert.doesNotMatch(result.message, /key|secret/i)
})

test('助手把模型输出规范为可执行草稿', async () => {
  const calls = []
  const fetcher = async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body), headers: options.headers })
    return new Response(JSON.stringify({
      choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ steps: [{ action: 'item', title: '取快递' }] }) } }],
      usage: { total_tokens: 18 },
    }), { status: 200 })
  }
  const handler = createHandler({ env, fetcher })
  const result = await payload(await post(handler, { action: 'assistant', text: '明天取快递', catalog: [{ name: 'items.save' }], context: [] }))
  assert.equal(result.ok, true)
  assert.equal(result.intent.steps[0].action, 'item')
  assert.equal(result.tokens, 18)
  assert.equal(calls[0].url, 'https://api.deepseek.com/chat/completions')
  assert.equal(calls[0].headers.authorization, 'Bearer test-secret')
  assert.equal(calls[0].body.stream, false)
  assert.ok(JSON.stringify(calls[0].body.messages).includes('items.save'))
})

test('模型返回残缺格式时重试修复，失败则保留本地笔记草稿', async () => {
  let round = 0
  const fetcher = async () => {
    round++
    const content = round === 1 ? '不是 JSON' : JSON.stringify({ action: 'note', title: '想法' })
    return new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content } }], usage: { total_tokens: 5 } }), { status: 200 })
  }
  const handler = createHandler({ env, fetcher })
  const repaired = await payload(await post(handler, { action: 'assistant', text: '记一笔', catalog: [], context: [] }))
  assert.equal(repaired.ok, true)
  assert.equal(repaired.repaired, true)
  assert.equal(repaired.intent.steps[0].action, 'note')

  const failing = createHandler({ env, fetcher: async () => new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: '还是不行' } }] }), { status: 200 }) })
  const fallback = await payload(await post(failing, { action: 'assistant', text: '记一笔', catalog: [], context: [] }))
  assert.equal(fallback.ok, true)
  assert.equal(fallback.intent.steps[0].action, 'note')
  assert.match(fallback.notice, /校验未通过/)
})

test('网页采集拒绝内网地址与跳转到内网的链接', async () => {
  let fetches = 0
  const fetcher = async () => { fetches++; return new Response('bad', { status: 200 }) }
  const handler = createHandler({ env, fetcher })
  const local = await payload(await post(handler, { action: 'collect', url: 'http://127.0.0.1/' }))
  assert.equal(local.ok, false)
  assert.match(local.message, /内网|本地|端口/)
  const port = await payload(await post(handler, { action: 'collect', url: 'http://example.com:8080/' }))
  assert.equal(port.ok, false)
  const redirectHandler = createHandler({
    env,
    fetcher: async url => {
      fetches++
      return String(url).startsWith('https://example.com/') ? new Response('', { status: 302, headers: { location: 'http://127.0.0.1/internal' } }) : new Response('<p>secret</p>', { status: 200, headers: { 'content-type': 'text/html' } })
    },
  })
  const redirect = await payload(await post(redirectHandler, { action: 'collect', url: 'https://example.com/start' }))
  assert.equal(redirect.ok, false)
  assert.equal(fetches, 1)
})

test('网页采集提取标题、正文与链接，超过频率限制时停止', async () => {
  const fetcher = async () => new Response('<html><head><title>通知</title></head><body><article><h1>选课通知</h1><p>周三前完成选课。</p><a href="/detail">详情</a></article></body></html>', {
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8' },
  })
  const handler = createHandler({ env, fetcher, now: () => Date.parse('2026-11-12T00:00:00Z') })
  const result = await payload(await post(handler, { action: 'collect', url: 'https://example.com/notice' }))
  assert.equal(result.ok, true)
  assert.equal(result.title, '通知')
  assert.match(result.text, /周三前完成选课/)
  assert.equal(result.links[0].href, 'https://example.com/detail')
  assert.equal(result.directory, undefined)
  let limited
  for (let i = 0; i < 21; i++) limited = await post(handler, { action: 'collect', url: 'https://example.com/notice' })
  assert.equal(limited.status, 429)
  assert.equal((await payload(limited)).ok, false)
})
