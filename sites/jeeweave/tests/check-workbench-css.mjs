#!/usr/bin/env node
/**
 * 参赛工作台样式静态闸门（零依赖）。
 *
 * 设计约束：
 * - 不 require postcss / lightningcss，任何机器上只用 node 内置模块即可运行。
 * - 样式表加载顺序从 workbench/index.html 的真实 <link> 读取，不在此硬编码。
 * - 基线文件只允许缩小：清理一处就从 workbench-css-baseline.json 删一条。
 *
 * 用法：
 *   node sites/jeeweave/tests/check-workbench-css.mjs
 *   node sites/jeeweave/tests/check-workbench-css.mjs --write-baseline
 *
 * 退出码：有 error 为 1，仅 warning 或通过为 0。
 */
import { readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const TESTS = path.dirname(fileURLToPath(import.meta.url))
const SITE = path.resolve(TESTS, '..')
const WORKBENCH = path.join(SITE, 'workbench')
const INDEX = path.join(WORKBENCH, 'index.html')
const APP = path.join(WORKBENCH, 'js', 'app.js')
const APP_MODULE_DIRS = [path.join(WORKBENCH, 'js', 'app'), path.join(WORKBENCH, 'js', 'app', 'views')]
const BASELINE = path.join(TESTS, 'workbench-css-baseline.json')
const RESPONSIVE_END = 'responsive-end.css'

const LAYOUT_PROPS = [
  'font-size', 'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'margin-inline',
  'margin-block', 'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'padding-inline', 'padding-block', 'line-height', 'color', 'border', 'border-top', 'border-right',
  'border-bottom', 'border-left', 'border-radius', 'border-color', 'border-width', 'grid', 'grid-row',
  'grid-column', 'grid-template', 'grid-template-columns', 'grid-template-rows', 'display', 'gap',
  'row-gap', 'column-gap', 'flex', 'flex-basis', 'flex-grow', 'flex-shrink', 'width', 'height',
  'min-width', 'max-width', 'min-height', 'max-height', 'text-align', 'letter-spacing', 'transform',
  'background', 'background-color', 'background-image', 'cursor', 'top', 'left', 'right', 'bottom',
  'position', 'overflow', 'z-index', 'opacity', 'vertical-align',
]

// app.js 通过 element.style.setProperty 注入，源码里没有定义声明。
const JS_INJECTED_VARS = new Set([
  '--scope-color', '--c', '--x', '--y', '--w', '--h', '--p',
])

const normalizeSpace = (value) => value.replace(/\s+/g, ' ').trim()
const normalizeSelector = (selector) => normalizeSpace(selector)
const isResponsiveEnd = (file) => file === RESPONSIVE_END

// 逗号分组选择器逐个参与检查：.a, .b { } 等价于两条规则。
function splitSelectorList(selector) {
  const parts = []
  let buffer = ''
  let paren = 0
  let bracket = 0
  let quote = null
  for (const ch of selector) {
    if (quote) {
      buffer += ch
      if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      buffer += ch
      continue
    }
    if (ch === '(') paren += 1
    else if (ch === ')') paren = Math.max(0, paren - 1)
    else if (ch === '[') bracket += 1
    else if (ch === ']') bracket = Math.max(0, bracket - 1)
    if (ch === ',' && paren === 0 && bracket === 0) {
      parts.push(normalizeSelector(buffer))
      buffer = ''
      continue
    }
    buffer += ch
  }
  parts.push(normalizeSelector(buffer))
  return parts.filter(Boolean)
}

function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '))
}

function nearestMedia(stack) {
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    if (stack[i].kind === 'media') return stack[i].query
  }
  return ''
}

