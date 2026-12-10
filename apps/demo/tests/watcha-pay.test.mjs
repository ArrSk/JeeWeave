import assert from 'node:assert/strict'
import { createHash, randomUUID, scryptSync } from 'node:crypto'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { request as httpRequest } from 'node:http'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { startPreview, startWorkbench } from '../../server/preview.mjs'
import { liveOptions, standardMonth, verifyLiveSku } from '../../server/live.mjs'

async function seedLegacyAccount(directory, { email, password, welcomeDate }) {
  const accounts = path.join(directory, 'accounts')
  const salt = randomUUID().replaceAll('-', '')
  const digest = scryptSync(password, salt, 32).toString('hex')
  await mkdir(accounts, { recursive: true })
  await writeFile(path.join(accounts, createHash('sha256').update(email).digest('hex') + '.json'),
    JSON.stringify({ salt, digest, welcomeDate }))
}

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
    await seedLegacyAccount(temporary, account)
    const session = (await send('accounts/login', account)).data.session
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
    const account = { email: 'member@example.invalid', password: 'fixture-password' }
    await seedLegacyAccount(temporary, account)
    session = (await send('accounts/login', account)).session
    const plans = () => send('watcha/plans')
    const state = await plans()
    assert.equal(state.active, null)
    assert.deepEqual(state.offers, { standard: 'https://pay.watcha.cn/fixture/ent_std', enhanced: '' })
    periods.set('ent_std', { starts_at: now - 86400, expires_at: now + 86400 })
    const { period, ...standard } = (await plans()).active
    assert.match(period, /^[a-f0-9]{64}$/)
    assert.deepEqual(standard, { tier: 'standard', startsAt: now - 86400, expiresAt: now + 86400, remaining: 150 })
    assert.deepEqual((await plans()).offers, { standard: '', enhanced: '' })
    const input = { operation: '11111111-1111-4111-8111-111111111111', mode: 'draft', text: '示例通知' }
    const outcomes = await Promise.all([
      send('watcha/draft', input), send('watcha/draft', input),
      send('watcha/draft', { ...input, operation: '22222222-2222-4222-8222-222222222222' }),
    ])
    assert.equal(outcomes[0].memberRemaining, outcomes[1].memberRemaining)
    assert.equal((await plans()).active.remaining, 148)
    assert.equal((await plans()).active.period, period)
    assert.equal(generated, 2)
    assert.equal(packDebits, 0)
    periods.set('ent_std', { starts_at: now - 86400, expires_at: now - 1 })
    assert.equal((await plans()).active, null)
    await send('watcha/draft', { ...input, operation: '33333333-3333-4333-8333-333333333333' })
    assert.equal(packDebits, 1)
    periods.set('ent_plus', { starts_at: now - 3600, expires_at: now + 3600 })
    const { period: enhancedPeriod, ...enhanced } = (await plans()).active
    assert.notEqual(enhancedPeriod, period)
    assert.deepEqual(enhanced, { tier: 'enhanced', startsAt: now - 3600, expiresAt: now + 3600, remaining: 400 })
  } finally {
    if (server) await new Promise(resolve => server.close(resolve))
    await rm(temporary, { recursive: true, force: true })
  }
})

test('正式商品核对仅允许准确匹配的应用和权益', async () => {
  const reply = data => Response.json(data)
  const app = 'app_fixture'
  const sku = { id: standardMonth.skuId, environment: 'live', application_id: app,
    entitlement: { id: standardMonth.entitlementId } }
  await assert.rejects(() => verifyLiveSku('agent-fixture', async () =>
    reply({ ...sku, environment: 'sandbox' })), /绑定不符/)
  const state = await verifyLiveSku('agent-fixture', async (url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer agent-fixture')
    if (url.endsWith('/skus/' + sku.id) && !url.includes('/applications/')) return reply(sku)
    if (url.endsWith('/activation')) return reply({ state: 'activated' })
    if (url.endsWith('/alipay-state')) return reply({
      status: 'active', billing_mode: 'one_time_duration', charging_options: [{ price: '9.90', currency: 'CNY' }],
    })
    assert.ok(url.endsWith('/applications/' + app))
    return reply({ application_url: 'https://fixture.example' })
  })
  assert.deepEqual(state, {
    applicationId: app, activation: 'activated', channel: 'active',
    amountMatches: true, durationBilling: true, applicationUrlConfigured: true,
  })
})

