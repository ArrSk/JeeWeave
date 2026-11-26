/**
 * Assemble the static Qoder Sites bundle for the competition edition.
 *
 * Entry layout (2026-11-24 起):
 *   /            → 新版工作台（sites/jeeweave/workbench/）
 *   /classic/    → 旧版参赛页（sites/jeeweave/concept/），保留用于对照与回退
 *   /about/      → 设计说明（sites/jeeweave/demo/）
 *
 * Source of truth 分别在 workbench/、concept/ 和 demo/。
 * 生成目录 dist/ 不保留手改，改源码后重新构建。
 */
import { readdir, mkdir, copyFile, rm, rename } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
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

// 旧版原样保留在 /classic/，便于对照和回退
await copyDirectory(CLASSIC, CLASSIC_OUT)

// 根路径 /shots/ 保留参赛帖引用的截图
await copyDirectory(path.join(CLASSIC, 'shots'), SHOTS_OUT)

// The explainer keeps its own relative assets and links back to the concept
// demo with ../; the competition edition ships no other pages.
await copyDirectory(DEMO, ABOUT)

const files = await readdir(DIST)
console.log(`site bundle ready: ${DIST} (${files.length} entries, classic preserved)`)

