export const reply=(body,status=200,headers={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
export const validCode=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{43}$/.test(s);
export async function lookup(env,code){
 if(env.AF_MEMBERSHIP_ENABLED!=='true'||!env.AUDIT_DB||!validCode(code))return null;
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code));
 const hash=[...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('');
 return env.AUDIT_DB.prepare('SELECT id,tier,daily_ai_limit,expires_at FROM af_memberships WHERE access_hash=? AND revoked=0 AND expires_at>?').bind(hash,Date.now()).first();
}
export async function memberFor(request,env){
 const code=(request.headers.get('Cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('__Host-af_access='))?.slice('__Host-af_access='.length);
 return lookup(env,code);
}
