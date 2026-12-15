// Check source inventory, local documentation links, and packaged runtime inputs.
//
// 文档索引按目录覆盖校验（index 只描述各目录职责），因此新增文件只要落在既有目录约定内即可，
// 不再需要逐文件维护索引。目录之外的文件必须出现在索引里，以提醒把它归入合适位置。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const files = [...new Set(execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean))].filter((file) => fs.existsSync(file));
const index = fs.readFileSync('docs/文件用途索引.md', 'utf8');

// 索引用反引号列出「目录前缀」或「具体文件」，两者都算已覆盖。
// 判定完全依据磁盘：存在的目录按目录覆盖；其余按文件精确匹配。
const indexedPaths = [...index.matchAll(/`([^`]+)`/g)].map((match) => match[1].trim().replace(/\/$/, '')).filter(Boolean);
const isExistingDir = (token) => fs.existsSync(token) && fs.statSync(token).isDirectory();
const indexedDirs = indexedPaths.filter(isExistingDir);
const indexedFiles = new Set(
  [...index.matchAll(/\]\(([^)]+)\)/g)]
    .map((match) => path.resolve(root, 'docs', decodeURIComponent(match[1].split('#')[0])))
    .concat(indexedPaths.filter((token) => !isExistingDir(token)).map((token) => path.resolve(root, token))),
);

const isCovered = (file) =>
  indexedFiles.has(path.resolve(root, file)) || indexedDirs.some((dir) => file === dir || file.startsWith(dir + '/'));

const absent = files.filter((file) => !isCovered(file));
if (absent.length) throw Error('Files absent from index: ' + absent.join(', '));

// 文档分层约定：日期只允许出现在 history/、archive/、competition/ 内的文件名里。
const datedOutsideHistory = files.filter(
  (file) => file.startsWith('docs/') && /\.md$/.test(file) && !/^docs\/(history|archive|competition)\//.test(file) && /\d{4}-\d{2}-\d{2}/.test(path.basename(file)),
);
if (datedOutsideHistory.length) throw Error('Dated docs outside history/archive/competition: ' + datedOutsideHistory.join(', '));

let links = 0;
const brokenLinks = [];
for (const file of files.filter((file) => file.endsWith('.md'))) {
  const content = fs.readFileSync(file, 'utf8');
  for (const match of content.matchAll(/\]\(([^)\s]+)\)/g)) {
    const link = match[1];
    if (/^(https?:|mailto:|#)/.test(link)) continue;
    const target = decodeURIComponent(link.split('#')[0]);
    if (!fs.existsSync(path.resolve(root, path.dirname(file), target))) brokenLinks.push({ file, link });
    links++;
  }
}

const packageJson = JSON.parse(fs.readFileSync('package.json', 'utf8'));
for (const file of packageJson.build.files) {
  if (!fs.existsSync(file)) throw Error('Missing packaging input: ' + file);
  if (!/\.(?:m?js|cjs)$/.test(file)) continue;
  const code = fs.readFileSync(file, 'utf8');
  for (const match of code.matchAll(/(?:from\s*|require\(|import\()['"](\.[^'"]+)['"]/g)) {
    const target = path.relative(root, path.resolve(path.dirname(file), match[1])).replaceAll('\\', '/');
    if (file.startsWith('shared/packages/features/') && !target.startsWith('shared/packages/')) {
      throw Error('Shared business module depends on a client: ' + file + ' -> ' + target);
    }
    if (!packageJson.build.files.includes(target)) throw Error('Runtime dependency absent from whitelist: ' + target);
  }
}

// Markdown 链接检查不会覆盖原型的资源引用或文档里的可执行命令。
let htmlReferences = 0;
const packaged = new Set(packageJson.build.files);
const desktopEntry = 'apps/desktop/prototype.html';
for (const file of files) {
  if (file === desktopEntry || (file.startsWith('design/') && file.endsWith('.html'))) {
    const html = fs.readFileSync(file, 'utf8');
    for (const [, url] of html.matchAll(/<(?:link|script|img|a)\b[^>]*?\s(?:href|src)=["']([^"']+)["']/gi)) {
      if (/^(?:[a-z]+:|#|\/\/)/i.test(url) || url.includes('${')) continue;
      const target = path.relative(root, path.resolve(path.dirname(file), decodeURIComponent(url.split(/[?#]/)[0]))).replaceAll('\\', '/');
      if (!files.includes(target)) throw Error('Missing HTML dependency: ' + file + ' -> ' + target);
      if (file === desktopEntry && !packaged.has(target)) throw Error('Desktop resource absent from whitelist: ' + target);
      htmlReferences++;
    }
  }
  if (!file.endsWith('.md') || /^(docs\/(history|archive)\/|showcases\/)/.test(file)) continue;
  const stale = fs.readFileSync(file, 'utf8').match(/(?:\bnode(?: --test)?|[ -]File)\s+(?:desktop|mobile|web)\/[\w./*-]+/);
  if (stale) throw Error('Outdated command in ' + file + ': ' + stale[0]);
}

const bad = files.filter((file) => /(^|\/)(node_modules|\.cache|backups|release|dist|desktop\/data|apps\/desktop\/data|accounts\.local)(\/|$)|\.(?:exe|asar|db|sqlite|key|pfx|pem)$/.test(file));
if (bad.length) throw Error('Generated/private source candidates: ' + bad.join(', '));
if (brokenLinks.length) throw Error('Broken local documentation links: ' + JSON.stringify(brokenLinks));

console.log(
  JSON.stringify({
    files: files.length,
    localLinks: links,
    htmlReferences,
    brokenLinks,
    packagingInputs: packageJson.build.files.length,
    indexCoverage: 'directory',
    indexedDirs: indexedDirs.length,
    privatePaths: 'excluded',
  }),
);
