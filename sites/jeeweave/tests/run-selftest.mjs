import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import electron from 'electron'
import { startPreview } from '../preview.mjs'

const tests = await realpath(fileURLToPath(new URL('.', import.meta.url)))
const output = await mkdtemp(path.join(tests, '.selftest-'))
let server

// pnpm 会把附加参数原样追加到命令末尾，所以 `pnpm site:test:ui:only A,D`
// 到这里的形态是裸的位置参数 `A,D`，而不是 selftest 认识的 `--only=A,D`。
// 这里就地归一化，避免再多套一层转发脚本。
const SECTIONS = ['A', 'B', 'C', 'D', 'H4', 'E', 'F', 'G', 'H', 'H2', 'H3', 'J', 'K', 'L', 'M', 'N', 'I']
const passthrough = process.argv.slice(2)
const positional = passthrough.filter((arg) => !arg.startsWith('--'))
const selection = positional
  .flatMap((value) => value.split(/[,，\s]+/))
  .map((name) => name.trim().toUpperCase())
  .filter(Boolean)
const unknown = selection.filter((name) => !SECTIONS.includes(name))
if (unknown.length) {
  console.error(`未知分段：${unknown.join(', ')}`)
  console.error(`可用分段：${SECTIONS.join(', ')}`)
  process.exit(2)
}
const normalized = [
  ...passthrough.filter((arg) => arg.startsWith('--')),
  ...(selection.length ? [`--only=${selection.join(',')}`] : []),
]
if (selection.length) console.log(`只跑：${selection.join(', ')}`)

try {
  server = await startPreview(0)
  const env = {
    ...process.env,
    JEEWEAVE_SITE_TEST_OUTPUT: output,
    JEEWEAVE_SITE_TEST_URL: `http://127.0.0.1:${server.address().port}/index.html`,
  }
  delete env.ELECTRON_RUN_AS_NODE
  const child = spawn(electron, [path.join(tests, 'selftest-workbench.cjs'), ...normalized], {
    env,
    stdio: 'inherit',
    windowsHide: true,
  })
  const [code, signal] = await once(child, 'close')
  const result = await readFile(path.join(output, 'results.txt'), 'utf8').catch((error) => {
    if (error.code !== 'ENOENT') throw error
    return ''
  })
  const summary = result.match(/^通过 \d+ \/ 失败 \d+ \/ 提示 \d+$/m)?.[0]
  if (code === 0 && summary) {
    console.log(summary)
  } else {
    console.error(result.trim() || 'Electron 未生成完整自测结果。')
    console.error(`Electron 退出状态 ${signal ?? code}`)
    process.exitCode = 1
  }
} finally {
  if (server) await new Promise((resolve) => server.close(resolve))
  if (path.dirname(await realpath(output)) !== tests) {
    throw new Error(`自测输出目录超出测试目录：${output}`)
  }
  await rm(output, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
