import {listTools,callTool} from '../_shared/mcp-tools.js';
// Stateless legacy Streamable HTTP compatibility: 2025-11-25.
// No arbitrary URL fetching, shell execution, or access to private resources.
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const protocol='2025-11-25';
function equal(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let x=0;for(let i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);return x===0;}
async function parse(request){const reader=request.body?.getReader();if(!reader)throw Error('Missing body');const decoder=new TextDecoder();let n=0,text='';try{for(;;){const {value,done}=await reader.read();if(done)break;n+=value.byteLength;if(n>450000){await reader.cancel();throw Error('Request too large');}text+=decoder.decode(value,{stream:true});}return JSON.parse(text+decoder.decode());}finally{reader.releaseLock();}}
export async function onRequest({request,env}){
 const origin=request.headers.get('Origin');if(origin&&origin!==new URL(request.url).origin)return reply({error:'Origin rejected.'},403);
 if(env.AF_MCP_ENABLED!=='true'||typeof env.AF_MCP_TOKEN!=='string'||env.AF_MCP_TOKEN.length<32)return reply({error:'MCP is not configured.'},503);
 if(!equal(request.headers.get('Authorization')||'','Bearer '+env.AF_MCP_TOKEN))return new Response('Unauthorized',{status:401,headers:{'WWW-Authenticate':'Bearer','Cache-Control':'no-store'}});
 if(request.method!=='POST')return new Response(null,{status:405,headers:{Allow:'POST'}});
 const version=request.headers.get('MCP-Protocol-Version');if(version&&version!==protocol)return reply({error:'Unsupported MCP protocol version.'},400);
 let p;try{p=await parse(request);}catch{return reply({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Invalid or oversized JSON.'}},400);}
 const id=p?.id??null,err=(code,message)=>reply({jsonrpc:'2.0',id,error:{code,message}}),ok=result=>reply({jsonrpc:'2.0',id,result});
 if(!p||p.jsonrpc!=='2.0'||typeof p.method!=='string'||(p.id!==undefined&&typeof p.id!=='string'&&typeof p.id!=='number'))return err(-32600,'Invalid Request');
 if(p.id===undefined){return new Response(null,{status:202});}
 if(p.method==='initialize')return ok({protocolVersion:protocol,capabilities:{tools:{}},serverInfo:{name:'AethexFlow',version:'1.0.0'}});
 if(p.method==='ping')return ok({});
 if(p.method==='tools/list')return ok({tools:listTools()});
 if(p.method==='tools/call'){try{return ok(callTool(p.params?.name,p.params?.arguments));}catch(e){return err(-32602,e.message);}}
 return err(-32601,'Method not found');
}