function parseCss(text, file) {
  const source = stripComments(text)
  const rules = []
  const medias = []
  const stack = []
  let buffer = ''
  let line = 1
  let startLine = 1
  let quote = null
  let paren = 0

  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i]
    if (ch === '\n') {
      line += 1
      buffer += ch
      continue
    }
    if (quote) {
      if (ch === quote && source[i - 1] !== '\\') quote = null
      buffer += ch
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      buffer += ch
      continue
    }
    if (ch === '(') {
      paren += 1
      buffer += ch
      continue
    }
    if (ch === ')') {
      if (paren > 0) paren -= 1
      buffer += ch
      continue
    }
    if (paren > 0) {
      buffer += ch
      continue
    }
    if (ch === '{') {
      const raw = buffer.trim()
      buffer = ''
      if (!raw) {
        stack.push({ kind: 'at' })
      } else if (/^@media\b/i.test(raw)) {
        const query = normalizeSpace(raw)
        medias.push({ file, index: medias.filter((m) => m.file === file).length, query })
        stack.push({ kind: 'media', query })
      } else if (raw.startsWith('@')) {
        stack.push({ kind: 'at' })
      } else {
        const insideAt = stack.some((frame) => frame.kind === 'at')
        const selectors = splitSelectorList(raw)
        const rules = selectors.map((selector) => ({
          file,
          selector,
          media: nearestMedia(stack),
          line: startLine,
          declarations: [],
          skipped: insideAt,
        }))
        stack.push({ kind: 'ruleGroup', rules })
      }
      startLine = line
      continue
    }
    if (ch === '}') {
      const frame = stack.pop()
      if (frame?.kind === 'ruleGroup') {
        for (const rule of frame.rules) {
          if (!rule.skipped) rules.push(rule)
        }
      }
      buffer = ''
      startLine = line
      continue
    }
    if (ch === ';') {
      const frame = stack[stack.length - 1]
      if (frame?.kind === 'ruleGroup') {
        const declaration = buffer.trim()
        const colon = declaration.indexOf(':')
        if (colon > 0) {
          const prop = declaration.slice(0, colon).trim().toLowerCase()
          const value = normalizeSpace(declaration.slice(colon + 1).replace(/!important\s*$/i, ''))
          if (prop && value) {
            for (const rule of frame.rules) rule.declarations.push({ prop, value, line: startLine })
          }
        }
      }
      buffer = ''
      startLine = line
      continue
    }
    if (!buffer && !/\s/.test(ch)) startLine = line
    buffer += ch
  }
  return { rules, medias }
}

function linkOrder(html) {
  const files = []
  const re = /<link\b[^>]*>/gi
  for (const [tag] of html.matchAll(re)) {
    if (!/rel="stylesheet"/i.test(tag)) continue
    const href = tag.match(/href="([^"]+)"/i)?.[1]
    if (!href || /^(https?:)?\/\//.test(href)) continue
    const clean = href.split('?')[0].split('#')[0]
    if (!clean.startsWith('css/')) continue
    files.push(path.basename(clean))
  }
  return files
}

function parseFontPx(value) {
  const match = value.match(/^(-?\d+(?:\.\d+)?)px$/i)
  return match ? Number(match[1]) : null
}

function inlineStyleFindings(text, label) {
  const findings = []
  const re = /style="([^"]*)"/g
  for (const match of text.matchAll(re)) {
    const style = match[1]
    // 运行时拼接的几何样式（网格位置、进度宽度）由数据决定，无法迁进静态 CSS。
    if (/' \+|" \+|\$\{/.test(style)) continue
    const props = style
      .split(';')
      .map((part) => part.split(':')[0].trim().toLowerCase())
      .filter(Boolean)
    const layout = props.filter((prop) => LAYOUT_PROPS.includes(prop))
    if (!layout.length) continue
    const line = text.slice(0, match.index).split('\n').length
    findings.push({ file: label, line, props: layout })
  }
  return findings
}