test('正式标准月卡独立运行，付款前后按同一账号查询，管理员独立享受免扣次数', async () => {
  const tests = await realpath(fileURLToPath(new URL('./', import.meta.url)))
  const temporary = await realpath(await mkdtemp(path.join(tests, '.watcha-selftest-')))
  assert.equal(path.dirname(temporary), tests)
  const origin = 'https://jeeweave.example.invalid'
  const password = 'fixture-admin-password'
  const salt = 'a'.repeat(32)
  const now = Math.floor(Date.now() / 1000)
  const options = liveOptions({
    JEEWEAVE_PUBLIC_ORIGIN: origin, JEEWEAVE_DATA_DIR: temporary, JEEWEAVE_WATCHA_LIVE_KEY: 'live-fixture',
    JEEWEAVE_MEMBER_DEEPSEEK_KEY: 'model-fixture',
    JEEWEAVE_ADMIN_PASSWORD_HASH: salt + ':' + scryptSync(password, salt, 32).toString('hex'),
  })
  let server
  let buyer
  let paid = false
  let revoked = false
  let modelCalls = 0
  let modelContent
  let watchaCalls = 0
  try {
    options.watchaOptions.request = async (url, args) => {
      if (url.includes('api.deepseek.com')) {
        modelCalls++
        return Response.json({ choices: [{ finish_reason: 'stop', message: { content: modelContent ?? '{"lines":["核对月卡"]}' } }] })
      }
      assert.equal(url, 'https://pay.watcha.cn/v1/entitlements/access')
      assert.equal(args.headers.Authorization, 'Bearer live-fixture')
      assert.deepEqual(JSON.parse(args.body), {
        entitlement_id: 'ent_01m97pxsczxzgvks3gjc3k0n08', user_id: buyer, return_url: origin + '/#plans',
      })
      watchaCalls++
      if (revoked) return Response.json({ access: 'unavailable', reason: { code: 'purchasing_suspended' } })
      if (paid) return Response.json({ access: 'granted', entitlement: {
        type: 'duration', starts_at: now - 60, expires_at: now + 86_400,
      } })
      return Response.json({ access: 'purchase_required', entitlement: { type: 'duration' },
        purchase: { url: 'alipays://platformapi/startapp?fixture=1', qr_code_url: 'https://pay.watcha.cn/fixture.png' } })
    }
    let personalCalls = 0
    server = await startWorkbench({ ...options, port: 0, modelRequest: async (url, args) => {
      personalCalls++
      assert.equal(url, 'https://api.deepseek.com/chat/completions')
      assert.equal(args.headers.Authorization, 'Bearer personal-fixture')
      return Response.json({ choices: [{ message: { content: '个人模型返回' } }] })
    } })
    function send(route, body = {}, session, requestOrigin = origin, extraHeaders = {}) {
      return new Promise((resolve, reject) => {
        const req = httpRequest({
          hostname: '127.0.0.1', port: server.address().port, path: '/__jeeweave/' + route,
          method: 'POST', headers: { Host: new URL(origin).host, Origin: requestOrigin, 'Content-Type': 'application/json',
            ...(session ? { Authorization: 'Bearer ' + session } : {}), ...extraHeaders },
        }, async response => {
          try {
            const chunks = []
            for await (const chunk of response) chunks.push(chunk)
            resolve({ status: response.statusCode, data: JSON.parse(Buffer.concat(chunks).toString('utf8')) })
          } catch (error) { reject(error) }
        })
        req.on('error', reject)
        req.end(JSON.stringify(body))
      })
    }
    const registration = { email: 'buyer@example.invalid', password: 'ordinary-fixture-password' }
    const registered = await send('accounts/register', registration)
    assert.equal(registered.status, 201)
    buyer = registered.data.userId
    const session = registered.data.session
    const plans = () => send('watcha/plans', {}, session)
    const draft = { operation: '11111111-1111-4111-8111-111111111111', text: '核对月卡', mode: 'draft' }
    assert.equal((await send('watcha/plans', {}, session, 'https://other.example')).status, 403)
    const unpaid = (await plans()).data
    assert.deepEqual(unpaid.offers, { standard: 'alipays://platformapi/startapp?fixture=1' })
    assert.deepEqual(unpaid.offerQrCodes, { standard: 'https://pay.watcha.cn/fixture.png' })
    const personal = { provider: 'deepseek', model: 'personal-model', messages: [
      { role: 'system', content: '生成草稿' }, { role: 'user', content: '检查个人模型' },
    ] }
    const personalHeaders = { 'X-Model-API-Key': 'personal-fixture' }
    assert.equal((await send('model', personal, null, origin, personalHeaders)).status, 401)
    assert.equal((await send('model', personal, session, 'https://other.example', personalHeaders)).status, 403)
    assert.equal((await send('model', { ...personal, provider: 'other' }, session, origin, personalHeaders)).status, 400)
    assert.deepEqual(await send('model', personal, session, origin, personalHeaders),
      { status: 200, data: { content: '个人模型返回' } })
    assert.equal(personalCalls, 1)
    assert.equal(modelCalls, 0)
    const getWelcome = token => send('watcha/welcome', {}, token).then(response => response.data.welcome)
    assert.equal(await getWelcome(session), null)
    assert.equal((await send('watcha/welcome', {}, session)).data.claimable, true)
    assert.equal((await send('watcha/draft', draft, session)).status, 409)
    const claims = await Promise.all([send('watcha/claim', {}, session), send('watcha/claim', {}, session)])
    assert.equal(claims.filter(response => response.data.claimed).length, 1)
    assert.equal(claims.every(response => response.status === 200 && !response.data.claimable), true)
    const initial = await getWelcome(session)
    assert.equal(initial.calls, 10)
    assert.equal(initial.balance, 100)
    assert.equal(initial.entries[0].label, '注册赠礼')
    assert.equal((await send('accounts/register', registration)).status, 409)

    const invalidId = await send('watcha/redeem', { id: 'missing', price: 1 }, session)
    assert.equal(invalidId.status, 400)
    const redeem = { id: 'tpl-community-competition-demo', price: 1 }
    const redemptions = await Promise.all([send('watcha/redeem', redeem, session), send('watcha/redeem', redeem, session)])
    assert.deepEqual(redemptions[0].data, redemptions[1].data)
    assert.equal(redemptions[0].data.wallet.balance, 40)
    assert.deepEqual(redemptions[0].data.wallet.acquired, [redeem.id])

    modelContent = 'null'
    assert.equal((await send('watcha/draft', { ...draft, operation: randomUUID() }, session)).status, 502)
    modelContent = JSON.stringify({ kind: 'question', message: '请选择需要整理的事项。' })
    const question = await send('watcha/draft', { operation: randomUUID(), mode: 'commands',
      text: JSON.stringify({ text: '处理一下', commands: [] }) }, session)
    assert.equal(question.status, 200)
    assert.equal((await getWelcome(session)).calls, 10)
    modelContent = undefined
    const trial = { ...draft, operation: randomUUID() }
    const watchaBeforeTrial = watchaCalls
    const results = await Promise.all([send('watcha/draft', trial, session), send('watcha/draft', trial, session)])
    assert.deepEqual(results[0], results[1])
    assert.equal(results[0].data.freeRemaining, 9)
    for (let i = 8; i >= 1; i--) {
      const response = await send('watcha/draft', { ...draft, operation: randomUUID() }, session)
      assert.equal(response.data.freeRemaining, i)
    }
    assert.equal(watchaCalls, watchaBeforeTrial)
    const lastTwo = await Promise.all([0, 1].map(() => send('watcha/draft', { ...draft, operation: randomUUID() }, session)))
    assert.deepEqual(lastTwo.map(response => response.status).sort(), [200, 409])
    assert.equal((await getWelcome(session)).calls, 0)
    assert.equal((await send('watcha/draft', { ...draft, developer: true }, session)).status, 409)
    assert.equal(modelCalls, 12)
    paid = true
    const paidPlan = (await plans()).data
    assert.deepEqual(paidPlan.offerQrCodes, {})
    const active = paidPlan.active
    assert.equal(active.remaining, 150)
    const charged = await send('watcha/draft', draft, session)
    assert.equal(charged.data.memberRemaining, 149)
    const login = await send('accounts/login', registration)
    assert.equal(login.data.userId, buyer)
    assert.notEqual(login.data.session, session)
    const otherDevice = await send('watcha/plans', {}, login.data.session)
    assert.equal(otherDevice.status, 200)
    assert.deepEqual(otherDevice.data.active, { ...active, remaining: 149 })
    assert.equal(otherDevice.data.wallet.balance, 190)
    assert.equal(otherDevice.data.wallet.entries.filter(row => row.label.startsWith('月卡到账')).length, 1)
    assert.deepEqual(otherDevice.data.wallet.acquired, [redeem.id])
    const checkIns = await Promise.all([send('watcha/checkin', {}, session), send('watcha/checkin', {}, login.data.session)])
    assert.deepEqual(checkIns.map(result => result.data.awarded).sort(), [0, 5])
    assert.equal((await send('watcha/wallet', {}, login.data.session)).data.wallet.balance, 195)
    assert.equal((await getWelcome(login.data.session)).calls, 0)
    assert.deepEqual((await send('watcha/draft', draft, login.data.session)).data, charged.data)
    assert.equal((await plans()).data.active.period, active.period)
    assert.equal(modelCalls, 13)
    revoked = true
    assert.equal((await plans()).data.active, null)
    assert.equal((await send('watcha/draft', { ...draft, operation: '22222222-2222-4222-8222-222222222222' }, session)).status, 409)

    const olderAccount = { email: 'previous-gift@example.invalid', password: 'fixture-password', welcomeDate: '2026-12-07' }
    await seedLegacyAccount(temporary, olderAccount)
    const olderLogin = await send('accounts/login', olderAccount)
    const olderSession = olderLogin.data.session
    const oldWelcomeDir = path.join(temporary, 'watcha', 'welcome')
    await mkdir(oldWelcomeDir, { recursive: true })
    await writeFile(path.join(oldWelcomeDir, olderLogin.data.userId + '.json'), JSON.stringify({
      balance: 40, operations: ['existing-operation'], redemptions: [
        { id: redeem.id, amount: -60, label: '兑换 · 历史模板', date: olderAccount.welcomeDate },
      ],
    }))
    assert.equal((await send('watcha/welcome', {}, olderSession)).data.claimable, false)
    assert.equal((await getWelcome(olderSession)).balance, 40)
    assert.equal((await getWelcome(olderSession)).calls, 9)
    const deviceOne = { blocks: [{ id: 'task-a', title: '电脑事项' }], inbox: [], standalone: {} }
    const deviceTwo = { ...deviceOne, blocks: [...deviceOne.blocks, { id: 'task-b', title: '手机事项' }] }
    assert.equal((await send('workspace', { action: 'read' })).status, 401)
    assert.equal((await send('workspace', { action: 'write', version: 0, workspace: { ...deviceOne, demoMembership: {} } }, session)).status, 400)
    assert.equal((await send('workspace', { action: 'write', version: 0, workspace: deviceOne }, session)).status, 200)
    assert.deepEqual((await send('workspace', { action: 'read' }, login.data.session)).data, { version: 1, workspace: deviceOne })
    assert.equal((await send('workspace', { action: 'write', version: 1, workspace: deviceTwo }, login.data.session)).status, 200)
    assert.equal((await send('workspace', { action: 'write', version: 1, workspace: deviceOne }, session)).status, 409)
    assert.deepEqual((await send('workspace', { action: 'read' }, session)).data, { version: 2, workspace: deviceTwo })
    assert.deepEqual((await send('workspace', { action: 'read' }, olderSession)).data, { version: 0, workspace: null })
    assert.equal((await send('watcha/claim', {}, olderSession)).data.claimed, false)

    const admin = { email: '13@7891.com', password }
    assert.equal((await send('accounts/register', admin)).status, 409)
    assert.equal((await send('accounts/login', { ...admin, password: registration.password })).status, 401)
    const verified = await send('accounts/login', admin)
    assert.equal(verified.data.developer, true)
    const before = watchaCalls
    assert.equal((await send('watcha/plans', {}, verified.data.session)).data.unlimited, true)
    const unlimited = await send('watcha/draft', draft, verified.data.session)
    assert.deepEqual(unlimited.data, { content: '["核对月卡"]' })
    assert.equal(watchaCalls, before)
    assert.equal(modelCalls, 14)
    await new Promise(resolve => server.close(resolve))
    server = await startWorkbench({ ...options, port: 0 })
    assert.equal((await send('watcha/wallet', {}, session)).status, 401)
    const restarted = await send('accounts/login', registration)
    assert.equal((await send('watcha/wallet', {}, restarted.data.session)).data.wallet.balance, 195)
    assert.deepEqual((await send('workspace', { action: 'read' }, restarted.data.session)).data, { version: 2, workspace: deviceTwo })
  } finally {
    if (server) await new Promise(resolve => server.close(resolve))
    await rm(temporary, { recursive: true, force: true })
  }
})
