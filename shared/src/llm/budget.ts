import {isAuthzDecision,type CompletionKind} from './authzDecision.ts';
import {createHash} from 'node:crypto';
import {isExplanation,type Complete} from './explain.ts';
import type {ScanQueries} from '../db/queries.ts';
type Store=Pick<ScanQueries,'reserveLlmTokens'|'getLlmCached'|'putLlmCached'>;
// Reserve a conservative input bound (UTF-8 byte count plus schema/protocol allowance)
// and the provider's maximum completion tokens. Never refund failed attempts.
export function makeBudgetedComplete(options:{scanId:string;store:Store;complete:Complete;scanCap:number;dailyCap:number;kind?:CompletionKind}):Complete{
 const validate=options.kind==='authz'?isAuthzDecision:isExplanation;
 const version=options.kind==='authz'?'authz-v1':'explain-v1';
 return async prompt=>{
  if(prompt.length>2000)return;
  const key=createHash('sha256').update('groq:openai/gpt-oss-20b:'+version+'\0'+prompt).digest('hex');
  const cached=await options.store.getLlmCached(key);
  if(validate(cached))return cached;
  const tokens=Buffer.byteLength(prompt,'utf8')+1024+800;
  if(!await options.store.reserveLlmTokens(options.scanId,tokens,options.scanCap,options.dailyCap))return;
  const result=await options.complete(prompt);
  if(!validate(result))return;
  try{await options.store.putLlmCached(key,result);}catch{/* A cache write failure does not lose safe guidance. */}
  return result;
 };
}