function crossFileOverrides(order, parsed) {
  const byKey = new Map()
  for (const [index, file] of order.entries()) {
    for (const rule of parsed.get(file).rules) {
      for (const decl of rule.declarations) {
        const key = `${rule.media}\u0000${rule.selector}\u0000${decl.prop}`
        if (!byKey.has(key)) byKey.set(key, [])
        byKey.get(key).push({ file, index, value: decl.value, line: decl.line })
      }
    }
  }
  const findings = []
  for (const [key, entries] of byKey) {
    const [media, selector, prop] = key.split('\u0000')
    const files = new Map()
    for (const entry of entries) {
      if (isResponsiveEnd(entry.file)) continue
      if (!files.has(entry.file)) files.set(entry.file, [])
      files.get(entry.file).push(entry)
    }
    const names = [...files.keys()]
    for (let a = 0; a < names.length; a += 1) {
      for (let b = a + 1; b < names.length; b += 1) {
        const first = files.get(names[a])
        const second = files.get(names[b])
        for (const left of first) {
          for (const right of second) {
            if (left.value === right.value) continue
            const [before, after] = left.index < right.index ? [left, right] : [right, left]
            findings.push({
              key: `cross:${media}:${selector}:${prop}:${before.file}->${after.file}`,
              message: `${prop} 在 ${before.file}:${before.line} 为 "${before.value}"，被 ${after.file}:${after.line} 的 "${after.value}" 覆盖`,
            })
          }
        }
      }
    }
  }
  return findings
}

function sameFileDuplicates(parsed) {
  const findings = []
  for (const [file, result] of parsed) {
    const groups = new Map()
    for (const rule of result.rules) {
      for (const decl of rule.declarations) {
        const key = `${rule.media}\u0000${rule.selector}\u0000${decl.prop}`
        if (!groups.has(key)) groups.set(key, [])
        groups.get(key).push({ value: decl.value, line: decl.line })
      }
    }
    for (const [key, entries] of groups) {
      const values = new Set(entries.map((entry) => entry.value))
      if (values.size < 2) continue
      const [media, selector, prop] = key.split('\u0000')
      findings.push({
        key: `dup:${file}:${media}:${selector}:${prop}`,
        message: `${file} 同条件下重复声明 ${selector} 的 ${prop}：${entries.map((entry) => `:${entry.line} "${entry.value}"`).join(' vs ')}`,
      })
    }
  }
  return findings
}

function mediaOutside(order, parsed) {
  const findings = []
  for (const file of order) {
    if (isResponsiveEnd(file)) continue
    for (const media of parsed.get(file).medias) {
      findings.push({
        key: `media:${file}:${media.query}`,
        message: `${file}:${media.index} 出现 ${media.query}（媒体查询应集中在 ${RESPONSIVE_END}）`,
      })
    }
  }
  return findings
}

function rootOutsideTokens(order, parsed) {
  const findings = []
  for (const file of order) {
    if (file === 'tokens.css') continue
    for (const rule of parsed.get(file).rules) {
      if (/(^|,)\s*:root\b/.test(rule.selector)) {
        findings.push({
          key: `root:${file}:${rule.selector}`,
          message: `${file}:${rule.line} 的 ${rule.selector} 应在 tokens.css 内定义`,
        })
      }
    }
  }
  return findings
}

