const VERSION='20261124-3'
const CACHE=`jeeweave-shell-${VERSION}`
const FILES=['./','./index.html',...['workbench-commands.js','concept.js','tokens.css','concept.css','workbench-refinement.css','install.js'].map(file=>`./${file}?v=${VERSION}`),'./manifest.webmanifest','./assets/app-icon.svg','./assets/icon-192.png','./assets/icon-512.png']
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES))))
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('jeeweave-shell-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())))
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url)
 if(event.request.method!=='GET'||url.origin!==location.origin||!url.href.startsWith(self.registration.scope))return
 event.respondWith(fetch(event.request).then(response=>{if(response.ok&&FILES.some(file=>new URL(file,self.registration.scope).href===url.href)){const copy=response.clone();event.waitUntil(caches.open(CACHE).then(cache=>cache.put(event.request,copy)))}return response}).catch(()=>caches.match(event.request).then(cached=>cached||(event.request.mode==='navigate'?caches.match('./index.html'):Response.error()))))
})
