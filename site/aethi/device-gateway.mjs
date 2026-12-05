const $=id=>document.getElementById(id),code=$('device-code'),goal=$('device-goal'),status=$('device-status'),receipt=$('device-receipt');
let token='',revision=0,busy=false,online=false,desired='idle',timer,epoch=0,expires=0;
const allowed=['https://aethexflow.online','https://live.aethexflow.online'].includes(location.origin);
function update(){const connected=!!token&&Date.now()<expires;$('device-connect').disabled=busy||connected||!allowed;code.disabled=busy||connected;$('device-revoke').disabled=busy||!connected;$('device-submit').disabled=busy||!connected||(!online&&desired!=='run');$('device-stop').disabled=busy||!connected;}
function clear(message){epoch++;clearTimeout(timer);token='';code.value='';online=false;desired='idle';expires=0;status.textContent=message;update();}
async function call(op,fields={},key=token){
 const res=await fetch('/api/aethi-device',{method:'POST',cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json','Authorization':'Bearer '+key},body:JSON.stringify({op,...fields})});
 let data;try{data=await res.json();}catch{throw Error('Device gateway is not deployed.');}if(!res.ok)throw Object.assign(Error(data.error||'Request failed.'),{status:res.status});return data;
}
const labels={idle:'Idle',queued:'Task queued',running:'Running locally',paused:'Paused',stopping:'Stop requested',stopped:'Stopped',needs_review:'Model reported completion; review local output',completed_locally:'Local operation completed',blocked:'Stopped: permission or action blocked',failed:'Local task failed',limit_reached:'Step limit reached'};
function display(d){revision=d.revision;desired=d.desired;online=d.online===true;expires=Date.now()+d.expires_in*1000;status.textContent=(online?'Desktop connected':desired==='run'?'Awaiting desktop checkpoint; revisions can still be queued':'Desktop not responding')+' · revision '+revision;receipt.textContent=labels[d.report]||'Check desktop status.';update();}
function schedule(){clearTimeout(timer);if(!token)return;const e=epoch;timer=setTimeout(async()=>{if(e!==epoch)return;if(Date.now()>=expires){clear('Connection expired. Enroll again.');return;}if(busy){schedule();return;}try{const d=await call('status');if(e===epoch&&!busy)display(d);}catch(x){if(e!==epoch)return;if(x.status===401){clear(x.message);return;}online=false;status.textContent='Gateway unreachable; execution fails closed at the next device checkpoint.';update();}if(e===epoch)schedule();},3000);}
$('device-connect').addEventListener('click',async()=>{if(busy||token||!allowed)return;const c=code.value.trim();if(!/^[A-Za-z0-9_-]{43}$/.test(c)){status.textContent='Enter the private controller code from the desktop.';return;}busy=true;update();try{const d=await call('status',{},c);token=c;epoch++;display(d);schedule();}catch(e){status.textContent=e.message;}finally{code.value='';busy=false;update();}});
$('device-use').addEventListener('click',()=>{const t=$('ai-prompt').value.trim();if(t){goal.value=t.slice(0,3000);goal.focus();receipt.textContent='Copied as a draft. Review and send explicitly.';}else receipt.textContent='Write an Aethi message or use a template first.';});
async function command(op,extra={}){if(busy||!token)return;busy=true;update();try{display(await call(op,{revision,...extra}));}catch(e){receipt.textContent=e.message;if(e.status===401)clear(e.message);else if(e.status===409){try{display(await call('status'));}catch{}receipt.textContent='Task state changed. Review and retry.';}}finally{busy=false;update();schedule();}}
$('device-submit').addEventListener('click',()=>{const t=goal.value.trim();if(!t||t.length>3000){receipt.textContent='Enter a complete task of up to 3000 characters.';return;}command('submit',{goal:t});});
$('device-stop').addEventListener('click',()=>command('stop'));
$('device-revoke').addEventListener('click',async()=>{if(busy||!token)return;busy=true;update();try{await call('disconnect');clear('Connection revoked. Desktop will stop at its next checkpoint.');}catch(e){status.textContent=e.message+' Use local Stop to revoke the device.';}finally{busy=false;update();}});
window.addEventListener('pagehide',()=>clear('Tab closed. Use local Stop to revoke an armed session.'));
if(!allowed)status.textContent='Production AethexFlow origin required.';update();

$('device-export').addEventListener('click',()=>{
 const t=goal.value.trim();if(!t||t.length>3000||t.includes('\u0000')){receipt.textContent='Enter a task of 1–3000 characters.';return;}
 const u=URL.createObjectURL(new Blob([JSON.stringify({format:'aethi.desktop-draft.v1',task:t},null,2)],{type:'application/json'}));
 const a=document.createElement('a');a.href=u;a.download='aethi-desktop-task.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),3000);
 receipt.textContent='Draft prepared. Import and review it on your desktop.';
});
