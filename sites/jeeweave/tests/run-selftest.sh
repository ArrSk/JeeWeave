#!/usr/bin/env bash
# 一次性完整自测：构建 → 起服务 → Electron 全量交互测试 → 汇总
set -u
cd "E:/CodeAndProj/JeeWeave"

OUT="E:/CodeAndProj/JeeWeave/sites/jeeweave/workbench/.selftest"
rm -rf "$OUT"
mkdir -p "$OUT"

echo "=== 1. 构建 ==="
node scripts/build-site.mjs > /dev/null 2>&1
echo "  完成"

echo "=== 2. 启动服务 ==="
cd "sites/jeeweave/dist"
node -e "
const http=require('http'),fs=require('fs'),path=require('path');
const ROOT=process.cwd();
const MIME={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.json':'application/json'};
const s=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/')p='/index.html';const f=path.join(ROOT,p);fs.readFile(f,(e,d)=>{if(e){r.writeHead(404);return r.end('nf')}r.writeHead(200,{'Content-Type':MIME[path.extname(f).toLowerCase()]||'application/octet-stream','Cache-Control':'no-store'});r.end(d)})});
s.listen(8794,'127.0.0.1',()=>console.log('ready'));
setTimeout(()=>{s.close();process.exit(0)}, 400000);
" > /dev/null 2>&1 &
SP=$!
sleep 2
curl -s -o /dev/null --max-time 5 http://127.0.0.1:8794/index.html && echo "  服务就绪" || { echo "  服务启动失败"; kill $SP; exit 1; }

echo "=== 3. 运行交互自测 ==="
cd "E:/CodeAndProj/JeeWeave/sites/jeeweave/workbench"
sed -i 's|127.0.0.1:879[0-9]|127.0.0.1:8794|g' .selftest.cjs
unset ELECTRON_RUN_AS_NODE
E="E:/CodeAndProj/JeeWeave/node_modules/.pnpm/electron@44.7.0_supports-color@7.2.0/node_modules/electron/dist/electron.exe"

# 输出直接写文件，避免管道 SIGPIPE
"$E" .selftest.cjs > "$OUT/electron-stdout.txt" 2>&1
TEST_EXIT=$?

cd "E:/CodeAndProj/JeeWeave"
kill $SP 2>/dev/null; wait $SP 2>/dev/null

echo "=== 4. 结果 ==="
cat "$OUT/results.txt" 2>/dev/null || echo "  无结果文件"
echo ""
echo "  Electron 退出码: $TEST_EXIT"
echo "=== 5. 截图 ==="
ls "$OUT"/*.png 2>/dev/null | wc -l | xargs echo "  截图数:"

exit $TEST_EXIT
