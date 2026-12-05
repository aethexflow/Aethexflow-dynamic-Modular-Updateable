// Adapted from R8.6 modern/src/tools.ts openImageCompressor and image-utils.ts.
// No provider, persistent storage, or network upload is used.
const $=id=>document.getElementById(id);
const urls=new Set();
const formats={'image/webp':'webp','image/jpeg':'jpg','image/png':'png'};
const mib=n=>(n/1048576).toFixed(2)+' MiB';
let running=false, generation=0;
function clear(){
  for(const url of urls)URL.revokeObjectURL(url);
  urls.clear();$('results').replaceChildren();$('clear').hidden=true;
}
function result(file,detail,blob){
  const row=document.createElement('div');row.className='batch-row';
  const info=document.createElement('div'),name=document.createElement('strong'),note=document.createElement('p');
  name.textContent=file.name;note.textContent=detail;info.append(name,note);row.append(info);
  if(blob){
    const url=URL.createObjectURL(blob);urls.add(url);
    const a=document.createElement('a');a.className='button secondary';a.href=url;
    a.download=(file.name.replace(/\.[^.]+$/,'')||'image')+'-aethex.'+formats[blob.type];a.textContent='Download';row.append(a);
  }
  $('results').append(row);$('clear').hidden=false;
}
async function convert(file,edge,format,quality){
  if(file.size>25*1048576)throw new Error('File exceeds 25 MiB.');
  const url=URL.createObjectURL(file),image=new Image();
  let canvas;
  try{
    image.src=url;await image.decode();
    const w=image.naturalWidth,h=image.naturalHeight;
    if(!w||!h||w*h>40000000)throw new Error('Image is empty or exceeds 40 megapixels.');
    const scale=Math.min(1,edge/Math.max(w,h));
    canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
    const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Canvas unavailable.');
    if(format==='image/jpeg'){ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);}
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,format,quality));
    if(!blob||blob.type!==format)throw new Error('This browser cannot encode the selected format.');
    return {blob,width:canvas.width,height:canvas.height};
  }finally{URL.revokeObjectURL(url);if(canvas){canvas.width=0;canvas.height=0;}}
}
$('batch-form').addEventListener('submit',async e=>{
  e.preventDefault();if(running)return;
  const files=[...$('files').files],edge=Number($('edge').value),format=$('format').value,quality=Number($('quality').value)/100;
  if(!files.length||files.length>20||files.reduce((n,f)=>n+f.size,0)>100*1048576){$('status').textContent='Choose 1–20 images with a combined size of at most 100 MiB.';return;}
  if(!Number.isInteger(edge)||edge<64||edge>4096||!Object.hasOwn(formats,format)||!Number.isFinite(quality)||quality<.1||quality>1)return;
  clear();running=true;const current=++generation;$('controls').disabled=true;$('clear').disabled=true;
  let done=0;
  try{
    for(let i=0;i<files.length;i++){
      if(current!==generation)return;
      $('status').textContent='Processing '+(i+1)+' of '+files.length+'…';
      try{
        const {blob,width,height}=await convert(files[i],edge,format,quality);
        if(current!==generation)return;
        result(files[i],mib(files[i].size)+' → '+mib(blob.size)+' · '+width+' × '+height+(blob.size>files[i].size?' · output is larger than original':''),blob);done++;
      }catch(error){if(current!==generation)return;result(files[i],error.message||'Could not process image.');}
    }
    $('status').textContent=done+' of '+files.length+' images ready. Download each result.';
  }finally{if(current===generation){running=false;$('controls').disabled=false;$('clear').disabled=false;}}
});
$('clear').addEventListener('click',()=>{if(!running){clear();$('status').textContent='Results cleared.';}});
window.addEventListener('pagehide',()=>{generation++;running=false;clear();$('controls').disabled=false;$('clear').disabled=false;$('status').textContent='Choose files to start.';});
