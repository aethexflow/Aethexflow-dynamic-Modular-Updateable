import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
const [id,rollback]=process.argv.slice(2),bucket=process.env.CF_MODULE_BUCKET,db=process.env.CF_D1_NAME;
if(!/^[a-z][a-z0-9-]*$/.test(id||'')||id==='core'||!bucket||!db||!process.env.CLOUDFLARE_API_TOKEN||!process.env.CLOUDFLARE_ACCOUNT_ID)throw Error('Block ID, existing R2 bucket, D1 name and Cloudflare credentials required.');
function wrangler(args){const p=spawnSync(process.platform==='win32'?'npx.cmd':'npx',['--yes','wrangler@4',...args],{stdio:'inherit'});if(p.status!==0)throw Error('Wrangler operation failed.');}
const quote=s=>"'"+String(s).replaceAll("'","''")+"'";
const folder=await mkdtemp(join(tmpdir(),'af-block-'));
try{let sql;if(rollback){if(!/^[a-f0-9]{64}$/.test(rollback))throw Error('Invalid rollback revision.');sql='INSERT INTO af_module_active(module_id,revision) SELECT module_id,revision FROM af_module_releases WHERE module_id='+quote(id)+' AND revision='+quote(rollback)+' ON CONFLICT(module_id) DO UPDATE SET revision=excluded.revision;';}
else{const manifest=JSON.parse(await readFile('site/modules/'+id+'/manifest.json','utf8'));if(manifest.id!==id||manifest.schema!==1||manifest.entry!=='index.mjs'||typeof manifest.enabled!=='boolean'||typeof manifest.title!=='string'||!/^\d+\.\d+\.\d+$/.test(manifest.version))throw Error('Invalid manifest.');
const source=await readFile('site/modules/'+id+'/index.mjs');const revision=createHash('sha256').update(JSON.stringify(manifest)).update('\0').update(source).digest('hex');const file=join(folder,'index.mjs');await writeFile(file,source);
wrangler(['r2','object','put',bucket+'/aethexflow/modules/'+id+'/'+revision+'/index.mjs','--file',file,'--content-type','text/javascript','--remote']);
sql='INSERT OR IGNORE INTO af_module_releases(module_id,revision,manifest,created_at) VALUES('+[quote(id),quote(revision),quote(JSON.stringify(manifest)),Date.now()].join(',')+');\nINSERT INTO af_module_active(module_id,revision) VALUES('+quote(id)+','+quote(revision)+') ON CONFLICT(module_id) DO UPDATE SET revision=excluded.revision;';
console.log('Publishing block '+id+' revision '+revision);}
const sqlPath=join(folder,'activate.sql');await writeFile(sqlPath,sql);wrangler(['d1','execute',db,'--remote','--file',sqlPath,'--yes']);
}finally{await rm(folder,{recursive:true,force:true});}
