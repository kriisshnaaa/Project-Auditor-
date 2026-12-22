import type {ScanQueries} from './db/queries.ts';
import {normalizeDomain,type makeDomainVerifier} from './verify.ts';
import {approvedScopePaths,scopeId} from './scopePolicy.ts';
type Store=Pick<ScanQueries,'createScopeAuthorization'|'getScopeAuthorization'|'revokeScopeAuthorization'>;
type Verifier=Pick<ReturnType<typeof makeDomainVerifier>,'verifiedChallenge'>;
export function validateScopeRequest(value:unknown):value is {domain:string;paths:string[];confirmed:true}{
 if(!value||typeof value!=='object')return false;
 const {domain,paths,confirmed}=value as Record<string,unknown>;
 return typeof domain==='string'&&Boolean(normalizeDomain(domain))&&approvedScopePaths(paths)&&confirmed===true;
}
/** Scope record only; it cannot enqueue, approve, or execute an active scan. */
export function makeScopeAuthorization(store:Store,verifier:Verifier){
 return {
  async create(accountId:string,input:unknown){
   if(!validateScopeRequest(input))throw new Error('Invalid authorization');
   const domain=normalizeDomain(input.domain)!;
   const proofHash=await verifier.verifiedChallenge(accountId,domain);
   if(!proofHash)return null;
   return store.createScopeAuthorization(accountId,domain,[...input.paths],proofHash);
  },
  async check(accountId:string,id:string,domain:string,path:string){
   if(!scopeId(id)||normalizeDomain(domain)!==domain||!approvedScopePaths([path]))return false;
   const grant=await store.getScopeAuthorization(accountId,id);
   if(!grant||grant.domain!==domain||!grant.paths.includes(path))return false;
   const proofHash=await verifier.verifiedChallenge(accountId,domain);
   if(!proofHash||proofHash!==grant.proofHash)return false;
   // Recheck after I/O for expiry, token rotation or owner revocation.
   const current=await store.getScopeAuthorization(accountId,id);
   return Boolean(current&&current.proofHash===proofHash&&current.domain===domain&&current.paths.includes(path));
  },
  async revoke(accountId:string,id:string){
   return scopeId(id)&&await store.revokeScopeAuthorization(accountId,id);
  },
 };
}
