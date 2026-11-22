/**
 * Assemble the static Qoder Sites bundle for the competition edition.
 *
 * The concept demo is the entry at the bundle root and the design explainer
 * lives under /about/. Source of truth stays in sites/jeeweave/concept/ and
 * sites/jeeweave/demo/. The generated sites/jeeweave/dist directory is what
 * gets published, so edits there do not survive a rebuild.
 */
import { readdir, mkdir, copyFile, rm, rename } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SITE = path.join(ROOT, 'sites', 'jeeweave')
const CONCEPT = path.join(SITE, 'concept')
const DEMO = path.join(SITE, 'demo')
const DIST = path.join(SITE, 'dist')
const ABOUT = path.join(DIST, 'about')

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
await copyDirectory(CONCEPT, DIST)

// The explainer keeps its own relative assets and links back to the concept
// demo with ../; the competition edition ships no other pages.
await copyDirectory(DEMO, ABOUT)

const files = await readdir(DIST)
console.log(`site bundle ready: ${DIST} (${files.length} entries)`)
