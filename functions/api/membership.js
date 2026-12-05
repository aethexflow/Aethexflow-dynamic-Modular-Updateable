import {reply,lookup,memberFor} from '../_shared/membership.js';
const cookie=(value,age)=>'__Host-af_access='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+age;
function legacyOffer(env){
 const raw=String(env.AF_MONTHLY_PRICE_USD_CENTS||'');
 if(!/^\d+$/.test(raw)||!Number.isSafeInteger(Number(raw))||Number(raw)<1)return null;
 const offer={priceUsdCents:Number(raw),period:'month',checkoutUrl:null};
 try{const u=new URL(env.AF_MONTHLY_CHECKOUT_URL);if(env.AF_MONTHLY_CHECKOUT_ENABLED==='true'&&u.protocol==='https:'&&/^[a-z0-9-]+\.lemonsqueezy\.com$/.test(u.hostname)&&/^\/checkout\/buy\/[a-zA-Z0-9-]+$/.test(u.pathname)&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash)offer.checkoutUrl=u.href;}catch{}
 return offer;
}
const publicMember=m=>m?{tier:m.tier,dailyAiLimit:m.daily_ai_limit,expiresAt:m.expires_at}:{tier:'free'};
async function payload(request){
 if(request.headers.get('Content-Type')?.split(';')[0]!=='application/json')throw new Error('JSON required.');
 const reader=request.body?.getReader();if(!reader)throw new Error('JSON required.');
 let size=0;const decoder=new TextDecoder();let body='';
 try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>90000){await reader.cancel();throw new Error('Request too large.');}body+=decoder.decode(value,{stream:true});}return JSON.parse(body+decoder.decode());}finally{reader.releaseLock();}
}
export async function onRequest({request,env}){
 try{
  if(request.method==='GET'){
   const member=await memberFor(request,env);
   let script=null;
   if(member)script=await env.AUDIT_DB.prepare('SELECT script,updated_at FROM af_member_scripts WHERE member_id=? AND updated_at>?').bind(member.id,Date.now()-86400000).first();
   return reply({enabled:env.AF_MEMBERSHIP_ENABLED==='true'&&!!env.AUDIT_DB,member:publicMember(member),monthlyOffer:legacyOffer(env),script:script?.script??null});
  }
  if(request.method!=='POST')return reply({error:'Method not allowed.'},405);
  if(request.headers.get('Origin')!==new URL(request.url).origin)return reply({error:'Origin rejected.'},403);
  let p;try{p=await payload(request);}catch{return reply({error:'Invalid or oversized JSON.'},400);}
  if(p?.op==='disconnect')return reply({ok:true},200,{'Set-Cookie':cookie('',0)});
  if(env.AF_MEMBERSHIP_ENABLED!=='true'||!env.AUDIT_DB)return reply({error:'Membership activation is not configured.'},503);
  if(p?.op==='activate'){
   const member=await lookup(env,p.code);
   if(!member)return reply({error:'Access code invalid, expired or revoked.'},401);
   return reply({member:publicMember(member)},200,{'Set-Cookie':cookie(p.code,Math.min(2592000,Math.floor((member.expires_at-Date.now())/1000)))});
  }
  const member=await memberFor(request,env);if(!member)return reply({error:'Active membership required.'},401);
  if(p?.op==='save-script'){
   if(typeof p.script!=='string'||p.script.length>20000)return reply({error:'Script must be text up to 20,000 characters.'},400);
   await env.AUDIT_DB.prepare('INSERT INTO af_member_scripts(member_id,script,updated_at) VALUES(?,?,?) ON CONFLICT(member_id) DO UPDATE SET script=excluded.script,updated_at=excluded.updated_at').bind(member.id,p.script,Date.now()).run();
   return reply({ok:true});
  }
  if(p?.op==='delete-script'){
   await env.AUDIT_DB.prepare('DELETE FROM af_member_scripts WHERE member_id=?').bind(member.id).run();return reply({ok:true});
  }
  return reply({error:'Unknown operation.'},400);
 }catch{return reply({error:'Membership service unavailable. Check D1 migration and settings.'},503);}
}
