// Anatomica PT — stable worker URL. Bump RELEASE and HTML marker for each release.
const RELEASE='5.6';
const PREFIX='anatomica-pt-pwa:'+new URL(self.registration.scope).pathname+':';
const CACHE=PREFIX+RELEASE;
const root=new URL(self.registration.scope);
const asset=n=>new URL(n,root).href;
// Cloudflare redirects index.html to the directory URL. Cache the canonical URL.
const HOME=root.href;
const LEGACY=asset('index.html');
const ASSETS=['manifest.webmanifest','icon-192.png','icon-512.png'].map(asset);
async function loadHome(){
 const url=new URL(HOME);url.searchParams.set('release',RELEASE);
 const response=await fetch(url.href,{cache:'reload',redirect:'follow'});
 if(!response.ok||new URL(response.url).origin!==root.origin||!['text/html','application/xhtml+xml'].some(t=>(response.headers.get('Content-Type')||'').includes(t)))throw Error('Pagina non disponibile');
 const html=await response.text();
 if(!html.includes('name="anatomica-release" content="'+RELEASE+'"'))throw Error('Release HTML non ancora pubblicata');
 // A followed redirect must never be returned as a navigation response in Safari.
 // Store a new, non-redirected response; keep applicable security headers.
 const headers=new Headers(response.headers);
 for(const name of ['content-encoding','content-length','transfer-encoding','location','etag','last-modified','content-range'])headers.delete(name);
 return new Response(html,{status:200,headers});
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 await cache.put(HOME,await loadHome());
 await cache.addAll(ASSETS.map(url=>new Request(url,{cache:'reload'})));
 // One-time repair: the old worker may prevent its own UI from opening.
 // Activate without forcing any open page to reload or clearing localStorage.
 // Future releases should again wait for PT_ACTIVATE as in 5.5.
 await self.skipWaiting();
})()));
self.addEventListener('message',event=>{
 if(event.data?.type==='PT_VERSION')event.ports[0]?.postMessage({version:RELEASE});
 if(event.data?.type==='PT_ACTIVATE')event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 const keys=await caches.keys();await Promise.all(keys.filter(k=>k.startsWith(PREFIX)&&k!==CACHE).map(k=>caches.delete(k)));await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
 const req=event.request,u=new URL(req.url);if(req.method!=='GET'||u.origin!==root.origin)return;
 if(req.mode==='navigate'&&(u.pathname===root.pathname||u.pathname===new URL(LEGACY).pathname)){
  event.respondWith((async()=>{
   const cache=await caches.open(CACHE);const cached=await cache.match(HOME);
   if(cached&&cached.ok&&!cached.redirected)return cached;
   try{const response=await loadHome();await cache.put(HOME,response.clone());return response;}
   catch(_){return new Response('Anatomica PT: connessione o aggiornamento non disponibile. Riprova con Internet attivo.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});}
  })());return;
 }
 if(ASSETS.includes(u.origin+u.pathname))event.respondWith((async()=>{const cache=await caches.open(CACHE);return await cache.match(u.origin+u.pathname)||fetch(req);})());
});
