import type {Capability} from '@aethexflow/kernel'; import type {RoutingPolicy} from '@aethexflow/providers';
export interface ContentBlock { type:string; data:unknown; }
export interface ChatMessage { id:string; role:'system'|'user'|'assistant'|'tool'; content:ContentBlock[]; model?:string; createdAt:string; }
export interface ChatRequest { conversationId?:string; messages:ChatMessage[]; model?:string; policy?:RoutingPolicy; capabilities?:Capability[]; }
export interface ChatResponse { requestId:string; message:ChatMessage; usage?:{inputTokens?:number;outputTokens?:number;cost?:number}; providerId?:string; }
export interface ApiError { code:string; message:string; requestId:string; retryable:boolean; details?:unknown; }
export const apiVersion='v1'; export function healthPayload(version:string){return {status:'ok' as const,version,apiVersion,timestamp:new Date().toISOString()};}
