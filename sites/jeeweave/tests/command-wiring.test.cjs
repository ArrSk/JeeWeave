/**
 * 命令层接线契约：不启动浏览器，只读源码确认关键接线存在、危险代码已移除。
 * 配合 command-core.test.cjs（纯函数）与 command-host-ui.cjs（真实 Electron 交互）使用。
 * 后者需要能启动 Electron 的环境；本文件在沙箱里也能跑。
 */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')

const ROOT = path.resolve(__dirname, '..', 'workbench')
const app = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8')
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')

// 视图已按 js/app/views/ 拆分；源码级接线契约要连模块一起看。
function readModules(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return readModules(full)
    return entry.name.endsWith('.js') ? [fs.readFileSync(full, 'utf8')] : []
  })
}
const viewsRoot = path.join(ROOT, 'js', 'app')
const source = [app, ...(fs.existsSync(viewsRoot) ? readModules(viewsRoot) : [])].join('\n')

test('command-core is loaded before app.js', () => {
  const core = html.indexOf('js/command-core.js')
  const main = html.indexOf('js/app.js')
  assert.ok(core > 0, 'command-core script tag present')
  assert.ok(main > core, 'command-core loads before app.js')
})

test('the batch "clear all done flags" command is gone', () => {
  assert.equal(/item\.clearDone/.test(app), false, 'clearDone removed')
  assert.equal(/取消全部完成标记/.test(app), false, 'its label removed')
  // 它原来的实现直接改 store 再 persist，且不进撤销栈。
  assert.equal(/store\.blocks\.forEach\(function \(b\) \{ b\.done = false; \}\);/.test(app), false, 'bulk reset removed')
})

test('every palette command declares an owner or is explicitly global', () => {
  // 只看 buildCommands 内部，避免误匹配日历里同名的 push()。
  const start = source.indexOf('function buildCommands()')
  const end = source.indexOf('var COMMANDS = []', start)
  assert.ok(start > 0 && end > start, 'buildCommands body located')
  const body = source.slice(start, end)
  const pushes = body.match(/^\s*push\(\{[\s\S]*?\n\s+\}\);/gm) || []
  assert.ok(pushes.length > 0, 'commands are declared through push()')
  assert.equal(pushes.length, (body.match(/^\s*push\(\{/gm) || []).length, 'all command declarations are checked')
  pushes.forEach(block => {
    // owner 可以是字面量、null（全局命令）或来自循环变量的动态值。
    assert.match(block, /owner:\s*(?:'[a-z-]+'|null|[a-zA-Z]+(?:\[[^\]]+\])?)/, 'command entry declares owner: ' + block.slice(0, 60))
  })
})

test('availability is filtered in one place for both palette modes', () => {
  assert.match(source, /if \(!c\.available\) return false;/, 'command mode filters by available')
  assert.match(source, /entry\.available = usable\(entry\.owner\)/, 'push() stamps availability')
})

test('a command preview is required before a write', () => {
  assert.match(source, /hostCommands\.prepare\(/, 'prepare is called')
  assert.match(source, /hostCommands\.confirm\(/, 'confirm is called')
  assert.match(source, /data-command-confirm/, 'preview offers an explicit confirm button')
  assert.match(source, /data-command-cancel/, 'preview offers an explicit cancel button')
})

test('feature toggles invalidate in-flight previews', () => {
  assert.match(app, /invalidateOwner\(id\)/, 'setFeature releases tickets')
  assert.match(source, /hostCommands\.invalidate\(owner\)/, 'invalidate reaches the host')
})

test('saves roll back through a single commit wrapper', () => {
  assert.match(app, /function commit\(keys, mutate\)/, 'commit wrapper exists')
  assert.match(app, /store\[key\] = before\[key\]/, 'commit restores the memory state on failure')
  // 曾经“写失败仍提示已保存”的几个入口必须都走 commit。
  const entries = [
    ["mutateRecord('notes', id, { create: record }", '随记新增'],
    ["mutateRecord('notes', id, { patch: fields, expected: expected }", '随记修改'],
    ["mutateRecord('costs', id, { create: record }", '账目新增'],
    ["mutateRecord('costs', cost.id, { patch: fields, expected: expected }", '账目修改'],
    ["mutateRecord('members', id, { create: Object.assign({ id: id }, fields) }", '联系人新增'],
    ["mutateRecord('members', member.id, { patch: fields, expected: expected }", '联系人修改'],
    ["commit('standalone', function () {\n        api.store.standalone.notes = api.store.standalone.notes.filter", '随记删除'],
    ["commit('standalone', function () {\n        api.store.standalone.costs = api.store.standalone.costs.filter", '账目删除']
  ]
  entries.forEach(([marker, label]) => {
    assert.ok(source.includes(marker), label + ' goes through commit')
  })
  assert.match(source, /commit\('standalone', function \(\) \{\n\s+(?:api\.)?store\.standalone\.files = \(/, '确认加入附件 goes through commit')
  // 失败必须留在表单里提示，而不是关掉抽屉假装成功。
  assert.match(app, /lastSaveError \|\| '保存失败，本次未写入'/, '失败的保存给出原因')
})

test('record entries carry unique ids so they cannot be confused with commands', () => {
  assert.equal(/'item\.open'/.test(source), false, 'item.open is no longer a shared id')
  assert.match(source, /id: owner \+ '\.open:' \+ id/, 'record ids include the feature and record id')
  assert.match(source, /record\('tasks', b\.id, b\.title/, 'item records carry their own id')
  assert.match(source, /record\('notes', n\.id, n\.title/, 'note records carry their own id')
})

test('the disabled-feature jump explains itself instead of failing silently', () => {
  assert.match(app, /已关闭，已切换到功能管理/, 'go() reports why it redirected')
})
