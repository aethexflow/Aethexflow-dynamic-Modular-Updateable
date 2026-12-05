export async function onRequest({request,env}){
const reply=(d,s=200)=>Response.json(d,{status:s,headers:{'Cache-Control':'no-store'}});
if(request.method!=='GET')return reply({error:'Method not allowed.'},405);
if(!env.AUDIT_DB||!env.MODULE_RELEASES)return reply({modules:[],independentUpdates:false});
try{const {results}=await env.AUDIT_DB.prepare('SELECT r.module_id,r.revision,r.manifest FROM af_module_active a JOIN af_module_releases r ON r.module_id=a.module_id AND r.revision=a.revision').all();const modules=[];for(const row of results){try{const m=JSON.parse(row.manifest);if(m.id!==row.module_id||!/^[a-z][a-z0-9-]*$/.test(m.id)||!/^[a-f0-9]{64}$/.test(row.revision))continue;modules.push({...m,revision:row.revision,entry:'/api/module-release/'+m.id+'/'+row.revision+'/index.mjs'});}catch{}}return reply({modules,independentUpdates:true});}catch{return reply({error:'Module registry unavailable.'},503);}
}