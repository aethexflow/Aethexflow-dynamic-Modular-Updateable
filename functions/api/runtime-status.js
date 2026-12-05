import {providers} from '../_shared/providers.js';
export function onRequest({request,env}){
 if(request.method!=='GET')return new Response(null,{status:405});
 return Response.json({providers:providers(env).map(p=>({id:p.id,label:p.label,model:p.model})),membership:env.AF_MEMBERSHIP_ENABLED==='true'&&!!env.AUDIT_DB,deviceGateway:env.AETHI_DEVICE_GATEWAY_ENABLED==='true'&&!!env.AUDIT_DB,mcp:env.AF_MCP_ENABLED==='true'&&typeof env.AF_MCP_TOKEN==='string'&&env.AF_MCP_TOKEN.length>=32,toolbox:env.AF_TOOLBOX_ENABLED==='true',databaseBound:!!env.AUDIT_DB},{headers:{'Cache-Control':'no-store'}});
}
