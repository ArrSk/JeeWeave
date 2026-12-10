/**
 * Assemble the static Qoder Sites bundle for the competition edition.
 *
 * Entry layout (2026-11-24 起):
 *   /            → 新版工作台（sites/jeeweave/workbench/）
 *   /classic/    → 旧版参赛页（sites/jeeweave/concept/），保留用于对照与回退
 *   /about/      → 设计说明（sites/jeeweave/demo/）
 *   /teacher/    → 教师体验页（sites/jeeweave/teacher/）
 *
 * Source of truth 分别在 workbench/、concept/、demo/ 和 teacher/。
 * 生成目录 dist/ 不保留手改，改源码后重新构建。
 */
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readdir, mkdir, copyFile, rm, rename, readFile, writeFile, stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import path from 'node:path'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SITE = path.join(ROOT, 'sites', 'jeeweave')
const WORKBENCH = path.join(SITE, 'workbench')
const CLASSIC = path.join(SITE, 'concept')
const DEMO = path.join(SITE, 'demo')
const DIST = path.join(SITE, 'dist')
const ABOUT = path.join(DIST, 'about')
const CLASSIC_OUT = path.join(DIST, 'classic')
// 参赛帖使用根路径 /shots/ 的绝对图片地址；旧版截图同时留在根上
const SHOTS_OUT = path.join(DIST, 'shots')

async function copyDirectory(source, target) {
  await mkdir(target, { recursive: true })
  for (const entry of await readdir(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name)
    const to = path.join(target, entry.name)
    if (entry.isDirectory()) await copyDirectory(from, to)
    else await copyFile(from, to)
  }
}

const localModel = process.env.JEEWEAVE_SITE_MODEL_DIR
const weights = 'onnx/model_q4f16.onnx'
if (localModel) {
  const modelFile = path.join(localModel, weights)
  if ((await stat(modelFile)).size !== 569789750) throw new Error('本地模型权重不完整')
  const checksum = createHash('sha256')
  for await (const chunk of createReadStream(modelFile)) checksum.update(chunk)
  if (checksum.digest('hex') !== '9e33a5911974174761d0dfdcc0bec975d9c45af0eae5e9eb647b8ba9442a8f91') {
    throw new Error('本地模型权重与固定版本校验值不匹配')
  }
  for (const name of ['config.json', 'generation_config.json', 'tokenizer.json', 'tokenizer_config.json']) {
    JSON.parse(await readFile(path.join(localModel, name), 'utf8'))
  }
  await stat(path.join(localModel, 'chat_template.jinja'))
}

// Windows occasionally keeps the previous output open (indexer or a preview
// server); renaming frees the name even when deletion has to wait.
try {
  await rm(DIST, { recursive: true, force: true })
} catch {
  const stale = `${DIST}-stale-${Date.now()}`
  await rename(DIST, stale)
  await rm(stale, { recursive: true, force: true }).catch(() => {})
}
await mkdir(DIST, { recursive: true })

// 新版作为站点根入口；只复制公开产物，预览脚本等开发文件不进包
await copyFile(path.join(WORKBENCH, 'index.html'), path.join(DIST, 'index.html'))
await copyFile(path.join(WORKBENCH, 'manifest.webmanifest'), path.join(DIST, 'manifest.webmanifest'))
await copyDirectory(path.join(WORKBENCH, 'assets'), path.join(DIST, 'assets'))
await copyDirectory(path.join(WORKBENCH, 'css'), path.join(DIST, 'css'))
await copyDirectory(path.join(WORKBENCH, 'js'), path.join(DIST, 'js'))
await copyDirectory(path.join(WORKBENCH, 'shots'), SHOTS_OUT)

// Load the browser runtime on demand from this origin. The model is a separate,
// versioned download and never needs to be uploaded as part of the site bundle.
const require = createRequire(import.meta.url)
const transformerRoot = path.resolve(path.dirname(require.resolve('@huggingface/transformers')), '..')
const runtimeOut = path.join(DIST, 'assets', 'assistant-runtime')
await mkdir(runtimeOut, { recursive: true })
for (const name of ['transformers.min.js', 'ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.wasm']) {
  await copyFile(path.join(transformerRoot, 'dist', name), path.join(runtimeOut, name))
}
await copyFile(path.join(transformerRoot, 'LICENSE'), path.join(runtimeOut, 'LICENSE'))

