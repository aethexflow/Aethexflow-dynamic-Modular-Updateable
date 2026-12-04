export type Semver = `${number}.${number}.${number}`;
export type Capability = 'text'|'vision'|'audio.input'|'audio.output'|'files'|'tool-calling'|'structured-output'|'reasoning'|'image-generation'|'embeddings'|'long-context'|'citations'|'computer-use'|'realtime'|(string & {});
export interface ModuleManifest { id:string; version:Semver; name:string; description?:string; requires?:Record<string,string>; provides?:Capability[]; entrypoint?:string; channel?:'stable'|'beta'|'experimental'; }
export type ModuleState = 'installed'|'enabled'|'disabled'|'failed';
export interface RegisteredModule { manifest:ModuleManifest; state:ModuleState; error?:{code:string;message:string}; }
export interface FeatureFlag { key:string; enabled:boolean; rollout?:number; description?:string; }
export interface ModuleContext { readonly moduleId:string; readonly signal:AbortSignal; readonly capabilities:ReadonlySet<Capability>; log(event:string,data?:Record<string,unknown>):void; }
export interface AethexModule { manifest:ModuleManifest; enable(context:ModuleContext):Promise<void>; disable(context:ModuleContext):Promise<void>; }
export class ModuleRegistry {
  private readonly modules=new Map<string,RegisteredModule>(); private readonly capabilities=new Map<Capability,Set<string>>();
  register(module:AethexModule):RegisteredModule { if(this.modules.has(module.manifest.id)) throw new Error(`Module already registered: ${module.manifest.id}`); const record={manifest:module.manifest,state:'installed' as const}; this.modules.set(module.manifest.id,record); for(const capability of module.manifest.provides??[]){const owners=this.capabilities.get(capability)??new Set<string>();owners.add(module.manifest.id);this.capabilities.set(capability,owners);} return record; }
  get(id:string){return this.modules.get(id);} list(){return [...this.modules.values()];} providersFor(capability:Capability){return [...(this.capabilities.get(capability)??[])];}
  dependencyOrder(){const visiting=new Set<string>(),visited=new Set<string>(),order:string[]=[]; const visit=(id:string):void=>{if(visiting.has(id))throw new Error(`Circular module dependency: ${id}`);if(visited.has(id))return;const module=this.modules.get(id);if(!module)throw new Error(`Missing module dependency: ${id}`);visiting.add(id);for(const dep of Object.keys(module.manifest.requires??{}))visit(dep);visiting.delete(id);visited.add(id);order.push(id);};for(const id of this.modules.keys())visit(id);return order;}
}
export class FeatureFlagRegistry { private readonly flags=new Map<string,FeatureFlag>(); set(flag:FeatureFlag){this.flags.set(flag.key,flag);} get(key:string){return this.flags.get(key);} enabled(key:string,bucket=0){const flag=this.flags.get(key);return Boolean(flag?.enabled&&(flag.rollout===undefined||bucket<flag.rollout));} }
