import {listTools,callTool} from '../_shared/mcp-tools.js';
export async function onRequest({request,env}){
 const reply=(d,s=200)=>Response.json(d,{status:s,headers:{'Cache-Control':'no-store'}});
 if(env.AF_TOOLBOX_ENABLED!=='true')return reply({error:'Server toolbox not enabled.'},503);
 if(request.method==='GET')return reply({tools:listTools()});
 // Browser tools run locally in the workspace. No anonymous server execution.
 return reply({error:'Method not allowed. Use the authorized MCP endpoint for server execution.'},405);
}
