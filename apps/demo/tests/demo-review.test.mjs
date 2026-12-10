import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'
const source = readFileSync(new URL('../archive/next/next.js', import.meta.url), 'utf8')
function demo() {
  const context = vm.createContext({ matchMedia: () => ({ matches: true }) })
  vm.runInContext(source.replace(/  init\(\)\s*\n\}\)\(\)/, `  globalThis.demo = { state, OBJECTS, parseLocalNotice, parseQuickText, quickPlan, nextFree, validateBackup, snapshotBusiness, restoreBusiness, initialBlocks, initialInbox, seedCourses, normalizeNotes, confirmBackup, handleBackupFile,
    failRefresh() { refreshAll = () => { throw new Error('render failure') }; toast = message => { globalThis.lastToast = message } }
  }\n})()`), context)
  const d = context.demo
  Object.assign(d.state, { blocks: d.initialBlocks(), inbox: d.initialInbox(), courses: d.seedCourses() })
  d.normalizeNotes()
  return { d, context }
}
const payload = d => ({ format:'jeeweave-concept-backup', version:1, data:d.snapshotBusiness() })
test('invalid dates and times do not silently become other appointments', () => {
  const {d}=demo()
  for(const text of ['2月31日 交作业','13月1日 交作业','明天25:00 交作业','明天8:90 交作业']) assert.ok(d.parseQuickText(text).error, text)
  const p=d.parseQuickText('明天下午三点 交作业');assert.equal(p.minutes,900);assert.equal(p.title,'交作业')
  assert.equal(d.quickPlan(d.parseQuickText('今天23:00 交作业')).start,1380)
  assert.ok(d.quickPlan(d.parseQuickText('今天23:45 交作业')).error)
})
test('full days return no slot; specified conflicting time is preserved', () => {
  const {d}=demo();d.state.blocks=[{id:'full',day:3,start:480,end:1320,kind:'project'}]
  assert.equal(d.nextFree(3,600,30),null)
  assert.ok(d.quickPlan(d.parseQuickText('今天 交作业')).error)
  const plan=d.quickPlan(d.parseQuickText('今天21:45 交作业'));assert.equal(plan.start,1305);assert.equal(plan.conflict,true)
})
test('scheduling avoids projected courses and ignores cancelled occurrences', () => {
  const {d}=demo();d.state.blocks=[];d.state.courses=[{id:'course',day:3,start:1,end:2,weekFrom:1,weekTo:16,name:'test'}]
  assert.equal(d.nextFree(3,510,30),585)
  d.state.occurrenceEdits={'course@2026-11-12':{action:'cancelled'}}
  assert.equal(d.nextFree(3,510,30),510)
})
test('own backups roundtrip; malformed fields and references are rejected', () => {
  const {d}=demo();const original=payload(d);assert.equal(d.validateBackup(original),'')
  for (const mutate of [p=>p.data.objects={},p=>p.data.objects.contest={notes:[]},p=>p.data.objects.contest.notes={},p=>p.data.extraItems={},p=>p.data.blocks[0].day=9,p=>p.data.blocks[0].object='missing',p=>p.data.courses[0].end=13,p=>p.data.stages.contest=99,p=>p.version=2]) {
    const p=JSON.parse(JSON.stringify(original));mutate(p);assert.ok(d.validateBackup(p))
  }
  const p=JSON.parse(JSON.stringify(original));delete p.data.extraItems;delete p.data.share;assert.equal(d.validateBackup(p),'')
})
test('business snapshots restore sharing, archives and alarms, including reset undo', () => {
  const {d}=demo();d.state.share.add('contest');d.state.archived.add('club');d.state.alarms.add('alarm')
  const before=JSON.stringify(d.snapshotBusiness());const snap=d.snapshotBusiness()
  d.state.share.clear();d.state.archived.clear();d.state.alarms.clear();d.state.blocks=[];d.restoreBusiness(snap)
  assert.equal(JSON.stringify(d.snapshotBusiness()),before)
})
test('failed restore rendering rolls every business field back before reporting failure', () => {
  const {d,context}=demo();const before=JSON.stringify(d.snapshotBusiness());const p=payload(d);p.data.blocks=[];p.data.share=['contest']
  d.state.pendingBackup=p;d.failRefresh();d.confirmBackup()
  assert.equal(JSON.stringify(d.snapshotBusiness()),before);assert.match(context.lastToast,/保留原数据/)
})

test('local notices produce input-dependent drafts with exact source evidence', () => {
  const {d}=demo(), raw='周五12:00前提交报名表，带队员名单；材料费50元。'
  const rows=d.parseLocalNotice(raw)
  assert.equal(rows.length,3);assert.equal(rows[0].type,'task');assert.equal(rows[2].type,'cost')
  for(const row of rows)assert.equal(raw.slice(row.offset,row.offset+row.evidence.length),row.evidence)
  assert.ok(rows[0].due.includes('周五'))
  assert.notEqual(d.parseLocalNotice('明天打印实验报告')[0].text,rows[0].text)
})
test('uncertain prose remains a note; empty and excessive notices are rejected', () => {
  const {d}=demo();assert.equal(d.parseLocalNotice('天气不错')[0].type,'note')
  assert.equal(d.parseLocalNotice('').length,0);assert.equal(d.parseLocalNotice('x'.repeat(4001)).length,0)
  assert.equal(d.parseLocalNotice('<img src=x>')[0].evidence,'<img src=x>')
})
