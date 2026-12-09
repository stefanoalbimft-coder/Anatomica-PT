// Anatomica PT — stable worker URL. Bump RELEASE and HTML marker for each release.
const RELEASE='5.3';
const PREFIX='anatomica-pt-pwa:'+new URL(self.registration.scope).pathname+':';
const CACHE=PREFIX+RELEASE;
const root=new URL(self.registration.scope);
const asset=n=>new URL(n,root).href;
const HOME=asset('index.html');
const ASSETS=['manifest.webmanifest','icon-192.png','icon-512.png'].map(asset);
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 const response=await fetch(HOME+'?release='+encodeURIComponent(RELEASE),{cache:'reload'});
 if(!response.ok||!(await response.clone().text()).includes('name="anatomica-release" content="'+RELEASE+'"'))throw Error('Release HTML non ancora pubblicata');
 await cache.put(HOME,response);
 await cache.addAll(ASSETS.map(url=>new Request(url,{cache:'reload'})));
 // No skipWaiting here: an open app must explicitly authorize a safe update.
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
 if(req.mode==='navigate'&&(u.pathname===root.pathname||u.pathname===new URL(HOME).pathname)){
  event.respondWith((async()=>{const cache=await caches.open(CACHE);return await cache.match(HOME)||fetch(req);})());return;
 }
 if(ASSETS.includes(u.origin+u.pathname))event.respondWith((async()=>{const cache=await caches.open(CACHE);return await cache.match(u.origin+u.pathname)||fetch(req);})());
});
