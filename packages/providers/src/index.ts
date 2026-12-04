import type {Capability,Semver} from '@aethexflow/kernel';
export interface ProviderModelManifest { id:string; providerId:string; displayName:string; capabilities:Capability[]; contextWindow?:number; parameterSchema?:Record<string,unknown>; pricing?:{inputPerMillion?:number;outputPerMillion?:number;currency?:string}; }
export interface ProviderRequest { model:string; input:unknown; parameters?:Record<string,unknown>; signal?:AbortSignal; }
export interface ProviderEvent { type:'delta'|'tool-call'|'usage'|'citation'|'done'|'error'; data:unknown; }
export interface ProviderAdapter { readonly id:string; readonly version:Semver; discover():Promise<ProviderModelManifest[]>; stream(request:ProviderRequest):AsyncIterable<ProviderEvent>; health():Promise<ProviderHealth>; }
export type ProviderStatus='healthy'|'degraded'|'unavailable'|'unknown';
export interface ProviderHealth { providerId:string; status:ProviderStatus; checkedAt:string; latencyMs?:number; message?:string; }
export interface RoutingPolicy { requiredCapabilities?:Capability[]; privacy?:'cloud-ok'|'no-training'|'local-only'; maxCost?:number; maxLatencyMs?:number; fallbackProviderIds?:string[]; }
export class ProviderRegistry { private readonly adapters=new Map<string,ProviderAdapter>(); register(adapter:ProviderAdapter){if(this.adapters.has(adapter.id))throw new Error(`Provider already registered: ${adapter.id}`);this.adapters.set(adapter.id,adapter);} get(id:string){return this.adapters.get(id);} list(){return [...this.adapters.values()];} async models(){return(await Promise.all(this.list().map(p=>p.discover()))).flat();} }
