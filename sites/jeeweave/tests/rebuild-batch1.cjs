/* 第一步（批次 0 + 字号下限）的可重放重建脚本 —— 分类精确匹配版。

   目标：建立令牌层，并且**不改动任何既有视觉结果**。
   关键修正：令牌必须按「用途分类」查表，不能只按值查。
   因为 8px 同时是 --space-1 以外的圆角值和 --radius-sm，只按值查会误配到 space。

   做法：
   1. 从 tokens.css 按前缀分类建表：radius-* / shadow-* / z-* / dur-* / weight-* / 颜色
   2. 每个 CSS 属性只在自己那一类里查表，值完全相等才替换
   3. 查不到的原样保留，列成「待收敛清单」交给下一批

   唯一有意改动的视觉：小于 11px 的功能性字号抬到 11px。

   运行：node rebuild-batch1.cjs
*/
const fs = require('node:fs')
const path = require('node:path')
const postcss = require(path.resolve(__dirname, '../../../node_modules/.pnpm/postcss@8.5.28/node_modules/postcss'))

const DIR = path.join(__dirname, '..', 'concept')
const BASE = path.join(__dirname, 'fixtures', 'style-baseline')
const FILES = ['concept.css', 'workbench-refinement.css']

const normalize = (v) => String(v).trim().toLowerCase().replace(/\s+/g, ' ').replace(/\b#fff\b/g, '#ffffff')

// ---------- 1. 按用途分类建表 ----------
const tables = {
  radius: new Map(),   // 8px -> radius-sm
  shadow: new Map(),   // 整条阴影 -> shadow-sm
  color: new Map(),    // #315efb -> accent
  z: new Map(),        // 40 -> z-header
  dur: new Map(),      // 180 -> dur-2
  weight: new Map(),   // 600 -> weight-bold
}

const tokenSrc = postcss.parse(fs.readFileSync(path.join(DIR, 'tokens.css'), 'utf8'))
let tokenCount = 0
tokenSrc.walkRules((rule) => {
  if (rule.selector.trim() !== ':root') return
  rule.each((d) => {
    if (d.type !== 'decl' || !d.prop.startsWith('--')) return
    tokenCount++
    const name = d.prop.slice(2)
    const val = normalize(d.value)
    if (name.startsWith('radius')) { if (!tables.radius.has(val)) tables.radius.set(val, name); return }
    if (name.startsWith('shadow')) { if (!tables.shadow.has(val)) tables.shadow.set(val, name); return }
    if (name.startsWith('z-')) { if (/^\d+$/.test(val) && !tables.z.has(val)) tables.z.set(val, name); return }
    if (name.startsWith('dur-')) {
      if (/^\d+ms$/.test(val)) { const ms = parseInt(val, 10); if (!tables.dur.has(ms)) tables.dur.set(ms, name) }
      return
    }
    if (name.startsWith('weight-')) { if (!tables.weight.has(val)) tables.weight.set(val, name); return }
    // 其余凡是颜色形态的都进颜色表（排除 space/text/type/control 等尺寸类）
    if (/^(#[0-9a-f]{3,8}|rgba?\()/.test(val) && !/^(space|text|type|control|action|main|page|content|top|fn|proj|assist)-/.test(name)) {
      if (!tables.color.has(val)) tables.color.set(val, name)
    }
  })
})
console.log('tokens.css: ' + tokenCount + ' 个令牌')
for (const [k, m] of Object.entries(tables)) console.log('  ' + k.padEnd(8) + m.size + ' 个可精确匹配')

const stats = {
  roots: 0, sizes: 0, colors: 0, shadows: 0, radii: 0, z: 0, durs: 0, weights: 0,
  leftover: { color: new Map(), radius: new Map(), weight: new Map(), shadow: new Map(), z: new Map(), dur: new Map() },
}

function bumpSmall(value) {
  return value.replace(/(\d+(?:\.\d+)?)px/g, (m, n) => {
    if (parseFloat(n) < 11) { stats.sizes++; return 'var(--text-label)' }
    return m
  })
}

for (const f of FILES) {
  const root = postcss.parse(fs.readFileSync(path.join(BASE, f), 'utf8'), { from: f })

  // 删除纯 :root
  root.walkRules((rule) => {
    if (rule.selector.trim() !== ':root') return
    const nodes = rule.nodes || []
    if (nodes.some((n) => n.type !== 'decl' && n.type !== 'comment')) return
    const decls = nodes.filter((n) => n.type === 'decl')
    if (!decls.length || decls.some((d) => !d.prop.startsWith('--'))) return
    stats.roots++
    rule.remove()
  })

  root.walkDecls((decl) => {
    if (decl.prop.startsWith('--')) return
    const prop = decl.prop
    const value = decl.value

    // 字号下限
    if (prop === 'font-size') { decl.value = bumpSmall(value); return }
    if (prop === 'font') {
      decl.value = value.replace(/(^|\s)(\d+(?:\.\d+)?)px(\/|\s)/, (m, pre, n, tail) => {
        if (parseFloat(n) >= 11) return m
        stats.sizes++
        return pre + 'var(--text-label)' + tail
      })
      return
    }

    // 阴影
    if (prop === 'box-shadow') {
      const name = tables.shadow.get(normalize(value))
      if (name) { stats.shadows++; decl.value = 'var(--' + name + ')'; return }
      stats.leftover.shadow.set(normalize(value), 1)
      return
    }

    // 圆角
    if (/radius/.test(prop)) {
      decl.value = value.replace(/(^|[\s(])(\d+(?:\.\d+)?px|50%|999px)(?=$|[\s)])/g, (m, pre, part) => {
        const name = tables.radius.get(normalize(part))
        if (name) { stats.radii++; return pre + 'var(--' + name + ')' }
        stats.leftover.radius.set(normalize(part), (stats.leftover.radius.get(normalize(part)) || 0) + 1)
        return m
      })
      return
    }

    // 层级
    if (prop === 'z-index') {
      const name = tables.z.get(normalize(value))
      if (name) { stats.z++; decl.value = 'var(--' + name + ')'; return }
      stats.leftover.z.set(normalize(value), (stats.leftover.z.get(normalize(value)) || 0) + 1)
      return
    }

    // 时长
    if (/^(transition|animation)(-duration)?$/.test(prop)) {
      const next = value.replace(/(^|[\s,])\.?\d+(?:\.\d+)?s\b/g, (m, pre) => {
        const ms = Math.round(parseFloat(m.slice(pre.length)) * 1000)
        const name = tables.dur.get(ms)
        if (name) { stats.durs++; return pre + 'var(--' + name + ')' }
        stats.leftover.dur.set(ms, (stats.leftover.dur.get(ms) || 0) + 1)
        return m
      })
      if (next !== value) decl.value = next
      return
    }

    // 字重
    if (prop === 'font-weight') {
      const name = tables.weight.get(normalize(value))
      if (name) { stats.weights++; decl.value = 'var(--' + name + ')'; return }
      stats.leftover.weight.set(normalize(value), (stats.leftover.weight.get(normalize(value)) || 0) + 1)
      return
    }

    // 颜色
    const replaced = value.replace(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g, (m0) => {
      const name = tables.color.get(normalize(m0))
      if (name) { stats.colors++; return 'var(--' + name + ')' }
      stats.leftover.color.set(normalize(m0), (stats.leftover.color.get(normalize(m0)) || 0) + 1)
      return m0
    })
    if (replaced !== value) decl.value = replaced
  })

  fs.writeFileSync(path.join(DIR, f), root.toString().replace(/\r\n/g, '\n'), 'utf8')
  console.log('rebuilt ' + f)
}

console.log('\n替换统计:', JSON.stringify({
  roots: stats.roots, sizes: stats.sizes, colors: stats.colors, shadows: stats.shadows,
  radii: stats.radii, z: stats.z, durs: stats.durs, weights: stats.weights,
}, null, 1))

for (const [kind, m] of Object.entries(stats.leftover)) {
  if (!m.size) continue
  const sorted = [...m.entries()].sort((a, b) => b[1] - a[1])
  console.log('\n未匹配、保留字面量的 ' + kind + '（' + m.size + ' 种）:')
  console.log('  ' + sorted.map(([v, n]) => v + '×' + n).join('  '))
}