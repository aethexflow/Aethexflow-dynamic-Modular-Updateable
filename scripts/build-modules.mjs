import {readFile,readdir,writeFile,cp,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
export async function buildModules(output){
 const root=resolve('site/modules'),out=join(output,'modules'),layout=JSON.parse(await readFile(join(root,'layout.json'),'utf8'));
 const modules=[];
 for(const dir of await readdir(root,{withFileTypes:true})){
  if(!dir.isDirectory()||dir.name==='core')continue;
  const folder=join(root,dir.name),m=JSON.parse(await readFile(join(folder,'manifest.json'),'utf8'));
  if(m.schema!==1||m.id!==dir.name||!/^[a-z][a-z0-9-]*$/.test(m.id)||!/^\d+\.\d+\.\d+$/.test(m.version)||m.entry!=='index.mjs'||typeof m.enabled!=='boolean'||typeof m.title!=='string')throw Error('Invalid block manifest: '+dir.name);
  const digest=createHash('sha256');for(const name of (await readdir(folder)).sort()){const bytes=await readFile(join(folder,name));digest.update(name).update('\0').update(bytes);}
  const revision=digest.digest('hex').slice(0,20),dest=join(out,'releases',m.id,revision);await mkdir(dest,{recursive:true});await cp(folder,dest,{recursive:true});
  modules.push({...m,revision,entry:'/modules/releases/'+m.id+'/'+revision+'/'+m.entry});
 }
 modules.sort((a,b)=>(a.order??0)-(b.order??0)||a.id.localeCompare(b.id));
 await writeFile(join(out,'registry.json'),JSON.stringify({schema:1,layout,modules},null,2)+'\n');
 // Shell URLs are content-versioned too; the permanent HTML is generated from one source.
 const core=join(root,'core'),digest=createHash('sha256');for(const name of (await readdir(core)).sort())digest.update(name).update('\0').update(await readFile(join(core,name)));
 const rev=digest.digest('hex').slice(0,20),dest=join(out,'releases','core',rev);await mkdir(dest,{recursive:true});await cp(core,dest,{recursive:true});
 const shell=(await readFile(resolve('site/index.html'),'utf8')).replaceAll('/modules/core/','/modules/releases/core/'+rev+'/');
 await writeFile(join(output,'index.html'),shell);
 for(const m of modules){for(const route of m.routes||[]){if(!/^\/[a-z0-9-]+\/$/.test(route))throw Error('Invalid block route: '+route);const path=join(output,route.slice(1),'index.html');await mkdir(resolve(path,'..'),{recursive:true});await writeFile(path,shell);}}
}
