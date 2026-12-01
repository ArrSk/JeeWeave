import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const files = new Map([
  ['/', ['acceptance/index.html', 'text/html']],
  ['/acceptance/style.css', ['acceptance/style.css', 'text/css']],
  ...['acceptance/app.mjs', 'acceptance/example.mjs', 'src/base.mjs', 'src/workbench-host.mjs', 'src/plugin-runtime.mjs']
    .map(file => [`/${file}`, [file, 'text/javascript']]),
]);
const port = Number(process.argv[2] || 5298);
const server = createServer(async (request, response) => {
  const asset = request.method === 'GET' && files.get(request.url);
  if (!asset) {
    response.writeHead(404).end();
    return;
  }
  try {
    const [file, type] = asset;
    const data = await readFile(new URL(`../${file}`, import.meta.url));
    response.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store' }).end(data);
  } catch {
    response.writeHead(500).end('无法读取验收页资源。');
  }
});
server.listen(port, '127.0.0.1', () => {
  console.log(`共享基座验收页 http://127.0.0.1:${server.address().port}/`);
});
