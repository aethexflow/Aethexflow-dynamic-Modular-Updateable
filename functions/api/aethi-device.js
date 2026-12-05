// Outbound-only device gateway. No remote shell, screenshot, files, or model endpoint.
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const err=(message,status=400)=>Object.assign(Error(message),{status});
const origins=new Set(['https://aethexflow.online','https://live.aethexflow.online']);
const valid=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{43}$/.test(s);
async function hash(s){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(x=>x.toString(16).padStart(2,'0')).join('');}
function token(){return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
async function read(request){
 if(request.headers.get('Content-Type')?.split(';')[0]!=='application/json')throw err('JSON required.',415);
 const r=request.body?.getReader();if(!r)throw err('JSON required.');
 let n=0,s='';const dec=new TextDecoder();
 try{for(;;){const {value,done}=await r.read();if(done)break;n+=value.byteLength;if(n>16000){await r.cancel();throw err('Request too large.',413);}s+=dec.decode(value,{stream:true});}try{const p=JSON.parse(s+dec.decode());if(!p||typeof p!=='object'||Array.isArray(p))throw Error();return p;}catch{throw err('Invalid JSON.');}}finally{r.releaseLock();}
}
const view=(r,now)=>({revision:r.revision,desired:r.desired,report:r.report,online:r.heartbeat>now-20000,expires_in:Math.max(0,Math.floor((r.session_expires-now)/1000))});
export async function onRequest({request,env}){
 try{
  if(env.AETHI_DEVICE_GATEWAY_ENABLED!=='true'||!env.AUDIT_DB)return json({error:'Device gateway is not configured.'},503);
  if(request.method!=='POST')return json({error:'Method not allowed.'},405);
  const p=await read(request),db=env.AUDIT_DB,now=Date.now(),origin=request.headers.get('Origin');
  if(p.op==='enroll'){
   if(origin||!valid(p.code))throw err('Enrollment rejected.',401);
   const device=token(),controller=token(),eh=await hash(p.code),dh=await hash(device),ch=await hash(controller);
   const row=await db.prepare('UPDATE aethi_device_sessions SET device_hash=?,controller_hash=?,session_expires=?,heartbeat=?,updated=? WHERE enrollment_hash=? AND enrollment_expires>? AND device_hash IS NULL AND revoked=0 RETURNING revision').bind(dh,ch,now+3600000,now,now,eh,now).first();
   if(!row)throw err('Enrollment code is invalid, used or expired.',401);
   return json({device,controller,expires_in:3600});
  }
  const controllerOps=new Set(['status','submit','stop','disconnect']),deviceOps=new Set(['poll','report','revoke']);
  const isController=controllerOps.has(p.op);
  if(!isController&&!deviceOps.has(p.op))throw err('Unknown operation.');
  if(isController){if(!origins.has(origin)||origin!==new URL(request.url).origin)throw err('Origin rejected.',403);}
  else if(origin)throw err('Device request rejected.',403);
  const raw=request.headers.get('Authorization')||'',key=raw.startsWith('Bearer ')?raw.slice(7):'';
  if(!valid(key))throw err('Pairing required.',401);
  const digest=await hash(key),field=isController?'controller_hash':'device_hash';
  const row=await db.prepare('SELECT * FROM aethi_device_sessions WHERE '+field+'=? AND revoked=0 AND session_expires>?').bind(digest,now).first();
  if(!row)throw err('Session expired or revoked.',401);
  if(p.op==='status')return json(view(row,now));
  if(p.op==='poll'){
   if(row.heartbeat<now-10000)await db.prepare('UPDATE aethi_device_sessions SET heartbeat=? WHERE device_hash=? AND revoked=0 AND session_expires>?').bind(now,digest,now).run();
   return json({...view(row,now),goal:row.desired==='run'?row.goal:''});
  }
  if(p.op==='disconnect'||p.op==='revoke'){
   await db.prepare('UPDATE aethi_device_sessions SET revoked=1,goal=?,desired=?,updated=? WHERE '+field+'=?').bind('','stop',now,digest).run();
   return json({ok:true});
  }
  if(!Number.isSafeInteger(p.revision)||p.revision<0)throw err('Invalid revision.');
  if(p.op==='report'){
   if(!['running','paused','needs_review','completed_locally','blocked','stopped','failed','limit_reached'].includes(p.report))throw err('Invalid status.');
   const terminal=!['running','paused'].includes(p.report);
   const updated=await db.prepare("UPDATE aethi_device_sessions SET report=?,desired=CASE WHEN ?=1 THEN 'idle' ELSE desired END,goal=CASE WHEN ?=1 THEN '' ELSE goal END,heartbeat=?,updated=? WHERE device_hash=? AND revision=? AND revoked=0 AND session_expires>? AND desired IN ('run','stop') RETURNING revision,desired,report,heartbeat,session_expires").bind(p.report,terminal?1:0,terminal?1:0,now,now,digest,p.revision,now).first();
   if(!updated)throw err('Task revision changed.',409);return json(view(updated,now));
  }
  let goal='';
  if(p.op==='submit'){
   if(typeof p.goal!=='string'||!p.goal.trim()||p.goal.length>3000||p.goal.includes('\u0000'))throw err('Use 1–3000 characters.');
   goal=p.goal.trim();
   if(row.heartbeat<now-20000&&row.desired!=='run')throw err('Desktop is offline. Reconnect before sending a new task.',409);
  }
  const desired=p.op==='stop'?'stop':'run';
  const updated=await db.prepare("UPDATE aethi_device_sessions SET revision=revision+1,goal=?,desired=?,report=?,updated=? WHERE controller_hash=? AND revision=? AND revoked=0 AND session_expires>? RETURNING revision,desired,report,heartbeat,session_expires").bind(goal,desired,desired==='run'?'queued':'stopping',now,digest,p.revision,now).first();
  if(!updated)throw err('Task changed. Refresh status and retry.',409);
  return json(view(updated,now));
 }catch(e){return json({error:e.status?e.message:'Device gateway unavailable.'},e.status||503);}
}
