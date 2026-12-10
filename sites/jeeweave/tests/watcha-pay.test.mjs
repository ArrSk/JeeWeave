import assert from 'node:assert/strict'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { startPreview } from '../preview.mjs'

test('爱猹收权益按登录账户查询，生成失败不扣减，超时和并发重试使用同一扣减键', async () => {
  const tests = await realpath(fileURLToPath(new URL('./', import.meta.url)))
  const temporary = await realpath(await mkdtemp(path.join(tests, '.watcha-selftest-')))
  assert.equal(path.dirname(temporary), tests)
  let server
  let buyer
  let remaining = 0
  let generated = 0
  let invalidDraft = false
  let accessStatus
  const charges = new Set()
  const consumeKeys = []
  const accessUsers = []
  const reply = (status, data) => new Response(JSON.stringify(data), { status })
  try {
    server = await startPreview(0, null, path.join(temporary, 'accounts'), {
      key: 'watcha-test-key', modelKey: 'model-test-key', entitlementId: 'ent_test', directory: path.join(temporary, 'operations'),
      async request(url, options) {
        const body = JSON.parse(options.body)
        if (url.includes('api.deepseek.com')) {
          generated++
          assert.equal(options.headers.Authorization, 'Bearer model-test-key')
          return reply(200, { choices: [{ finish_reason: 'stop', message: {
            content: invalidDraft ? 'null' : JSON.stringify({ lines: ['周五 12:00 前交实验报告'] }),
          } }] })
        }
        assert.equal(options.headers.Authorization, 'Bearer watcha-test-key')
        assert.equal(body.entitlement_id, 'ent_test')
        if (url.endsWith('/access')) {
          assert.match(body.user_id, /^jw_[0-9a-f]+$/)
          accessUsers.push(body.user_id)
          buyer ||= body.user_id
          const balance = body.user_id === buyer ? remaining : 0
          return reply(200, { access: accessStatus || (balance ? 'granted' : 'purchase_required'),
            entitlement: { type: 'quota', remaining: balance }, purchase: { url: 'https://pay.watcha.cn/test' } })
        }
        assert.equal(body.user_id, buyer)
        assert.equal(body.amount, 1)
        consumeKeys.push(body.idempotency_key)
        if (!charges.has(body.idempotency_key)) {
          if (remaining < 1) return reply(409, { error: { code: 'insufficient_quota' } })
          charges.add(body.idempotency_key)
          remaining--
          throw Error('平台已扣减，但第一次响应丢失')
        }
        return reply(200, { consumed: 1, entitlement: { type: 'quota', remaining } })
      },
    })
    const origin = 'http://127.0.0.1:' + server.address().port
    const send = async (route, body, session) => {
      const response = await fetch(origin + '/__jeeweave/' + route, {
        method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json',
          ...(session ? { Authorization: 'Bearer ' + session } : {}) },
        body: JSON.stringify(body),
      })
      return { status: response.status, data: response.status === 204 ? null : await response.json() }
    }
    assert.equal((await send('watcha/access', {})).status, 401)
    const account = { email: 'buyer@example.invalid', password: 'fixture-password' }
    const session = (await send('accounts/register', account)).data.session
    const input = { operation: '11111111-1111-4111-8111-111111111111', mode: 'draft', text: '示例通知' }
    assert.deepEqual((await send('watcha/access', {}, session)).data,
      { remaining: 0, purchaseUrl: 'https://pay.watcha.cn/test', modelReady: true })
    assert.equal((await send('watcha/draft', input, session)).status, 409)
    assert.equal(generated, 0)
    accessStatus = 'unknown'
    assert.equal((await send('watcha/draft', input, session)).status, 502)
    assert.equal(generated, 0)
    accessStatus = undefined
    remaining = 2
    invalidDraft = true
    assert.equal((await send('watcha/draft', input, session)).status, 502)
    assert.equal(consumeKeys.length, 0)
    invalidDraft = false
    assert.equal((await send('watcha/draft', input, session)).data.retry, true)
    const reentered = (await send('accounts/login', account)).data.session
    assert.equal((await send('watcha/access', {}, reentered)).data.remaining, 1)
    const same = await Promise.all([send('watcha/draft', input, reentered), send('watcha/draft', input, reentered)])
    assert.deepEqual(same.map(item => item.data), [
      { content: '["周五 12:00 前交实验报告"]', remaining: 1 },
      { content: '["周五 12:00 前交实验报告"]', remaining: 1 },
    ])
    assert.equal(generated, 2)
    assert.equal(consumeKeys.length, 2)
    assert.equal(consumeKeys[0], consumeKeys[1])
    assert.equal(charges.size, 1)
    assert.equal((await send('watcha/draft', { ...input, text: '不同内容' }, reentered)).status, 409)
    const other = (await send('accounts/register', { ...account, email: 'other@example.invalid' })).data.session
    assert.equal((await send('watcha/access', { user_id: buyer }, other)).data.remaining, 0)
    assert.notEqual(accessUsers.at(-1), buyer)
    assert.equal((await send('accounts/logout', {}, reentered)).status, 204)
    assert.equal((await send('watcha/access', {}, reentered)).status, 401)
  } finally {
    if (server) await new Promise(resolve => server.close(resolve))
    await rm(temporary, { recursive: true, force: true })
  }
})

