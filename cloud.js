/* Anatomica PT 3.9 — shared pilot, no administrator UI. */
const cloud = { active:false, busy:false, reading:false, blocked:false, conflict:false, session:null, url:'', key:'', revision:0, baseline:'', demo:null };
const snapshot = () => ({items,requests,leaves,nextId,nextRequestId,clients:Object.fromEntries(trainers.map(t=>[t.name,t.clients])),colors:Object.fromEntries(trainers.map(t=>[t.name,t.color]))});
window.ptCloudActive=()=>cloud.active;window.ptSharedPersist=sharedPersist;
const cloneState = v => JSON.parse(JSON.stringify(v));
function applyShared(v){
 if(!v || !Array.isArray(v.items)||!Array.isArray(v.requests)||!v.leaves||!v.clients||!v.colors||!Number.isSafeInteger(v.nextId)||!Number.isSafeInteger(v.nextRequestId))throw Error('Formato database non valido');
 items=v.items;requests=v.requests;leaves=v.leaves;nextId=v.nextId;nextRequestId=v.nextRequestId;
 for(const t of trainers){t.clients=v.clients[t.name]||[];if(/^#[0-9a-f]{6}$/i.test(v.colors[t.name]||''))t.color=v.colors[t.name];}
 legend();
}
function sharedStatus(message){$('offlineStatus').hidden=false;$('offlineStatus').textContent=message; $('modalSyncStatus').hidden=!cloud.active; $('modalSyncStatus').textContent=message;}
function cloudLock(on){cloud.busy=on;document.querySelector('.content').inert=false; $('menuPanel').inert=false; $('body').inert=false; $('cloudResend').hidden=!cloud.active||!cloud.blocked||cloud.conflict; $('cloudResend').disabled=on; $('cloudRetry').hidden=!cloud.active||!cloud.blocked; $('cloudRetry').disabled=on; $('cloudExit').hidden=!cloud.active; $('cloudExit').disabled=on;}
async function api(path,body,auth=true){
 const headers={'apikey':cloud.key,'Content-Type':'application/json'};
 if(auth)headers.Authorization='Bearer '+cloud.session.access_token;
 const ctl=new AbortController();const timeout=setTimeout(()=>ctl.abort(),10000);try{const res=await fetch(cloud.url+path,{method:'POST',headers,body:JSON.stringify(body),cache:'no-store',signal:ctl.signal}); const data=await res.json().catch(()=>({})); if(!res.ok)throw Error(data.message||data.msg||data.error_description||('HTTP '+res.status));return data;}catch(e){if(e.name==='AbortError')throw Error('Il server non risponde: riprova');throw e;}finally{clearTimeout(timeout);}
}
async function refreshSession(){if(Date.now()/1000 < cloud.session.expires_at-90)return;const s=await api('/auth/v1/token?grant_type=refresh_token',{refresh_token:cloud.session.refresh_token},false);cloud.session={...s,expires_at:s.expires_at||Date.now()/1000+s.expires_in};}
async function rpc(name,args={}){await refreshSession();return api('/rest/v1/rpc/'+name,args);}
function acceptRemote(r){if(!tr(r.trainer)||!Number.isSafeInteger(r.revision))throw Error('Risposta del database non valida');if(cloud.active&&who!==r.trainer)throw Error('Identità trainer cambiata');applyShared(r.state);cloud.revision=r.revision;cloud.baseline=JSON.stringify(snapshot());}
function dirty(){return JSON.stringify(snapshot())!==cloud.baseline;}
function sharedPersist(){if(!cloud.active||cloud.busy||cloud.blocked)return;const current=JSON.stringify(snapshot());if(current!==cloud.baseline)void cloudSave(current);}
async function cloudSave(current){cloudLock(true);sharedStatus('Salvataggio condiviso in corso… puoi continuare a usare l’app.');try{
 const result=await rpc('pt37_save',{expected_revision:cloud.revision,new_state:JSON.parse(current)});
 if(!result.ok){cloud.conflict=true;throw Error('Un collega ha modificato i dati oppure il precedente salvataggio è già arrivato. Ricarica dal server prima di ripetere la modifica.');}
 if(!Number.isSafeInteger(result.revision))throw Error('Risposta di salvataggio non valida');
 cloud.revision=result.revision;cloud.baseline=current;cloud.blocked=false;cloud.conflict=false;sharedStatus('Online · modifiche salvate');
 }catch(e){cloud.blocked=true;sharedStatus('MODIFICHE NON SALVATE · '+e.message+' · Puoi navigare; non chiudere l’app prima di risolvere.');}
 finally{cloudLock(false);if(!cloud.blocked&&dirty())sharedPersist();}
}
async function cloudRead(force=false){
 if(!cloud.active||cloud.busy||cloud.reading||(!force&&(cloud.blocked||dirty()||$('modal').open||document.hidden)))return;
 const revision=cloud.revision, identity=cloud.demo, before=JSON.stringify(snapshot());cloud.reading=true;if(force)cloudLock(true);
 try{const r=await rpc('pt37_read');
 if(!cloud.active||cloud.demo!==identity||(!force&&(cloud.busy||cloud.blocked||dirty()||$('modal').open||document.hidden||cloud.revision!==revision)))return;
 if(force&&before!==JSON.stringify(snapshot()))throw Error('Hai modificato i dati durante la ricarica. Riprova.');
 if(force||r.revision!==cloud.revision){if(force)close();acceptRemote(r);cloud.blocked=false;cloud.conflict=false;render();}cloud.blocked=false;cloud.conflict=false;sharedStatus('Online · agenda condivisa');$('cloudRetry').hidden=true;
 }catch(e){if(cloud.active&&cloud.demo===identity&&!(!force&&(cloud.busy||cloud.blocked))){if(force)cloud.blocked=true;sharedStatus((dirty()?'MODIFICHE NON SALVATE · ':'')+'Connessione non disponibile · '+e.message);$('cloudRetry').hidden=false;}}
 finally{if(cloud.demo===identity){cloud.reading=false;if(force&&cloud.active){cloudLock(false);if(!cloud.blocked&&dirty())sharedPersist();}}}
}
function exitShared(){if(cloud.busy)return;if((cloud.blocked||dirty())&&!confirm('Le modifiche non confermate potrebbero andare perse. Uscire?'))return;close();cloud.active=false;cloud.blocked=false;cloud.conflict=false;cloud.reading=false;cloud.session=null;applyShared(cloud.demo.state);who=cloud.demo.who;cloud.demo=null;$('trainer').disabled=false;$('trainer').value=who;$('trainerLabel').textContent='Simula accesso trainer';$('menuReset').hidden=false;$('reset').hidden=false;$('cloudLogin').hidden=false;document.querySelector('.demo').textContent='DEMO 3.9';cloudLock(false);$('modalSyncStatus').hidden=true;connectionStatus();render();}
function loginShared(){
 if(cloud.active)return;const body=sheet('Accesso trainer','Agenda condivisa · versione pilota');const url=el('input'),key=el('input'),email=el('input'),pass=el('input'),status=el('p','sub');url.type='url';url.placeholder='https://progetto.supabase.co';key.placeholder='Publishable key / anon key';email.type='email';email.autocomplete='username';pass.type='password';pass.autocomplete='current-password';
 try{const c=JSON.parse(localStorage.getItem('pt37-config')||'{}');url.value=c.url||'https://ujudurscheqenbkyetmw.supabase.co';key.value=c.key||'sb_publishable_Rj2fFt5YLsotCSmUiumAfg_XD-tVBtn';}catch(e){}
 const login=btn('Accedi','action primary',async()=>{if(login.disabled)return;try{
 const u=new URL(url.value.trim());if(u.protocol!=='https:'||!u.hostname.endsWith('.supabase.co')||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('Inserisci il Project URL Supabase HTTPS');const k=key.value.trim();if(k.startsWith('sb_secret_')||(!k.startsWith('sb_publishable_')&&!k.startsWith('eyJ')))throw Error('Usa solo una chiave pubblicabile o anon');if(k.startsWith('eyJ')){const payload=JSON.parse(atob(k.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));if(payload.role!=='anon')throw Error('Non usare chiavi private o service_role');}
 if(!email.value.trim()||!pass.value)throw Error('Inserisci email e password');login.disabled=true;status.textContent='Accesso in corso…';cloud.url=u.origin;cloud.key=k;const s=await api('/auth/v1/token?grant_type=password',{email:email.value.trim(),password:pass.value},false);cloud.session={...s,expires_at:s.expires_at||Date.now()/1000+s.expires_in};const r=await rpc('pt37_read');if(!tr(r.trainer))throw Error('Account non associato a un trainer');if(!Number.isSafeInteger(r.revision))throw Error('Risposta del database non valida');
 cloud.demo={state:cloneState(snapshot()),who};who=r.trainer;applyShared(r.state);cloud.active=true;cloud.revision=r.revision;cloud.baseline=JSON.stringify(snapshot());try{localStorage.setItem('pt37-config',JSON.stringify({url:cloud.url,key:cloud.key}));}catch(e){}pass.value='';close();$('trainer').disabled=true;$('trainer').value=who;$('trainerLabel').textContent='Trainer connesso';$('menuReset').hidden=true;$('reset').hidden=true;$('cloudLogin').hidden=true;document.querySelector('.demo').textContent='PILOTA 3.9';cloudLock(false);render();sharedStatus('Online · agenda condivisa');
 }catch(e){if(cloud.active&&cloud.demo){exitShared();}else if(cloud.demo){applyShared(cloud.demo.state);who=cloud.demo.who;cloud.demo=null;}cloud.session=null;status.textContent=e.message;login.disabled=false;}});
 body.append(el('p','sub','Per questa prova usa soltanto dati fittizi. Serve un account già associato al tuo nome nel database.'),field('Project URL',url),field('Chiave pubblica',key),field('Email',email),field('Password',pass),status,login);
}
$('cloudLogin').onclick=()=>{$('menuClose').click();loginShared()};$('cloudExit').onclick=exitShared;$('cloudRetry').onclick=()=>{if(!dirty()||confirm('Ricaricare i dati dal server? Le modifiche non confermate saranno scartate.'))void cloudRead(true)};$('cloudResend').onclick=()=>{if(!cloud.active||cloud.busy||cloud.conflict)return;cloud.blocked=false;sharedPersist();};
setInterval(()=>void cloudRead(),5000);window.addEventListener('online',()=>void cloudRead());window.addEventListener('offline',()=>{if(cloud.active){sharedStatus('Offline · le modifiche richiedono una connessione');$('cloudRetry').hidden=false;}});window.addEventListener('beforeunload',e=>{if(cloud.active&&(cloud.busy||cloud.blocked||dirty())){e.preventDefault();e.returnValue='';}});
