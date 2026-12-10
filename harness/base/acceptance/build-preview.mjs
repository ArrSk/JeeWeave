import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = file => readFile(new URL(file, root), 'utf8');
const modules = [
  'src/workbench-host.mjs',
  'src/plugin-runtime.mjs',
  'src/base.mjs',
  'acceptance/example.mjs',
  'acceptance/app.mjs',
];
const [html, css, ...sources] = await Promise.all([
  read('acceptance/index.html'),
  read('acceptance/style.css'),
  ...modules.map(read),
]);
// These modules intentionally use only single-line, named imports between these files.
const script = sources.map(code => code.replace(/^import \{[^\r\n]+\} from '[^'\r\n]+';\r?\n/gm, '')).join('\n');
const preview = html
  .replace('<link rel="stylesheet" href="/acceptance/style.css">', () => `<style>\n${css}</style>`)
  .replace('<script type="module" src="/acceptance/app.mjs"></script>', () => `<script type="module">\n${script}</script>`);
await writeFile(new URL('acceptance/preview.html', root), preview);
