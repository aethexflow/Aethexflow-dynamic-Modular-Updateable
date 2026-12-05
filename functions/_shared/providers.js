const error=(message,status=502)=>Object.assign(Error(message),{status});
const list=s=>typeof s==='string'?[...new Set(s.split(',').map(x=>x.trim()).filter(x=>x&&x.length<=180))]:[];
const has=(env,k)=>typeof env[k]==='string'&&!!env[k].trim();
export function providers(env){
 if(!env.AUDIT_DB||typeof env.AUDIT_RATE_SECRET!=='string'||env.AUDIT_RATE_SECRET.length<32)return [];
 const result=[];
 function add(id,label,models,kind,key,url){for(const [i,model] of models.entries())result.push({id:i===0?id:id+':'+model,label,model,kind,key,url});}
 if(env.AI)add('workers-ai','Workers AI',list(env.AETHI_WORKERS_AI_MODELS||env.AETHI_WORKERS_AI_MODEL).filter(m=>/^@(?:cf|hf)\/[\w./-]+$/.test(m)),'workers');
 if(has(env,'AETHI_OPENROUTER_KEY'))add('openrouter','OpenRouter',list(env.AETHI_OPENROUTER_MODELS||env.AETHI_OPENROUTER_MODEL),'compatible','AETHI_OPENROUTER_KEY','https://openrouter.ai/api/v1/chat/completions');
 if(has(env,'OPENAI_API_KEY'))add('openai','OpenAI',list(env.OPENAI_MODELS||env.OPENAI_MODEL),'openai','OPENAI_API_KEY','https://api.openai.com/v1/chat/completions');
 if(has(env,'ANTHROPIC_API_KEY'))add('anthropic','Anthropic',list(env.ANTHROPIC_MODELS||env.ANTHROPIC_MODEL),'anthropic','ANTHROPIC_API_KEY','https://api.anthropic.com/v1/messages');
 if(has(env,'GEMINI_API_KEY'))add('gemini','Gemini',list(env.GEMINI_MODELS||env.GEMINI_MODEL).filter(m=>/^[\w.-]+$/.test(m)),'gemini','GEMINI_API_KEY');
 // Only operator-configured service bindings for private compatible endpoints.
 // Never fetch arbitrary user-supplied URLs or forward a provider key to them.
 if(env.COMPATIBLE_AI&&has(env,'AF_COMPATIBLE_API_KEY'))add('compatible','Compatible API',list(env.AF_COMPATIBLE_MODELS),'service','AF_COMPATIBLE_API_KEY');
 return result;
}
function integer(value,fallback,min,max){if(value===undefined||value==='')return fallback;const n=Number(value);if(!Number.isSafeInteger(n)||n<min||n>max)throw error('Invalid runtime configuration.',503);return n;}
function textOf(d){return d?.choices?.[0]?.message?.content;}
export async function generate(env,p,chat,signal){
 const max=integer(env.AF_AI_MAX_OUTPUT_TOKENS,undefined,1,1000000),timeout=integer(env.AF_AI_TIMEOUT_MS,50000,1000,120000);
 const controller=AbortSignal.any([signal||new AbortController().signal,AbortSignal.timeout(timeout)]);
 let response,text,usage=null;
 if(p.kind==='workers'){
  response=await env.AI.run(p.model,{messages:chat,...(max?{max_tokens:max}:{})});
  text=response?.response??textOf(response);usage=response?.usage??null;
 }else{
  const headers={'Content-Type':'application/json'};let body,url=p.url;
  if(p.kind==='anthropic'){
   if(!max)throw error('Configure AF_AI_MAX_OUTPUT_TOKENS for Anthropic.',503);
   headers['x-api-key']=env[p.key];headers['anthropic-version']='2023-06-01';
   body={model:p.model,system:chat[0].content,messages:chat.slice(1),max_tokens:max};
  }else if(p.kind==='gemini'){
   url='https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(p.model)+':generateContent';headers['x-goog-api-key']=env[p.key];
   body={systemInstruction:{parts:[{text:chat[0].content}]},contents:chat.slice(1).map(m=>({role:m.role==='assistant'?'model':'user',parts:[{text:m.content}]})),...(max?{generationConfig:{maxOutputTokens:max}}:{})};
  }else{
   headers.Authorization='Bearer '+env[p.key];body={model:p.model,messages:chat,stream:false,...(max?(p.kind==='openai'?{max_completion_tokens:max}:{max_tokens:max}):{})};
   if(p.kind==='service')url='https://compatible.internal/v1/chat/completions';
  }
  const options={method:'POST',headers,body:JSON.stringify(body),redirect:'error',signal:controller};
  const r=p.kind==='service'?await env.COMPATIBLE_AI.fetch(new Request(url,options)):await fetch(url,options);
  if(!r.ok)throw error(r.status===429?'Selected provider rate limit reached.':'Selected provider request failed (HTTP '+r.status+').',r.status===429?429:502);
  response=await r.json();
  if(p.kind==='anthropic')text=response.content?.filter(x=>x.type==='text').map(x=>x.text).join('\n');
  else if(p.kind==='gemini')text=response.candidates?.[0]?.content?.parts?.filter(x=>!x.thought).map(x=>x.text||'').join('');
  else text=textOf(response);
  usage=response.usage??response.usageMetadata??null;
 }
 if(typeof text!=='string'||!text.trim())throw error('The selected model did not return text.');
 const normalized=usage?{inputTokens:usage.prompt_tokens??usage.input_tokens??usage.promptTokenCount??null,outputTokens:usage.completion_tokens??usage.output_tokens??usage.candidatesTokenCount??null,totalTokens:usage.total_tokens??usage.totalTokenCount??null}:null;
 return {answer:text,usage:normalized};
}
