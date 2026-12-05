export async function onRequest({request,env,params}){
const p=params.path;if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405});
if(!Array.isArray(p)||p.length!==3||!/^[a-z][a-z0-9-]*$/.test(p[0])||!/^[a-f0-9]{64}$/.test(p[1])||p[2]!=='index.mjs')return new Response('Not found',{status:404});
if(!env.MODULE_RELEASES||!env.AUDIT_DB)return new Response('Module releases not configured',{status:503});
const known=await env.AUDIT_DB.prepare('SELECT 1 AS present FROM af_module_releases WHERE module_id=? AND revision=?').bind(p[0],p[1]).first();if(!known)return new Response('Not found',{status:404});
const object=await env.MODULE_RELEASES.get('aethexflow/modules/'+p.join('/'));if(!object)return new Response('Not found',{status:404});
return new Response(request.method==='HEAD'?null:object.body,{headers:{'Content-Type':'text/javascript; charset=utf-8','X-Content-Type-Options':'nosniff','Cache-Control':'public, max-age=31536000, immutable','Cross-Origin-Resource-Policy':'same-origin'}});
}