test('标准和增强独立购买，按期使用会员次数，过期后回到免费档', async () => {
  const tests = await realpath(fileURLToPath(new URL('./', import.meta.url)))
  const temporary = await realpath(await mkdtemp(path.join(tests, '.watcha-selftest-')))
  assert.equal(path.dirname(temporary), tests)
  const now = Math.floor(Date.now() / 1000)
  const periods = new Map()
  let server
  let generated = 0
  let packDebits = 0
  try {
    server = await startPreview(0, null, path.join(temporary, 'accounts'), {
      key: 'watcha-fixture', modelKey: 'model-fixture', entitlementId: 'ent_pack',
      plans: { standard: { entitlementId: 'ent_std' }, enhanced: { entitlementId: 'ent_plus' } },
      directory: path.join(temporary, 'operations'),
      async request(url, options) {
        if (url.includes('api.deepseek.com')) {
          generated++
          return Response.json({ choices: [{ finish_reason: 'stop', message: { content: '{"lines":["可核对的待办"]}' } }] })
        }
        const { entitlement_id: id } = JSON.parse(options.body)
        if (url.endsWith('/consume')) {
          assert.equal(id, 'ent_pack')
          packDebits++
          return Response.json({ consumed: 1, entitlement: { type: 'quota', remaining: 1 } })
        }
        if (id === 'ent_pack') return Response.json({ access: 'granted', entitlement: { type: 'quota', remaining: 2 } })
        const period = periods.get(id)
        return period
          ? Response.json({ access: 'granted', entitlement: { type: 'duration', ...period } })
          : Response.json({ access: 'purchase_required', entitlement: { type: 'duration' },
              purchase: { url: 'https://pay.watcha.cn/fixture/' + id } })
      },
    })
    const origin = 'http://127.0.0.1:' + server.address().port
    let session
    async function send(route, body = {}) {
      const response = await fetch(origin + '/__jeeweave/' + route, {
        method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json',
          ...(session ? { Authorization: 'Bearer ' + session } : {}) },
        body: JSON.stringify(body),
      })
      assert.ok(response.ok)
      return response.json()
    }
    session = (await send('accounts/register', { email: 'member@example.invalid', password: 'fixture-password' })).session
    const plans = () => send('watcha/plans')
    const state = await plans()
    assert.equal(state.active, null)
    assert.notEqual(state.offers.standard, state.offers.enhanced)
    periods.set('ent_std', { starts_at: now - 86400, expires_at: now + 86400 })
    assert.deepEqual((await plans()).active, { tier: 'standard', startsAt: now - 86400, expiresAt: now + 86400, remaining: 60 })
    assert.deepEqual((await plans()).offers, { standard: '', enhanced: '' })
    const input = { operation: '11111111-1111-4111-8111-111111111111', mode: 'draft', text: '示例通知' }
    const outcomes = await Promise.all([
      send('watcha/draft', input), send('watcha/draft', input),
      send('watcha/draft', { ...input, operation: '22222222-2222-4222-8222-222222222222' }),
    ])
    assert.equal(outcomes[0].memberRemaining, outcomes[1].memberRemaining)
    assert.equal((await plans()).active.remaining, 58)
    assert.equal(generated, 2)
    assert.equal(packDebits, 0)
    periods.set('ent_std', { starts_at: now - 86400, expires_at: now - 1 })
    assert.equal((await plans()).active, null)
    await send('watcha/draft', { ...input, operation: '33333333-3333-4333-8333-333333333333' })
    assert.equal(packDebits, 1)
    periods.set('ent_plus', { starts_at: now - 3600, expires_at: now + 3600 })
    assert.deepEqual((await plans()).active, { tier: 'enhanced', startsAt: now - 3600, expiresAt: now + 3600, remaining: 200 })
  } finally {
    if (server) await new Promise(resolve => server.close(resolve))
    await rm(temporary, { recursive: true, force: true })
  }
})
