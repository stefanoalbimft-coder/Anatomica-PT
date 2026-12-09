/* Anatomica PT 4.0 — shared pilot, no administrator UI. */
const cloud = { active:false, busy:false, blocked:false, conflict:false, session:null, url:'', key:'', revision:0, baseline:'', demo:null, retryAt:0, failures:0, attempt:null, resolve:false };
const snapshot = () => ({items,requests,leaves,nextId,nextRequestId,clients:Object.fromEntries(trainers.map(t=>[t.name,t.clients])),colors:Object.fromEntries(trainers.map(t=>[t.name,t.color]))});
window.ptCloudActive=()=>cloud.active;window.ptSharedPersist=sharedPersist;
const cloneState = v => JSON.parse(JSON.stringify(v));
function applyShared(v){
 if(!v || !Array.isArray(v.items)||!Array.isArray(v.requests)||!v.leaves||!v.clients||!v.colors||!Number.isSafeInteger(v.nextId)||!Number.isSafeInteger(v.nextRequestId))throw Error('Formato database non valido');
 items=v.items;requests=v.requests;leaves=v.leaves;nextId=v.nextId;nextRequestId=v.nextRequestId;
 for(const t of trainers){t.clients=v.clients[t.name]||[];if(/^#[0-9a-f]{6}$/i.test(v.colors[t.name]||''))t.color=v.colors[t.name];}
 legend();
}
function sharedStatus(message,kind='wait'){$('offlineStatus').hidden=false;$('offlineStatus').textContent=message;$('offlineStatus').dataset.sync=kind; $('modalSyncStatus').hidden=!cloud.active; $('modalSyncStatus').textContent=message;}
function cloudLock(on){cloud.busy=on;document.querySelector('.content').inert=false; $('menuPanel').inert=false; $('body').inert=false; $('cloudResend').hidden=!cloud.active||!cloud.blocked||cloud.conflict; $('cloudResend').disabled=on; $('cloudRetry').hidden=!cloud.active||!cloud.blocked||cloud.conflict; $('cloudRetry').disabled=on; $('cloudResolve').hidden=!cloud.active||!cloud.conflict; $('cloudResolve').disabled=on; $('cloudExit').hidden=!cloud.active; $('cloudExit').disabled=on;}
async function api(path,body,auth=true){
 const headers={'apikey':cloud.key,'Content-Type':'application/json'};
 if(auth)headers.Authorization='Bearer '+cloud.session.access_token;
 const ctl=new AbortController();const timeout=setTimeout(()=>ctl.abort(),10000);try{const res=await fetch(cloud.url+path,{method:'POST',headers,body:JSON.stringify(body),cache:'no-store',signal:ctl.signal}); const data=await res.json().catch(()=>({})); if(!res.ok)throw Error(data.message||data.msg||data.error_description||('HTTP '+res.status));return data;}catch(e){if(e.name==='AbortError')throw Error('Il server non risponde: riprova');throw e;}finally{clearTimeout(timeout);}
}
async function refreshSession(){if(Date.now()/1000 < cloud.session.expires_at-90)return;const s=await api('/auth/v1/token?grant_type=refresh_token',{refresh_token:cloud.session.refresh_token},false);cloud.session={...s,expires_at:s.expires_at||Date.now()/1000+s.expires_in};}
async function rpc(name,args={}){await refreshSession();return api('/rest/v1/rpc/'+name,args);}
// Compare JSON semantically: Postgres JSONB does not preserve key order.
function canonical(v){if(v===undefined)return 'undefined';if(v===null||typeof v!=='object')return JSON.stringify(v);if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';}
function equal(a,b){return canonical(a)===canonical(b);}
function normalizedState(v){if(!v||!Array.isArray(v.items)||!Array.isArray(v.requests)||!v.leaves||!v.clients||!v.colors||!Number.isSafeInteger(v.nextId)||!Number.isSafeInteger(v.nextRequestId))throw Error('Formato database non valido');return {...cloneState(v),clients:Object.fromEntries(trainers.map(t=>[t.name,v.clients[t.name]||[]])),colors:Object.fromEntries(trainers.map(t=>[t.name,v.colors[t.name]||t.color]))};}
function validateRead(r){if(r.trainer!==who||!Number.isSafeInteger(r.revision))throw Error('Identità o revisione database non valida');return normalizedState(r.state);}
function dirty(){return cloud.active&&!equal(snapshot(),JSON.parse(cloud.baseline));}
// Three-way merge: only apply local changes relative to the last confirmed state.
// A true overlapping edit is never silently overwritten; it requires a decision.
function mergeStates(base,local,remote,serverWins=false){const conflicts=[];
 function choose(b,l,r,label){if(equal(l,b))return r;if(equal(r,b)||equal(l,r))return l;conflicts.push(label);return serverWins?r:l;}
 function mapMerge(b,l,r,label){const out={};for(const k of new Set([...Object.keys(r),...Object.keys(l),...Object.keys(b)])){const v=choose(b[k],l[k],r[k],label+' '+k);if(v!==undefined)out[k]=v;}return out;}
 function arrayMerge(b,l,r,label){const map=a=>new Map(a.map(x=>[x.id,x]));const bm=map(b),lm=map(l),rm=map(r),out=[];for(const id of new Set([...rm.keys(),...lm.keys(),...bm.keys()])){const v=choose(bm.get(id),lm.get(id),rm.get(id),label+' '+id);if(v!==undefined)out.push(v);}return out;}
 return {state:{items:arrayMerge(base.items,local.items,remote.items,'Seduta'),requests:arrayMerge(base.requests,local.requests,remote.requests,'Richiesta'),leaves:mapMerge(base.leaves,local.leaves,remote.leaves,'Ferie'),clients:mapMerge(base.clients,local.clients,remote.clients,'Clienti'),colors:mapMerge(base.colors,local.colors,remote.colors,'Colore'),nextId:Math.max(base.nextId,local.nextId,remote.nextId),nextRequestId:Math.max(base.nextRequestId,local.nextRequestId,remote.nextRequestId)},conflicts};}
function sharedPersist(){if(cloud.active&&!cloud.busy&&dirty())void cloudRead();}
async function cloudRead(force=false){
 if(!cloud.active||cloud.busy||(!force&&(cloud.conflict||Date.now()<cloud.retryAt||document.hidden)))return;
 if(!navigator.onLine){sharedStatus((dirty()?'Modifiche in attesa · ':'')+'Offline · riprovo al ritorno della rete','error');return;}
 if($('modal').open&&!dirty()&&!force)return;
 cloudLock(true);try{
  const r=await rpc('pt37_read'),remote=validateRead(r);let base=JSON.parse(cloud.baseline);
  // If a response was lost but our exact write reached the server, acknowledge it.
  if(cloud.attempt&&r.revision>=cloud.attempt.revision+1&&equal(remote,cloud.attempt.state)){base=remote;cloud.baseline=JSON.stringify(remote);cloud.revision=r.revision;cloud.attempt=null;}
  if(r.revision!==cloud.revision||cloud.resolve){
   if($('modal').open){sharedStatus('Aggiornamento disponibile · chiudi la finestra per sincronizzare');return;}
   const merged=mergeStates(base,cloneState(snapshot()),remote,cloud.resolve);
   if(merged.conflicts.length&&!cloud.resolve){cloud.conflict=true;cloud.blocked=true;sharedStatus('Conflitto reale: '+merged.conflicts.join(', ')+'. Le modifiche locali sono conservate.','error');return;}
   cloud.resolve=false;cloud.conflict=false;cloud.blocked=false;cloud.attempt=null;cloud.revision=r.revision;cloud.baseline=JSON.stringify(remote);
   if(!equal(snapshot(),merged.state)){applyShared(merged.state);render();}
  }
  if(dirty()){
   const sent=cloneState(snapshot());cloud.attempt={state:sent,revision:cloud.revision};sharedStatus('Salvataggio in corso…');
   const result=await rpc('pt37_save',{expected_revision:cloud.revision,new_state:sent});
   if(!result.ok){cloud.retryAt=Date.now()+500;sharedStatus('Modifica contemporanea · unione automatica in corso…');return;}
   if(!Number.isSafeInteger(result.revision))throw Error('Risposta di salvataggio non valida');
   cloud.revision=result.revision;cloud.baseline=JSON.stringify(sent);cloud.attempt=null;
  }
  cloud.blocked=false;cloud.conflict=false;cloud.failures=0;cloud.retryAt=0;sharedStatus(dirty()?'Altre modifiche in attesa…':'Online · agenda condivisa',dirty()?'wait':'ok');
 }catch(e){cloud.blocked=true;cloud.failures++;cloud.retryAt=Date.now()+Math.min(30000,2000*2**Math.min(cloud.failures-1,4));sharedStatus((dirty()?'MODIFICHE IN ATTESA · ':'')+e.message+' · nuovo tentativo automatico','error');}
 finally{cloudLock(false);}
}
function exitShared(){if(cloud.busy)return;if((cloud.blocked||dirty())&&!confirm('Le modifiche non confermate potrebbero andare perse. Uscire?'))return;close();cloud.active=false;cloud.blocked=false;cloud.conflict=false;cloud.attempt=null;cloud.resolve=false;cloud.retryAt=0;cloud.failures=0;cloud.session=null;applyShared(cloud.demo.state);who=cloud.demo.who;cloud.demo=null;$('trainer').disabled=false;$('trainer').value=who;$('trainerLabel').textContent='Simula accesso trainer';$('menuReset').hidden=false;$('reset').hidden=false;$('cloudLogin').hidden=false;document.querySelector('.demo').textContent='DEMO 4.0';cloudLock(false);$('modalSyncStatus').hidden=true;connectionStatus();render();}
function loginShared(){
 if(cloud.active)return;const body=sheet('Accesso trainer','Agenda condivisa · versione pilota');const url=el('input'),key=el('input'),email=el('input'),pass=el('input'),status=el('p','sub');url.type='url';url.placeholder='https://progetto.supabase.co';key.placeholder='Publishable key / anon key';email.type='email';email.autocomplete='username';pass.type='password';pass.autocomplete='current-password';
 try{const c=JSON.parse(localStorage.getItem('pt37-config')||'{}');url.value=c.url||'https://ujudurscheqenbkyetmw.supabase.co';key.value=c.key||'sb_publishable_Rj2fFt5YLsotCSmUiumAfg_XD-tVBtn';}catch(e){}
 const login=btn('Accedi','action primary',async()=>{if(login.disabled)return;try{
 const u=new URL(url.value.trim());if(u.protocol!=='https:'||!u.hostname.endsWith('.supabase.co')||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('Inserisci il Project URL Supabase HTTPS');const k=key.value.trim();if(k.startsWith('sb_secret_')||(!k.startsWith('sb_publishable_')&&!k.startsWith('eyJ')))throw Error('Usa solo una chiave pubblicabile o anon');if(k.startsWith('eyJ')){const payload=JSON.parse(atob(k.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));if(payload.role!=='anon')throw Error('Non usare chiavi private o service_role');}
 if(!email.value.trim()||!pass.value)throw Error('Inserisci email e password');login.disabled=true;status.textContent='Accesso in corso…';cloud.url=u.origin;cloud.key=k;const s=await api('/auth/v1/token?grant_type=password',{email:email.value.trim(),password:pass.value},false);cloud.session={...s,expires_at:s.expires_at||Date.now()/1000+s.expires_in};const r=await rpc('pt37_read');if(!tr(r.trainer))throw Error('Account non associato a un trainer');if(!Number.isSafeInteger(r.revision))throw Error('Risposta del database non valida');
 cloud.demo={state:cloneState(snapshot()),who};who=r.trainer;applyShared(r.state);cloud.active=true;cloud.revision=r.revision;cloud.baseline=JSON.stringify(snapshot());cloud.retryAt=0;cloud.failures=0;cloud.attempt=null;cloud.resolve=false;cloud.blocked=false;cloud.conflict=false;try{localStorage.setItem('pt37-config',JSON.stringify({url:cloud.url,key:cloud.key}));}catch(e){}pass.value='';close();$('trainer').disabled=true;$('trainer').value=who;$('trainerLabel').textContent='Trainer connesso';$('menuReset').hidden=true;$('reset').hidden=true;$('cloudLogin').hidden=true;document.querySelector('.demo').textContent='PILOTA 4.0';cloudLock(false);render();sharedStatus('Online · agenda condivisa','ok');
 }catch(e){if(cloud.active&&cloud.demo){exitShared();}else if(cloud.demo){applyShared(cloud.demo.state);who=cloud.demo.who;cloud.demo=null;}cloud.session=null;status.textContent=e.message;login.disabled=false;}});
 body.append(el('p','sub','Per questa prova usa soltanto dati fittizi. Serve un account già associato al tuo nome nel database.'),field('Project URL',url),field('Chiave pubblica',key),field('Email',email),field('Password',pass),status,login);
}
$('cloudLogin').onclick=()=>{$('menuClose').click();loginShared()};$('cloudExit').onclick=exitShared;
$('cloudRetry').onclick=$('cloudResend').onclick=()=>{cloud.retryAt=0;void cloudRead(true)};
$('cloudResolve').onclick=()=>{if(confirm('Mantenere la versione del server SOLO per i dati in conflitto? Le altre modifiche locali saranno unite e salvate. Potrai reinserire le modifiche in conflitto.')){cloud.resolve=true;cloud.retryAt=0;void cloudRead(true);}};
setInterval(()=>void cloudRead(),2000);$('modal').addEventListener('close',()=>void cloudRead());document.addEventListener('visibilitychange',()=>{if(!document.hidden)void cloudRead()});window.addEventListener('online',()=>{cloud.retryAt=0;void cloudRead()});window.addEventListener('offline',()=>{if(cloud.active)sharedStatus('Offline · riprovo automaticamente al ritorno della rete','error')});window.addEventListener('beforeunload',e=>{if(cloud.active&&(cloud.busy&&dirty()||dirty()||cloud.conflict)){e.preventDefault();e.returnValue='';}});
