const assert = require('node:assert/strict')
const test = require('node:test')
const plan = require('../workbench/js/exam-plan.js')

const exam = {
  id: 'ex-mech', title: '材料力学', date: '2026-11-19', dailyCapMin: 90,
  scope: [
    { id: 's1', label: '弯曲应力', weight: 3 },
    { id: 's2', label: '组合变形', weight: 2 },
    { id: 's3', label: '压杆稳定', weight: 2 },
    { id: 's4', label: '往年卷', weight: 1 }
  ]
}

const run = (over = {}) => plan.planExam(Object.assign({
  exam, todayISO: '2026-11-12', nowMin: 14 * 60 + 32, busy: []
}, over))

test('倒排把弱项放前面，最后两天留给模拟与查漏', () => {
  const result = run()
  assert.equal(result.ok, true)
  assert.equal(result.missing.length, 0)
  assert.equal(result.sessions.length, 6)
  assert.equal(result.sessions[0].scopeLabel, '弯曲应力')
  assert.equal(result.sessions[0].stage, '弱项')
  assert.equal(result.sessions[5].stage, '查漏')
  assert.equal(result.sessions[5].date, '2026-11-18')
  assert.equal(result.sessions[4].stage, '模拟')
  assert.equal(result.sessions[4].date, '2026-11-17')
  assert.equal(result.plannedMin, 270)
})

test('避开已有安排，优先晚上的空档', () => {
  const result = run({
    busy: [
      { date: '2026-11-12', start: 480, end: 700, kind: 'course' },
      { date: '2026-11-12', start: 1140, end: 1240, kind: 'project' },
      { date: '2026-11-13', start: 840, end: 1020, kind: 'course' }
    ]
  })
  const first = result.sessions.find(s => s.date === '2026-11-12')
  assert.ok(first && first.start >= 16 * 60, '当天晚上被占用时改到下午')
  result.sessions.forEach(session => {
    result.sessions.forEach(other => {
      if (session === other || session.date !== other.date) return
      assert.ok(session.end <= other.start || other.end <= session.start, '同一天的复习段不重叠')
    })
  })
})

test('排不下的范围如实报告缺口，不制造假记录', () => {
  const result = run({ todayISO: '2026-11-18' })
  assert.equal(result.ok, true)
  assert.ok(result.missing.length >= 2)
  assert.match(result.warnings.join(' '), /没排进去/)
  assert.ok(result.sessions.length <= 2)
})

test('考试当天或过去的日子直接拒绝', () => {
  assert.equal(run({ exam: { ...exam, date: '2026-11-12' } }).ok, false)
  assert.equal(run({ exam: { ...exam, date: '2026-11-10' } }).ok, false)
})

test('已完成的范围参与重排时不再重复安排', () => {
  const result = run({ coveredScopes: ['s1', 's2'] })
  const labels = result.sessions.map(s => s.scopeLabel)
  assert.ok(!labels.includes('弯曲应力'))
  assert.ok(!labels.includes('组合变形'))
  assert.equal(result.coverage.covered, 4)
})

test('模拟与查漏已完成时，重排不再补同样的段', () => {
  const result = run({ coveredScopes: ['s1', 's2', 's3', 's4', '__mock', '__check'] })
  assert.equal(result.sessions.length, 0)
  assert.equal(result.missing.length, 0)
})

test('复习范围为空时提示补充，自定义上限计入已保留复习分钟', () => {
  assert.match(run({ exam: { ...exam, scope: [] } }).error, /填写复习范围/)
  const result = run({ exam: { ...exam, dailyCapMin: 25 }, reservedReviewMin: { '2026-11-12': 10 } })
  assert.equal(result.ok, true)
  assert.ok(result.sessions.length)
  assert.equal(result.sessions.some(session => session.date === '2026-11-12'), false)
  assert.equal(new Set(result.sessions.map(session => session.date)).size, result.sessions.length)
  assert.ok(result.sessions.every(session => session.end - session.start === 25))
  assert.equal(result.plannedMin, result.sessions.length * 25)
})

test('当天安排太满时跳过并说明原因', () => {
  const result = run({
    busy: [{ date: '2026-11-12', start: 480, end: 1320, kind: 'course' }]
  })
  assert.ok(result.skipped.some(item => item.date === '2026-11-12'))
  assert.ok(result.sessions.every(s => s.date !== '2026-11-12'))
})