if (localModel) {
  const revision = '558750086ed49d78cb701ed6fa85af33fd16453f'
  const modelOut = path.join(DIST, 'assets', 'assistant-models', revision, 'onnx-community', 'Qwen3-0.6B-ONNX')
  await mkdir(path.join(modelOut, 'onnx'), { recursive: true })
  for (const name of ['config.json', 'generation_config.json', 'tokenizer.json', 'tokenizer_config.json', 'chat_template.jinja', weights]) {
    await copyFile(path.join(localModel, name), path.join(modelOut, name))
  }
}

// 旧版原样保留在 /classic/，便于对照和回退
await copyDirectory(CLASSIC, CLASSIC_OUT)

// 根路径 /shots/ 保留参赛帖引用的截图
await copyDirectory(path.join(CLASSIC, 'shots'), SHOTS_OUT)

// Both explainer pages keep their own relative assets.
await copyDirectory(DEMO, ABOUT)
const teacherOut = path.join(DIST, 'teacher')
await mkdir(teacherOut, { recursive: true })
await copyFile(path.join(SITE, 'teacher', '几微-教师体验.html'), path.join(teacherOut, 'index.html'))

const shortHash = (buffer) => createHash('sha256').update(buffer).digest('hex').slice(0, 8)

// 只在 dist 上给 workbench 产物打缓存戳和版本号；源码保持人工可读。
async function stampWorkbench() {
  const indexPath = path.join(DIST, 'index.html')
  const html = await readFile(indexPath, 'utf8')
  const hashes = new Map()
  const cssOrder = []
  const jsOrder = []
  const assetHash = async (relative) => {
    if (!hashes.has(relative)) {
      hashes.set(relative, shortHash(await readFile(path.join(DIST, relative))))
    }
    return hashes.get(relative)
  }

  let cursor = 0
  let output = ''
  for (const match of html.matchAll(/<(link|script)\b[^>]*>/gi)) {
    output += html.slice(cursor, match.index)
    let tag = match[0]
    const isLink = match[1].toLowerCase() === 'link'
    const pattern = isLink ? /href="(css\/[^"?]+)(?:\?[^"]*)?"/i : /src="(js\/[^"?]+)(?:\?[^"]*)?"/i
    const asset = tag.match(pattern)
    if (asset) {
      const relative = asset[1]
      const hash = await assetHash(relative)
      tag = tag.replace(pattern, `${isLink ? 'href' : 'src'}="${relative}?v=${hash}"`)
      if (isLink) cssOrder.push(relative)
      else jsOrder.push(relative)
    }
    output += tag
    cursor = match.index + match[0].length
  }
  output += html.slice(cursor)

  const aggregate = createHash('sha256')
  for (const relative of [...cssOrder, ...jsOrder, 'js/app/assistant-model.js']) {
    aggregate.update(await readFile(path.join(DIST, relative)))
  }
  aggregate.update(localModel ? 'site-model:5587500' : 'external-model:5587500')
  const now = new Date()
  const day = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
  const version = `v${day}-${aggregate.digest('hex').slice(0, 8)}`

  if (!/<b class="build-tag">[^<]*<\/b>/.test(output)) {
    throw new Error('dist/index.html 缺少 build-tag')
  }
  output = output.replace(/<b class="build-tag">[^<]*<\/b>/, `<b class="build-tag">${version}</b>`)

  if (!/data-build-version[^>]*>[^<]*<\/span>/.test(output)) {
    throw new Error('dist/index.html 缺少 data-build-version 版本行')
  }
  output = output.replace(/(<span[^>]*data-build-version[^>]*>)[^<]*(<\/span>)/, `$1${version}$2`)

  if (localModel) output = output.replace('<option value="site" hidden disabled>', '<option value="site" selected>')
  await writeFile(indexPath, output)
  console.log(`workbench stamped: ${version} (${cssOrder.length} css, ${jsOrder.length} js, ${hashes.size} assets)`)
}

await stampWorkbench()

const files = await readdir(DIST)
console.log(`site bundle ready: ${DIST} (${files.length} entries, classic preserved)`)

