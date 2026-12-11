/* Anatomica PT 5.8 BETA — shared pilot, no administrator UI. */
const cloud = { active:false, busy:false, blocked:false, conflict:false, session:null, url:'', key:'', revision:0, baseline:'', demo:null, retryAt:0, failures:0, attempt:null, resolve:false, journalKey:null, storageError:false, recovered:false, restoring:false, restoreAt:0, remember:false, roster:[], manager:false };
// Keep the initial demo completely out of view until explicitly selected.
let startupMode='loading',loginBusy=false;
const PT_URL='https://ujudurscheqenbkyetmw.supabase.co', PT_KEY='sb_publishable_Rj2fFt5YLsotCSmUiumAfg_XD-tVBtn', PT_REDIRECT='https://anatomica-pt.pages.dev/';
// Minimum branding display on cold start with a remembered session. Network starts immediately.
const startupShownAt=performance.now(), startupMinMs=3500;
async function finishStartupBranding(){
 const remaining=startupMinMs-(performance.now()-startupShownAt);
 if(remaining>0)await new Promise(resolve=>setTimeout(resolve,remaining));
}

function startScreen(mode,message){startupMode=mode;document.documentElement.setAttribute('data-pt-boot','');document.querySelector('.shell').inert=true;$('startupGate').hidden=false;$('startupMessage').textContent=message;$('startupSpinner').hidden=mode!=='loading';$('startRetry').hidden=mode!=='waiting';$('startLoginForm').hidden=mode!=='welcome';}
function showAgenda(mode){startupMode=mode;$('startupGate').hidden=true;document.documentElement.removeAttribute('data-pt-boot');document.querySelector('.shell').inert=false;}
$('startRetry').onclick=()=>{cloud.restoreAt=0;void restoreSession();};
$('startLoginForm').onsubmit=e=>{e.preventDefault();void loginShared();};
$('startForgot').onclick=()=>void recoverPassword();
const snapshot = () => ({items,requests,leaves,nextId,nextRequestId,clients:Object.fromEntries(trainers.map(t=>[t.name,t.clients])),colors:Object.fromEntries(trainers.map(t=>[t.name,t.color]))});
window.ptCloudActive=()=>cloud.active;window.ptSharedPersist=sharedPersist;
const cloneState = v => JSON.parse(JSON.stringify(v));
function applyShared(v){
 if(!v || !Array.isArray(v.items)||!Array.isArray(v.requests)||!v.leaves||!v.clients||!v.colors||!Number.isSafeInteger(v.nextId)||!Number.isSafeInteger(v.nextRequestId))throw Error('Formato database non valido');
 items=v.items;requests=v.requests;leaves=v.leaves;nextId=v.nextId;nextRequestId=v.nextRequestId;
 const keys=[...new Set([...Object.keys(v.clients),...Object.keys(v.colors)])];
 const prev=new Map(trainers.map(t=>[t.name,t]));
 const next=keys.map(name=>{const meta=cloud.roster.find(t=>t.trainer===name);return {name,displayName:meta?.display_name||name,active:meta?.active!==false,color:/^#[0-9a-f]{6}$/i.test(v.colors[name]||'')?v.colors[name]:(prev.get(name)?.color||'#cbd5e1'),clients:v.clients[name]||[]};});
 trainers.splice(0,trainers.length,...next);refreshTrainerSelect();legend();
}
function sharedStatus(message,kind='wait'){$('offlineStatus').hidden=false;$('offlineStatus').textContent=message;$('offlineStatus').dataset.sync=kind; $('modalSyncStatus').hidden=!cloud.active; $('modalSyncStatus').textContent=message;}
function cloudLock(on){cloud.busy=on;document.querySelector('.content').inert=false; $('menuPanel').inert=false; $('body').inert=false; $('cloudResend').hidden=!cloud.active||!cloud.blocked||cloud.conflict; $('cloudResend').disabled=on; $('cloudRetry').hidden=!cloud.active||!cloud.blocked||cloud.conflict; $('cloudRetry').disabled=on; $('cloudResolve').hidden=!cloud.active||!cloud.conflict; $('cloudResolve').disabled=on; $('cloudExit').hidden=!cloud.active; $('cloudExit').disabled=on;}
async function api(path,body,auth=true,method='POST'){
 const headers={'apikey':cloud.key,'Content-Type':'application/json'};
 if(auth)headers.Authorization='Bearer '+cloud.session.access_token;
 const ctl=new AbortController();const timeout=setTimeout(()=>ctl.abort(),10000);try{const res=await fetch(cloud.url+path,{method,headers,body:method==='GET'?undefined:JSON.stringify(body),cache:'no-store',signal:ctl.signal}); const data=await res.json().catch(()=>({})); if(!res.ok){const e=Error(data.message||data.msg||data.error_description||('HTTP '+res.status));e.status=res.status;e.code=data.error_code||data.code||'';throw e;}return data;}catch(e){if(e.name==='AbortError')throw Error('Il server non risponde: riprova');throw e;}finally{clearTimeout(timeout);}
}
// Session credentials are browser-local, not written to the appointment journal.
const SESSION_KEY='anatomica-pt42-session:'+location.pathname.replace(/(?:index\.html)?$/,'');
function savedSession(){const raw=localStorage.getItem(SESSION_KEY);if(!raw)return null;const v=JSON.parse(raw);if(v.version!==1||!v.session?.access_token||!v.session?.refresh_token||!v.session?.user?.id||!Number.isFinite(v.session.expires_at)||!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(v.url)||typeof v.key!=='string')throw Error('Sessione locale non valida');return v;}
function persistSession(){try{localStorage.setItem(SESSION_KEY,JSON.stringify({version:1,url:cloud.url,key:cloud.key,session:cloud.session}));cloud.remember=true;return true;}catch(e){cloud.remember=false;return false;}}
function forgetSession(){cloud.remember=false;try{localStorage.removeItem(SESSION_KEY);}catch(e){return false;}return true;}
function sessionInvalid(e){return (e.code==='42501'&&/Account non autorizzato/i.test(e.message))||['refresh_token_not_found','refresh_token_already_used','session_not_found','session_expired','user_not_found','user_banned','invalid_grant'].includes(e.code)||e.status===401||/invalid refresh token|refresh token.*(?:not found|already used)|session.*(?:expired|not found)/i.test(e.message);}
function parseSession(s){const result={...s,expires_at:s.expires_at||Date.now()/1000+s.expires_in};if(!result.access_token||!result.refresh_token||!result.user?.id||!Number.isFinite(result.expires_at))throw Error('Risposta di autenticazione non valida');return result;}
async function refreshSession(force=false){
 const refresh=async()=>{if(cloud.remember){const saved=savedSession();if(!saved||saved.session.user.id!==cloud.session.user.id||saved.url!==cloud.url){const e=Error('Sessione rimossa o account cambiato');e.code='session_not_found';throw e;}if(saved.session.refresh_token!==cloud.session.refresh_token){cloud.session=saved.session;force=false;}}
 if(!force&&Date.now()/1000<cloud.session.expires_at-90)return;
 const old=cloud.session;const s=parseSession(await api('/auth/v1/token?grant_type=refresh_token',{refresh_token:old.refresh_token},false));if(s.user.id!==old.user.id)throw Error('Identità della sessione non valida');cloud.session=s;if(cloud.remember&&!persistSession())sharedStatus('Sessione non memorizzabile: al prossimo avvio potrebbe servire l’accesso.','error');};
 if(navigator.locks?.request)return navigator.locks.request(SESSION_KEY,refresh);return refresh();
}
async function rpc(name,args={}){await refreshSession();try{return await api('/rest/v1/rpc/'+name,args);}catch(e){if(e.status!==401)throw e;await refreshSession(true);return api('/rest/v1/rpc/'+name,args);}}
// Compare JSON semantically: Postgres JSONB does not preserve key order.
function canonical(v){if(v===undefined)return 'undefined';if(v===null||typeof v!=='object')return JSON.stringify(v);if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';}
function equal(a,b){return canonical(a)===canonical(b);}
function normalizedState(v){if(!v||!Array.isArray(v.items)||!Array.isArray(v.requests)||!v.leaves||!v.clients||!v.colors||!Number.isSafeInteger(v.nextId)||!Number.isSafeInteger(v.nextRequestId))throw Error('Formato database non valido');return cloneState(v);}
function validateRead(r){if(r.trainer!==who||!Number.isSafeInteger(r.revision))throw Error('Identità o revisione database non valida');return normalizedState(r.state);}
function dirty(){return cloud.active&&!equal(snapshot(),JSON.parse(cloud.baseline));}
// Three-way merge: only apply local changes relative to the last confirmed state.
// A true overlapping edit is never silently overwritten; it requires a decision.
function mergeStates(base,local,remote,serverWins=false){const conflicts=[];
 function choose(b,l,r,label){if(equal(l,b))return r;if(equal(r,b)||equal(l,r))return l;conflicts.push(label);return serverWins?r:l;}
 function mapMerge(b,l,r,label){const out={};for(const k of new Set([...Object.keys(r),...Object.keys(l),...Object.keys(b)])){const v=choose(b[k],l[k],r[k],label+' '+k);if(v!==undefined)out[k]=v;}return out;}
 function arrayMerge(b,l,r,label){const map=a=>new Map(a.map(x=>[x.id,x]));const bm=map(b),lm=map(l),rm=map(r),out=[];for(const id of new Set([...rm.keys(),...lm.keys(),...bm.keys()])){const v=choose(bm.get(id),lm.get(id),rm.get(id),label+' '+id);if(v!==undefined)out.push(v);}return out;}
 return {state:{items:arrayMerge(base.items,local.items,remote.items,'Seduta'),requests:arrayMerge(base.requests,local.requests,remote.requests,'Richiesta'),leaves:mapMerge(base.leaves,local.leaves,remote.leaves,'Ferie'),clients:mapMerge(base.clients,local.clients,remote.clients,'Clienti'),colors:mapMerge(base.colors,local.colors,remote.colors,'Colore'),nextId:Math.max(base.nextId,local.nextId,remote.nextId),nextRequestId:Math.max(base.nextRequestId,local.nextRequestId,remote.nextRequestId)},conflicts};}
// Pending changes are durable, scoped to the verified account and project.
// Never store passwords or session tokens in the journal. Store only while a write is pending.
function journalKey(uid,trainer){return 'anatomica-pt41-pending:'+cloud.url+':'+uid+':'+trainer;}
function writeJournal(){
 if(!cloud.active||!cloud.journalKey)return false;
 try{
  if(dirty()||cloud.attempt){
   const record={version:1,revision:cloud.revision,baseline:JSON.parse(cloud.baseline),local:cloneState(snapshot()),attempt:cloud.attempt,updatedAt:Date.now()};
   localStorage.setItem(cloud.journalKey,JSON.stringify(record));
  }else localStorage.removeItem(cloud.journalKey);
  cloud.storageError=false;return true;
 }catch(e){cloud.storageError=true;sharedStatus('Memoria locale non disponibile: NON chiudere l’app finché il server non conferma il salvataggio.','error');return false;}
}
function restoreJournal(key){
 const raw=localStorage.getItem(key);if(!raw)return null;
 const j=JSON.parse(raw);if(j.version!==1||!Number.isSafeInteger(j.revision)||j.revision<0)throw Error('Modifiche locali non leggibili: non cancellare i dati del browser.');
 j.baseline=normalizedState(j.baseline);j.local=normalizedState(j.local);
 if(j.attempt){if(!Number.isSafeInteger(j.attempt.revision))throw Error('Revisione locale non valida');j.attempt.state=normalizedState(j.attempt.state);}
 return j;
}
function sharedPersist(){if(!cloud.active)return;writeJournal();if(!cloud.busy&&dirty())void cloudRead();}
async function cloudRead(force=false){
 if(!cloud.active||cloud.busy||(!force&&(cloud.conflict||Date.now()<cloud.retryAt||document.hidden)))return;
 if(!navigator.onLine){const saved=writeJournal();if(saved)sharedStatus((dirty()?'Modifiche salvate sul dispositivo, in attesa · ':'')+'Offline · riprovo al ritorno della rete','error');return;}
 if($('modal').open&&!dirty()&&!force)return;
 cloudLock(true);try{
  const r=await rpc('pt50_read'),remote=validateRead(r);let base=JSON.parse(cloud.baseline);
  // If a response was lost but our exact write reached the server, acknowledge it.
  if(cloud.attempt&&r.revision>=cloud.attempt.revision+1&&equal(remote,cloud.attempt.state)){base=remote;cloud.baseline=JSON.stringify(remote);cloud.revision=r.revision;cloud.attempt=null;writeJournal();}
  if(r.revision!==cloud.revision||cloud.resolve){
   if($('modal').open){sharedStatus('Aggiornamento disponibile · chiudi la finestra per sincronizzare');return;}
   const merged=mergeStates(base,cloneState(snapshot()),remote,cloud.resolve);
   if(merged.conflicts.length&&!cloud.resolve){cloud.conflict=true;cloud.blocked=true;sharedStatus('Conflitto reale: '+merged.conflicts.join(', ')+'. Le modifiche locali sono conservate.','error');return;}
   cloud.resolve=false;cloud.conflict=false;cloud.blocked=false;cloud.attempt=null;cloud.revision=r.revision;cloud.baseline=JSON.stringify(remote);
   const rosterChanged=setRoster(r);if(rosterChanged||!equal(snapshot(),merged.state)){applyShared(merged.state);render();}writeJournal();
  }
  if(!equal(cloud.roster,r.trainers)||cloud.manager!==r.is_manager){setRoster(r);refreshTrainerSelect();legend();}
  if(dirty()){
   const sent=cloneState(snapshot());cloud.attempt={state:sent,revision:cloud.revision};if(writeJournal())sharedStatus('Salvataggio in corso…');
   const result=await rpc('pt37_save',{expected_revision:cloud.revision,new_state:sent});
   if(!result.ok){cloud.retryAt=Date.now()+500;sharedStatus('Modifica contemporanea · unione automatica in corso…');return;}
   if(!Number.isSafeInteger(result.revision))throw Error('Risposta di salvataggio non valida');
   cloud.revision=result.revision;cloud.baseline=JSON.stringify(sent);cloud.attempt=null;writeJournal();
  }
  cloud.blocked=false;cloud.conflict=false;cloud.failures=0;cloud.retryAt=0;if(writeJournal())sharedStatus(dirty()?'Altre modifiche in attesa…':'Online · agenda condivisa',dirty()?'wait':'ok');
 }catch(e){if(sessionInvalid(e)){writeJournal();forgetSession();resetShared();startScreen('welcome','Accesso non più autorizzato. Accedi con lo stesso account per recuperare le modifiche in attesa.');return;}cloud.blocked=true;cloud.failures++;cloud.retryAt=Date.now()+Math.min(30000,2000*2**Math.min(cloud.failures-1,4));if(writeJournal())sharedStatus((dirty()?'MODIFICHE IN ATTESA · salvate sul dispositivo · ':'')+e.message+' · nuovo tentativo automatico','error');}
 finally{cloudLock(false);}
}
function resetShared(){close();cloud.active=false;cloud.roster=[];cloud.manager=false;$('managerBtn').hidden=true;cloud.blocked=false;cloud.conflict=false;cloud.attempt=null;cloud.resolve=false;cloud.retryAt=0;cloud.failures=0;cloud.session=null;cloud.remember=false;cloud.journalKey=null;cloud.storageError=false;cloud.restoring=false;if(cloud.demo){who=cloud.demo.who;applyShared(cloud.demo.state);cloud.demo=null;}$('trainer').disabled=false;$('trainer').value=who;$('trainerLabel').textContent='Trainer';$('menuReset').hidden=true;$('reset').hidden=true;$('cloudLogin').hidden=true;document.querySelector('.demo').textContent='ANATOMICA PT 5.8';$('startPassword').value='';$('loginStatus').textContent='';if($('menuModeLabel'))$('menuModeLabel').textContent='Accesso richiesto';cloudLock(false);$('modalSyncStatus').hidden=true;connectionStatus();render();startScreen('welcome','Accedi per aprire la tua agenda condivisa.');}

async function exitShared(){if(cloud.busy)return;if(dirty()||cloud.attempt){if(!writeJournal()){alert('Le modifiche non sono ancora salvate. Resta nell’app e riprova quando torna la rete.');return;}if(!confirm('Le modifiche in attesa restano su questo dispositivo e saranno recuperate al prossimo accesso con lo stesso account. Uscire?'))return;}
 cloudLock(true);let revoked=false;try{if(navigator.onLine){await refreshSession();await api('/auth/v1/logout?scope=local',{});revoked=true;}}catch(e){}const cleared=forgetSession();resetShared();if(!cleared)sharedStatus('Impossibile rimuovere la sessione dal dispositivo: controlla i dati del browser.','error');else if(!revoked)sharedStatus('Accesso rimosso dal dispositivo. Revoca sul server non confermata.','wait');}
function activateSession(r){
 if(!r.trainers?.some(t=>t.trainer===r.trainer&&t.active))throw Error('Account non associato a un trainer');if(!Number.isSafeInteger(r.revision))throw Error('Risposta del database non valida');const remote=normalizedState(r.state);const pendingKey=journalKey(cloud.session.user.id,r.trainer);const pending=restoreJournal(pendingKey);
 cloud.demo={state:cloneState(snapshot()),who};who=r.trainer;setRoster(r);applyShared(remote);cloud.active=true;cloud.journalKey=pendingKey;cloud.revision=r.revision;cloud.baseline=JSON.stringify(snapshot());cloud.retryAt=0;cloud.failures=0;cloud.attempt=null;cloud.resolve=false;cloud.blocked=false;cloud.conflict=false;if(pending){cloud.revision=pending.revision;cloud.baseline=JSON.stringify(pending.baseline);cloud.attempt=pending.attempt||null;applyShared(pending.local);}
 try{localStorage.setItem('pt37-config',JSON.stringify({url:cloud.url,key:cloud.key}));}catch(e){}const remembered=persistSession();close();$('trainer').disabled=true;$('trainer').value=who;$('trainerLabel').textContent='Trainer connesso';$('menuReset').hidden=true;$('reset').hidden=true;$('cloudLogin').hidden=true;document.querySelector('.demo').textContent='PILOTA 5.8 BETA';if($('menuModeLabel'))$('menuModeLabel').textContent='Agenda condivisa · trainer connesso';cloudLock(false);render();showAgenda('shared');if(tr(who)?.color==='#cbd5e1')toast('Scegli il tuo colore dal menu');if(pending){if(writeJournal())sharedStatus('Modifiche recuperate dal dispositivo · sincronizzazione in corso…');void cloudRead(true);}else sharedStatus(remembered?'Online · agenda condivisa':'Online · sessione non memorizzabile su questo dispositivo',remembered?'ok':'error');
}
async function restoreSession(){
 if(inviteFlow||loginBusy||cloud.active||cloud.restoring||Date.now()<cloud.restoreAt)return;
 let saved;try{saved=savedSession();}catch(e){forgetSession();startScreen('welcome','Sessione locale non leggibile. Accedi nuovamente.');return;}
 if(!saved){if(cloud.remember){cloud.remember=false;cloud.session=null;}if(startupMode!=='welcome')startScreen('welcome','Accedi per aprire la tua agenda condivisa.');return;}
 cloud.restoring=true;cloud.url=saved.url;cloud.key=saved.key;cloud.session=saved.session;cloud.remember=true;$('cloudLogin').disabled=true;document.querySelector('.content').inert=true;$('menuPanel').inert=true;
 if(navigator.onLine)startScreen('loading','Caricamento agenda personale…');
 try{if(!navigator.onLine)throw Error('Connessione assente');const r=await rpc('pt50_read');await finishStartupBranding();activateSession(r);}
 catch(e){if(sessionInvalid(e)||e.message==='Account non associato a un trainer'){forgetSession();cloud.session=null;startScreen('welcome','Accesso non più autorizzato. Accedi nuovamente.');}else{cloud.restoreAt=Date.now()+5000;startScreen('waiting',navigator.onLine?'Agenda temporaneamente non disponibile. Riprovo automaticamente…':'Sei offline. L’accesso è memorizzato. L’agenda si aprirà quando torna Internet.');}}
 finally{cloud.restoring=false;$('cloudLogin').disabled=false;const waiting=cloud.remember&&!cloud.active;document.querySelector('.content').inert=waiting;$('menuPanel').inert=waiting;}
}
function loginControls(busy){loginBusy=busy;for(const id of ['startLogin','startForgot','startEmail','startPassword'])$(id).disabled=busy;}
async function loginShared(){
 if(cloud.active||cloud.restoring||cloud.remember||inviteFlow||loginBusy)return;
 const email=$('startEmail'),pass=$('startPassword'),status=$('loginStatus');
 if(!email.reportValidity()||!pass.reportValidity())return;
 loginControls(true);status.textContent='Accesso in corso…';
 try{cloud.url=PT_URL;cloud.key=PT_KEY;cloud.session=parseSession(await api('/auth/v1/token?grant_type=password',{email:email.value.trim(),password:pass.value},false));let r;try{r=await rpc('pt50_read');}catch(e){if(e.code!=='42501')throw e;await rpc('pt52_claim');r=await rpc('pt50_read');}activateSession(r);pass.value='';status.textContent='';}
 catch(e){if(cloud.active||cloud.demo){forgetSession();resetShared();}cloud.session=null;status.textContent=e.message;}
 finally{loginControls(false);}
}
async function recoverPassword(){
 if(cloud.active||cloud.restoring||cloud.remember||inviteFlow||loginBusy)return;
 const email=$('startEmail'),status=$('loginStatus');if(!email.reportValidity()){status.textContent='Inserisci prima il tuo indirizzo email.';return;}
 loginControls(true);status.textContent='Invio richiesta in corso…';
 try{cloud.url=PT_URL;cloud.key=PT_KEY;await api('/auth/v1/recover?redirect_to='+encodeURIComponent(PT_REDIRECT),{email:email.value.trim()},false);status.textContent='Se l’indirizzo è registrato, riceverai un link per impostare una nuova password. Controlla anche lo spam.';}
 catch(e){status.textContent=e.status===429?'Troppe richieste: attendi un minuto e riprova.':'Invio non riuscito. Riprova più tardi o contatta il responsabile.';}
 finally{loginControls(false);}
}
$('cloudLogin').onclick=()=>{$('menuClose').click();loginShared()};$('cloudExit').onclick=()=>{$('menuClose').click();void exitShared();};
$('cloudRetry').onclick=$('cloudResend').onclick=()=>{cloud.retryAt=0;void cloudRead(true)};
$('cloudResolve').onclick=()=>{if(confirm('Mantenere la versione del server SOLO per i dati in conflitto? Le altre modifiche locali saranno unite e salvate. Potrai reinserire le modifiche in conflitto.')){cloud.resolve=true;cloud.retryAt=0;void cloudRead(true);}};
setInterval(()=>{if(cloud.active)void cloudRead();else void restoreSession();},2000);$('modal').addEventListener('close',()=>void cloudRead());document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(cloud.active)void cloudRead();else{cloud.restoreAt=0;void restoreSession();}}});window.addEventListener('online',()=>{cloud.retryAt=0;cloud.restoreAt=0;if(cloud.active)void cloudRead();else void restoreSession()});window.addEventListener('offline',()=>{if(cloud.active&&writeJournal())sharedStatus((dirty()?'Modifiche salvate sul dispositivo · ':'')+'Offline · riprovo al ritorno della rete','error')});window.addEventListener('pagehide',()=>{if(cloud.active)writeJournal()});document.addEventListener('visibilitychange',()=>{if(document.hidden&&cloud.active)writeJournal()});window.addEventListener('beforeunload',e=>{if(cloud.active&&(dirty()||cloud.attempt)&&!writeJournal()){e.preventDefault();e.returnValue='';}});


function refreshTrainerSelect(){const s=$('trainer');s.replaceChildren();for(const t of trainers.filter(t=>t.active!==false)){const o=el('option','',t.displayName||t.name);o.value=t.name;s.append(o);}s.value=who;}
function setRoster(r){if(!Array.isArray(r.trainers)||!r.trainers.some(t=>t.trainer===r.trainer&&t.active))throw Error('Registro trainer non valido');const changed=!equal(cloud.roster,r.trainers)||cloud.manager!==r.is_manager;cloud.roster=cloneState(r.trainers);cloud.manager=r.is_manager===true;$('managerBtn').hidden=!cloud.manager;return changed;}
function manageTrainerPanel(){if(!cloud.active||!cloud.manager)return;$('menuClose').click();const body=sheet('Gestione trainer','Responsabile del centro · 5.8 beta');const status=el('p','sub');status.setAttribute('role','status');body.append(el('p','sub','I colori si scelgono dal menu Colore personale. Invita un collega via email oppure associa un account già confermato. Per chi lascia il centro, trasferisci i clienti e disattiva l’accesso in un’unica operazione.'),status);
 const run=async(action,key,value='',ask='')=>{if(!cloud.active||!cloud.manager)return;if(!navigator.onLine||cloud.busy||dirty()||cloud.conflict){status.textContent='Attendi che l’agenda sia sincronizzata, poi riprova.';return;}if(ask&&!confirm(ask))return;const buttons=[...body.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);cloudLock(true);status.textContent=action==='invite'?'Invio email in corso…':'Salvataggio…';try{if(action==='invite'){await refreshSession();const result=await api('/functions/v1/anatomica-invite',{trainer:key,email:value});if(result?.ok!==true)throw Error('Il server non ha confermato l’invio. Verifica prima di riprovare.');const recipient=cloud.roster.find(t=>t.trainer===key)?.display_name||key;close();alert('Invio confermato!\n\nInvito per '+recipient+' inviato a '+value+'.\n\nIl trainer deve aprire l’email ricevuta (controllare anche lo Spam). La consegna effettiva non è ancora verificata.');}else if(action==='cancelInvite'){await rpc('pt52_cancel_invite',{p_trainer:key});close();toast('Invito annullato');}else if(action==='transfer'){await rpc('pt52_transfer_departure',{p_from:key,p_to:value,p_revision:cloud.revision});close();toast('Clienti trasferiti e trainer disattivato');}else{await rpc('pt50_manage',{p_action:action,p_trainer:key,p_value:value});close();toast('Registro aggiornato');}}catch(e){status.textContent=e.message;if(action==='invite')alert('Invio non confermato.\n\n'+e.message+'\n\nControlla lo stato dell’invito prima di riprovare.');}finally{cloudLock(false);buttons.forEach(b=>b.disabled=false);void cloudRead(true);}};
 const name=el('input');name.placeholder='Nome e iniziale, se necessario';name.maxLength=80;body.append(field('Nuovo trainer',name),btn('Aggiungi trainer','action primary',()=>run('add','',name.value.trim())));
 for(const t of cloud.roster){const section=el('section','shared-leaves');section.append(el('h3','',t.display_name),el('p','sub',(t.active?'Attivo':'Disattivato')+' · '+(t.has_account?'Account associato':'Account da associare')+(t.is_manager?' · Responsabile':'')));
 section.append(btn('Modifica nome visualizzato','action',()=>{const v=prompt('Nome da visualizzare',t.display_name);if(v!==null)void run('rename',t.trainer,v.trim());}));
 if(t.active&&!t.has_account){const mail=el('input');mail.type='email';mail.placeholder='Email del trainer';mail.autocomplete='off';section.append(field('Invito personale',mail),btn('Invia invito email','action primary',()=>{if(!mail.value.trim()||!mail.checkValidity()){status.textContent='Inserisci un indirizzo email valido';return;}void run('invite',t.trainer,mail.value.trim(),'Inviare l’invito a '+mail.value.trim()+' per '+t.display_name+'?');}),btn('Annulla invito','action',()=>run('cancelInvite',t.trainer,'','Annullare l’eventuale invito non ancora accettato?')));}
 if(t.active&&t.trainer!==who&&!t.is_manager){const dest=el('select');const opt=el('option','','Seleziona destinatario');opt.value='';dest.append(opt);for(const d of cloud.roster.filter(x=>x.active&&x.trainer!==t.trainer&&x.has_account)){const o=el('option','',d.display_name);o.value=d.trainer;dest.append(o);}section.append(field('Trasferimento clienti e sedute future',dest),btn('Trasferisci e disattiva','action danger',()=>{if(!dest.value){status.textContent='Scegli il trainer destinatario';return;}void run('transfer',t.trainer,dest.value,'Trasferire tutti i clienti e le sedute future di '+t.display_name+' a '+(cloud.roster.find(x=>x.trainer===dest.value)?.display_name||dest.value)+' e disattivare il profilo? Lo storico delle ore resta.');}));}
 if(t.active&&!t.has_account)section.append(btn('Associa account esistente','action',()=>{const v=prompt('Email dell’account già creato e confermato in Supabase');if(v)void run('link',t.trainer,v.trim(),'Associa questo account a '+t.display_name+'?');}));
 if(t.trainer!==who){if(t.active){if(t.has_account)section.append(btn(t.is_manager?'Rimuovi ruolo responsabile':'Nomina responsabile','action',()=>run(t.is_manager?'demote':'promote',t.trainer,'','Confermi la modifica del ruolo di '+t.display_name+'?')));if(!t.is_manager)section.append(btn('Disattiva trainer','action danger',()=>run('disable',t.trainer,'','Disattivare '+t.display_name+'? Lo storico resterà, ma l’accesso verrà bloccato.')));}else section.append(btn('Riattiva trainer','action',()=>run('enable',t.trainer,'','Riattivare '+t.display_name+'? L’account associato potrà rientrare.')));}
 body.append(section);}
}
$('managerBtn').onclick=manageTrainerPanel;

let inviteFlow=false;
$('modal').addEventListener('cancel',e=>{if(inviteFlow)e.preventDefault();});
async function openInvite(){
 const h=new URLSearchParams(location.hash.slice(1)), q=new URLSearchParams(location.search), type=h.get('type'), recovery=type==='recovery';
 if(h.has('error')||h.has('error_code')||q.has('error')||q.has('error_code')){history.replaceState(null,'',location.pathname);startScreen('welcome','Link non valido o scaduto. Richiedi un nuovo invito o recupero password.');return false;}
 if((type!=='invite'&&!recovery)||!h.get('access_token')||!h.get('refresh_token'))return false;
 inviteFlow=true;
 const access=h.get('access_token'),refresh=h.get('refresh_token'),expires=Number(h.get('expires_at'))||Date.now()/1000+Number(h.get('expires_in')||3600);
 history.replaceState(null,'',location.pathname+location.search);
 const body=sheet(recovery?'Imposta nuova password':'Attiva account trainer',recovery?'Recupero password Anatomica PT':'Invito personale Anatomica PT');const status=el('p','sub');body.append(status);$('close').hidden=true;
 const end=()=>{inviteFlow=false;$('close').hidden=false;cloud.session=null;close();void restoreSession();};
 try{
 if(savedSession()){status.textContent='Questo browser ha già un account connesso. Esci dall’account e richiedi un nuovo link, oppure usa un browser personale senza altri account.';body.append(btn('Torna all’app','action',end));return true;}
 cloud.url=PT_URL;cloud.key=PT_KEY;cloud.session={access_token:access,refresh_token:refresh,expires_at:expires};const user=await api('/auth/v1/user',undefined,true,'GET');cloud.session.user=user;cloud.session=parseSession(cloud.session);
 const pass=el('input'),confirmPass=el('input');pass.type=confirmPass.type='password';pass.autocomplete=confirmPass.autocomplete='new-password';pass.minLength=confirmPass.minLength=12;
 status.textContent=(recovery?'Recupero account: ':'Account invitato: ')+(user.email||'');const activate=btn('Scegli password e accedi','action primary',async()=>{if(activate.disabled)return;if(pass.value.length<12||pass.value!==confirmPass.value){status.textContent='Usa almeno 12 caratteri e conferma la stessa password.';return;}activate.disabled=true;try{await refreshSession();await api('/auth/v1/user',{password:pass.value},true,'PUT');pass.value=confirmPass.value='';if(!recovery)await rpc('pt52_claim');const r=await rpc('pt50_read');inviteFlow=false;$('close').hidden=false;activateSession(r);}catch(e){status.textContent=e.message+' · Se la password è già stata impostata, puoi riprovare l’accesso normale.';activate.disabled=false;}});
 body.append(field('Nuova password',pass),field('Conferma password',confirmPass),activate,btn('Annulla','action',end));
 }catch(e){status.textContent=e.message+' · Richiedi un nuovo link o contatta il responsabile.';body.append(btn('Torna all’app','action',end));}return true;
}
void (async()=>{if(!await openInvite())await restoreSession();})();
