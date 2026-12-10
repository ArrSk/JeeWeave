import { DatabaseSync } from 'node:sqlite'
import { chmodSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import policy from '../demo/workbench/js/membership-policy.js'
import sync from '../demo/workbench/js/workspace-sync.js'
import { jsonRequest, readJson, sendJson } from './http-json.mjs'

const dateKey = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' })

export function openAccountState(filename) {
  mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(filename)
  if (process.platform !== 'win32') chmodSync(filename, 0o600)
  db.exec(`
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS wallet_entries (
      owner TEXT NOT NULL, event TEXT NOT NULL, amount INTEGER NOT NULL,
      label TEXT NOT NULL, day TEXT NOT NULL, template TEXT,
      UNIQUE(owner, event)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS workspaces (
      owner TEXT PRIMARY KEY, version INTEGER NOT NULL, data TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS usage_records (
      name TEXT PRIMARY KEY, data TEXT NOT NULL
    ) STRICT;
  `)
  const insert = db.prepare('INSERT INTO wallet_entries VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(owner, event) DO NOTHING')
  const find = db.prepare('SELECT event, amount, label, day AS date, template FROM wallet_entries WHERE owner = ? ORDER BY rowid DESC')
  const fetchWorkspace = db.prepare('SELECT version, data FROM workspaces WHERE owner = ?')
  const saveWorkspace = db.prepare(`INSERT INTO workspaces VALUES (?, ?, ?)
    ON CONFLICT(owner) DO UPDATE SET version = excluded.version, data = excluded.data`)
  const readUsage = db.prepare('SELECT data FROM usage_records WHERE name = ?')
  const saveUsage = db.prepare(`INSERT INTO usage_records VALUES (?, ?)
    ON CONFLICT(name) DO UPDATE SET data = excluded.data`)
  const importUsage = db.prepare('INSERT INTO usage_records VALUES (?, ?) ON CONFLICT(name) DO NOTHING')

  function transaction(action) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = action()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  function summary(owner, today) {
    const rows = find.all(owner)
    return {
      balance: rows.reduce((total, row) => total + row.amount, 0),
      revision: rows.length,
      entries: rows.map(({ amount, label, date }) => ({ amount, label, date })),
      acquired: rows.flatMap(row => row.template ? [row.template] : []),
      checkInAward: rows.some(row => row.event === 'checkin:' + today) ? 0 : policy.checkInAward(rows, today),
    }
  }

  function wallet(owner, { welcome, active, template, checkIn } = {}) {
    return transaction(() => {
      const today = dateKey.format(new Date())
      if (welcome && insert.run(owner, 'welcome', 100, '注册赠礼', welcome.date, null).changes) {
        for (const row of welcome.redemptions) {
          insert.run(owner, 'redeem:' + row.id, row.amount, row.label, row.date, row.id)
        }
      }
      if (active) insert.run(owner, 'member:' + active.period, policy.plans[active.tier].points,
        '月卡到账 · ' + (active.tier === 'standard' ? '标准' : '增强'), today, null)
      const before = summary(owner, today)
      let changed = false
      if (template && !before.acquired.includes(template.id)) {
        if (before.balance < template.price) return { ok: false, wallet: before }
        insert.run(owner, 'redeem:' + template.id, -template.price, '兑换 · ' + template.name, today, template.id)
        changed = true
      }
      if (checkIn && before.checkInAward) {
        insert.run(owner, 'checkin:' + today, before.checkInAward, '每日签到', today, null)
        changed = true
      }
      return { ok: true, awarded: checkIn ? before.checkInAward : 0, wallet: changed ? summary(owner, today) : before }
    })
  }

  function workspace(owner) {
    const row = fetchWorkspace.get(owner)
    return row ? { version: row.version, workspace: JSON.parse(row.data) } : { version: 0, workspace: null }
  }

  function putWorkspace(owner, version, data) {
    return transaction(() => {
      const prior = workspace(owner)
      if (prior.version !== version) return { conflict: true, ...prior }
      saveWorkspace.run(owner, version + 1, JSON.stringify(data))
      return { version: version + 1, workspace: data }
    })
  }

  async function handleWorkspace(req, res, session, sameOrigin) {
    let status = 200
    let result
    if (!sameOrigin) { status = 403; result = { error: '请从几微工作台同步。' } }
    else if (!session) { status = 401; result = { error: '请重新登录。' } }
    else if (!jsonRequest(req)) { status = 415; result = { error: '请提交 JSON 工作区。' } }
    else {
      const input = await readJson(req, 2_000_000)
      if (input?.action === 'read') result = workspace(session.userId)
      else if (input?.action === 'write' && Number.isSafeInteger(input.version) && input.version >= 0 && sync.valid(input.workspace)) {
        result = putWorkspace(session.userId, input.version, input.workspace)
        if (result.conflict) status = 409
      } else { status = 400; result = { error: '工作区格式无效或数据超过同步大小限制。' } }
    }
    sendJson(res, status, result)
  }

  return {
    wallet, handleWorkspace, close: () => db.close(),
    getUsage: name => {
      const row = readUsage.get(name)
      return row ? JSON.parse(row.data) : null
    },
    setUsage: (name, value) => saveUsage.run(name, JSON.stringify(value)),
    importUsage: (name, value) => importUsage.run(name, JSON.stringify(value)),
  }
}