function undefinedVars(parsed) {
  const defined = new Set(JS_INJECTED_VARS)
  for (const result of parsed.values()) {
    for (const rule of result.rules) {
      for (const decl of rule.declarations) {
        if (decl.prop.startsWith('--')) defined.add(decl.prop)
      }
    }
  }
  const findings = []
  for (const [file, result] of parsed) {
    for (const rule of result.rules) {
      for (const decl of rule.declarations) {
        const re = /var\(\s*(--[a-z0-9-]+)\s*(,?)/gi
        for (const match of decl.value.matchAll(re)) {
          const name = match[1]
          const hasFallback = match[2] === ','
          if (hasFallback || defined.has(name)) continue
          findings.push({
            key: `var:${file}:${rule.selector}:${decl.prop}:${name}`,
            message: `${file}:${decl.line} ${rule.selector} 使用了未定义的 ${name}（无 fallback）`,
          })
        }
      }
    }
  }
  return findings
}

function smallFontSizes(order, parsed) {
  const findings = []
  for (const file of order) {
    for (const rule of parsed.get(file).rules) {
      for (const decl of rule.declarations) {
        if (decl.prop !== 'font-size') continue
        const px = parseFontPx(decl.value)
        if (px === null || px >= 11) continue
        findings.push({
          key: `small:${file}:${rule.media}:${rule.selector}:${decl.value}`,
          message: `${file}:${decl.line} ${rule.selector} font-size ${decl.value}`,
        })
      }
    }
  }
  return findings
}

function crossSheetSelectors(order, parsed) {
  const map = new Map()
  for (const file of order) {
    for (const rule of parsed.get(file).rules) {
      if (!map.has(rule.selector)) map.set(rule.selector, new Set())
      map.get(rule.selector).add(file)
    }
  }
  const duplicated = [...map.entries()].filter(([, files]) => files.size > 1)
  return {
    total: duplicated.length,
    onlyResponsiveEnd: duplicated.filter(([, files]) => [...files].every((file) => isResponsiveEnd(file) || [...files].length === 1)).length,
    nonResponsive: duplicated.filter(([, files]) => [...files].some((file) => !isResponsiveEnd(file)) && [...files].filter((file) => !isResponsiveEnd(file)).length > 1),
  }
}

async function loadBaseline() {
  try {
    return JSON.parse(await readFile(BASELINE, 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

function compare(findings, baselineKeys, level, label) {
  const active = new Map(findings.map((finding) => [finding.key, finding]))
  const fresh = [...active.values()].filter((finding) => !baselineKeys.has(finding.key))
  const stale = [...baselineKeys].filter((key) => !active.has(key))
  return { level, label, fresh, stale, count: active.size }
}

function printSection(result) {
  const title = `${result.level === 'error' ? 'ERROR' : 'WARN'} · ${result.label}`
  console.log(`\n${title}：新增 ${result.fresh.length}｜基线内 ${result.count - result.fresh.length}｜可清理 ${result.stale.length}`)
  for (const finding of result.fresh) console.log(`  [新增] ${finding.message ?? finding.key}`)
  if (result.stale.length) console.log(`  [基线已清理] ${result.stale.slice(0, 5).join('；')}${result.stale.length > 5 ? ' …' : ''}`)
}

async function main() {
  const html = await readFile(INDEX, 'utf8')
  const order = linkOrder(html)
  if (!order.length) throw new Error('index.html 中没有找到 css/ 样式表引用')

  const parsed = new Map()
  for (const file of order) {
    parsed.set(file, parseCss(await readFile(path.join(WORKBENCH, 'css', file), 'utf8'), file))
  }

  const appText = await readFile(APP, 'utf8')
  const e1 = crossFileOverrides(order, parsed)
  const e2 = mediaOutside(order, parsed)
  const e3 = sameFileDuplicates(parsed)
  const e4 = rootOutsideTokens(order, parsed)
  const e5 = undefinedVars(parsed)
  const w1 = smallFontSizes(order, parsed)
  const inlineIndex = inlineStyleFindings(html, 'index.html')
  const inlineApp = inlineStyleFindings(appText, 'js/app.js')
  const inlineModules = []
  for (const dir of APP_MODULE_DIRS) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.js')) continue
      const label = path.relative(WORKBENCH, path.join(dir, entry.name)).split(path.sep).join('/')
      inlineModules.push(...inlineStyleFindings(await readFile(path.join(dir, entry.name), 'utf8'), label))
    }
  }
  const w3 = crossSheetSelectors(order, parsed)

  if (process.argv.includes('--write-baseline')) {
    const baseline = {
      '_comment': '样式静态检查基线。清理一条就从这里删一条；只允许缩小。生成命令：node sites/jeeweave/tests/check-workbench-css.mjs --write-baseline',
      e1: e1.map((finding) => finding.key).sort(),
      e2: Object.fromEntries([...new Set(e2.map((finding) => finding.key))].sort().map((key) => [key, e2.filter((finding) => finding.key === key).length])),
      e3: e3.map((finding) => finding.key).sort(),
      e4: e4.map((finding) => finding.key).sort(),
      e5: e5.map((finding) => finding.key).sort(),
      w1: w1.map((finding) => finding.key).sort(),
      w2: { 'index.html': inlineIndex.length, 'js/app.js': inlineApp.length, 'js/app/**': inlineModules.length },
      w3: { total: w3.total, nonResponsive: w3.nonResponsive.length },
    }
    await writeFile(BASELINE, `${JSON.stringify(baseline, null, 2)}\n`)
    console.log(`基线已写入 ${path.relative(SITE, BASELINE)}`)
    console.log(`E1 ${e1.length}｜E2 ${e2.length}｜E3 ${e3.length}｜E4 ${e4.length}｜E5 ${e5.length}｜W1 ${w1.length}｜W2 ${inlineIndex.length + inlineApp.length}｜W3 ${w3.total}`)
    return
  }

  const baseline = await loadBaseline()
  if (!baseline) {
    console.error('缺少基线文件 workbench-css-baseline.json；先运行 --write-baseline 并审查输出。')
    process.exitCode = 1
    return
  }

  const results = [
    compare(e1, new Set(baseline.e1), 'error', 'E1 跨样式表同条件覆盖'),
    compare(e3, new Set(baseline.e3), 'error', 'E3 同文件重复声明'),
    compare(e4, new Set(baseline.e4), 'error', 'E4 :root 位置'),
    compare(e5, new Set(baseline.e5), 'error', 'E5 未定义变量'),
    compare(w1, new Set(baseline.w1), 'warn', 'W1 字号 < 11px'),
  ]

  const e2Baseline = baseline.e2 ?? {}
  const e2Groups = new Map()
  for (const finding of e2) {
    if (!e2Groups.has(finding.key)) e2Groups.set(finding.key, [])
    e2Groups.get(finding.key).push(finding)
  }
  const e2Fresh = [...e2Groups].filter(([key, list]) => list.length > Number(e2Baseline[key] ?? 0)).map(([, list]) => list[0])
  const e2Stale = Object.keys(e2Baseline).filter((key) => !e2Groups.has(key))

  console.log('参赛工作台 CSS 静态检查')
  console.log(`样式顺序：${order.join(' → ')}`)
  for (const result of results) printSection(result)

  console.log(`\nERROR · E2 媒体查询外置：新增 ${e2Fresh.length}｜基线条目 ${Object.keys(e2Baseline).length}｜可清理 ${e2Stale.length}`)
  for (const finding of e2Fresh) console.log(`  [新增] ${finding.message}`)

  const w2IndexCount = inlineIndex.length
  const w2AppCount = inlineApp.length
  const w2ModuleCount = inlineModules.length
  const w2Baseline = baseline.w2 ?? {}
  const w2New = (w2IndexCount > (w2Baseline['index.html'] ?? 0) ? 1 : 0) +
    (w2AppCount > (w2Baseline['js/app.js'] ?? 0) ? 1 : 0) +
    (w2ModuleCount > (w2Baseline['js/app/**'] ?? 0) ? 1 : 0)
  console.log(`\nWARN · W2 内联布局样式：index.html ${w2IndexCount}（基线 ${w2Baseline['index.html'] ?? 0}）｜app.js ${w2AppCount}（基线 ${w2Baseline['js/app.js'] ?? 0}）｜js/app/** ${w2ModuleCount}（基线 ${w2Baseline['js/app/**'] ?? 0}）｜超基线文件 ${w2New}`)

  const w3Info = `选择器跨表重复 ${w3.total}（其中仅 responsive-end.css 参与 ${w3.total - w3.nonResponsive.length}，非窄屏横向撞车 ${w3.nonResponsive.length}）`
  console.log(`\nINFO · W3 ${w3Info}`)
  if (w3.nonResponsive.length) {
    for (const [selector, files] of w3.nonResponsive) console.log(`  ${selector} → ${[...files].join(' + ')}`)
  }

  const errors = results.filter((result) => result.level === 'error').reduce((sum, result) => sum + result.fresh.length, 0) + e2Fresh.length
  const warnings = results.filter((result) => result.level === 'warn').reduce((sum, result) => sum + result.fresh.length, 0) + w2New
  console.log(`\n结果：错误 ${errors}｜警告 ${warnings}`)
  if (errors > 0) process.exitCode = 1
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})