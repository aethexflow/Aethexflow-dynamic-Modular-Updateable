// Direct browser-to-loopback handoff; no cloud API, credentials, or model access.
const $=id=>document.getElementById(id), base='http://127.0.0.1:8765';
const code=$('vision-code'),task=$('vision-task'),status=$('vision-status'),receipt=$('vision-receipt');
const pair=$('vision-pair'),send=$('vision-send'),disconnect=$('vision-disconnect');
let token='',expires=0,busy=false,lastId='',timer=null,generation=0;
const origins=new Set(['https://aethexflow.online','https://live.aethexflow.online']);
function update(){
 const connected=Boolean(token)&&Date.now()<expires;
 pair.disabled=busy||connected||!origins.has(location.origin);code.disabled=busy||connected;
 send.disabled=busy||!connected;disconnect.disabled=busy||!connected;
}
function forget(message){
 generation++;token='';expires=0;lastId='';code.value='';clearTimeout(timer);timer=null;status.textContent=message;update();
}
async function call(path,body,auth=token){
 const r=await fetch(base+path,{method:'POST',mode:'cors',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8000),headers:{'Content-Type':'application/json',...(auth?{'Authorization':'Bearer '+auth}:{})},body:JSON.stringify(body)});
 let d;try{d=await r.json();}catch{throw Error('Updated desktop agent not available.');}
 if(!r.ok)throw Object.assign(Error(d.error||'Desktop rejected this request.'),{status:r.status});
 return d;
}
function showReceipt(r){
 if(!r||r.id!==lastId)return;
 const labels={awaiting_review:'Draft sent. Review it in the desktop app.',loaded:'Draft loaded into desktop editor. Press Run Task there if you want to execute it.',declined:'Draft declined on desktop.',expired:'Draft expired. Send a new draft if needed.',busy:'Desktop is busy. Stop or finish the current task before sending another.'};
 receipt.textContent=labels[r.state]||'Unknown draft status. Check desktop app.';
}
function schedule(){
 clearTimeout(timer);if(!token)return;
 const g=generation;
 timer=setTimeout(async()=>{
  if(g!==generation)return;
  if(Date.now()>=expires){forget('Pairing expired. Generate a new code.');return;}
  if(busy){schedule();return;}
  try{const d=await call('/status',{});if(g!==generation)return;showReceipt(d.receipt);schedule();}
  catch(e){if(g===generation)forget('Connection lost or revoked. Pair again, or download a task draft.');}
 },3000);
}
pair.addEventListener('click',async()=>{
 if(busy||token||!origins.has(location.origin))return;
 const c=code.value.trim();if(!c){status.textContent='Generate a code in the desktop app first.';return;}
 busy=true;update();status.textContent='Connecting to your local desktop…';
 try{const d=await call('/pair',{code:c},'');if(typeof d.token!=='string'||!/^[A-Za-z0-9_-]{40,100}$/.test(d.token)||d.expires_in!==3600)throw Error('Unexpected pairing response.');
 token=d.token;expires=Date.now()+d.expires_in*1000;generation++;status.textContent='Connected to this computer. Desktop approval and local Run Task are required.';schedule();}
 catch(e){status.textContent=e.status?e.message:'Cannot reach the updated agent. Open it and allow local-network access when prompted, or use Download task draft.';}
 finally{code.value='';busy=false;update();}
});
disconnect.addEventListener('click',async()=>{
 if(busy||!token)return;busy=true;update();
 try{await call('/disconnect',{});forget('Disconnected. This does not stop an already running desktop task.');}
 catch{forget('Browser session cleared. Use Disconnect in the desktop app to revoke any remaining session.');}
 finally{busy=false;update();}
});
$('vision-use-prompt').addEventListener('click',()=>{
 const p=$('ai-prompt').value.trim();if(!p){receipt.textContent='Write a message or choose a template in Aethi first.';return;}
 task.value=p.slice(0,3000);receipt.textContent=p.length>3000?'First 3,000 characters copied. Review before sending.':'Message copied as a draft. Attachments and conversation history are not included.';task.focus();
});
function goal(){const t=task.value.trim();if(!t||t.length>3000||t.includes('\u0000'))throw Error('Enter a task of 1–3,000 characters.');return t;}
send.addEventListener('click',async()=>{
 if(busy||!token||Date.now()>=expires)return;
 let t;try{t=goal();}catch(e){receipt.textContent=e.message;return;}
 busy=true;update();
 try{const d=await call('/draft',{task:t});lastId=d.receipt?.id||'';showReceipt(d.receipt);}
 catch(e){receipt.textContent=e.status?e.message:'Delivery could not be confirmed. Check the desktop app before retrying.';if(e.status===401)forget('Pair again.');}
 finally{busy=false;update();}
});
$('vision-save').addEventListener('click',()=>{
 try{const t=goal();const url=URL.createObjectURL(new Blob([JSON.stringify({format:'aethi.desktop-draft.v1',task:t},null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='aethi-desktop-task.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);receipt.textContent='Draft prepared. Import it into the desktop app, review it and start locally.';}
 catch(e){receipt.textContent=e.message;}
});
window.addEventListener('pagehide',()=>forget('Pair again to reconnect.'));
if(!origins.has(location.origin))status.textContent='Direct pairing is available on the production AethexFlow origins only. Download task draft remains available.';
update();
