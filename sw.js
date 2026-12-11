// Anatomica PT 5.7: network-first, canonical HTML, offline fallback.
const RELEASE='5.7';
const root=new URL(self.registration.scope);
const PREFIX='anatomica-pt-pwa:'+root.pathname+':';
const CACHE=PREFIX+RELEASE;
const HOME=root.href;
const LEGACY=new URL('index.html',root).pathname;
const ASSETS=['manifest.webmanifest','icon-192.png','icon-512.png'].map(n=>new URL(n,root).href);
const marker='name="anatomica-release" content="'+RELEASE+'"';
async function freshHome(){
 const r=await fetch(HOME,{cache:'no-store',redirect:'follow'});
 if(!r.ok||!r.url||new URL(r.url).origin!==root.origin||!(r.headers.get('Content-Type')||'').includes('text/html'))throw Error('HTML non disponibile');
 const html=await r.text();
 if(!html.includes('name="anatomica-release"'))throw Error('Pagina non riconosciuta');
 const headers=new Headers(r.headers);
 for(const name of ['content-encoding','content-length','transfer-encoding','location','etag','last-modified','content-range'])headers.delete(name);
 return {response:new Response(html,{status:200,headers}),current:html.includes(marker)};
}
async function save(response){try{await (await caches.open(CACHE)).put(HOME,response);}catch(_){} }
async function cachedHome(){try{const r=await (await caches.open(CACHE)).match(HOME);if(r&&r.ok&&!r.redirected)return r;}catch(_){}return null;}
self.addEventListener('install',e=>e.waitUntil((async()=>{
 // A failed precache must not trap devices under the previous broken worker.
 try{const result=await freshHome();if(result.current)await save(result.response);}catch(_){}
 await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('message',e=>{
 if(e.data?.type==='PT_VERSION')e.ports[0]?.postMessage({version:RELEASE});
 if(e.data?.type==='PT_ACTIVATE')e.waitUntil(self.skipWaiting());
});
self.addEventListener('fetch',e=>{
 const req=e.request,u=new URL(req.url);
 if(req.method!=='GET'||u.origin!==root.origin||req.mode!=='navigate'||(u.pathname!==root.pathname&&u.pathname!==LEGACY))return;
 e.respondWith((async()=>{
  try{const {response,current}=await freshHome();if(current)await save(response.clone());return response;}
  catch(_){const cached=await cachedHome();if(cached)return cached;return new Response('Anatomica PT: connessione necessaria per il primo caricamento. Riprova online.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});}
 })());
});
