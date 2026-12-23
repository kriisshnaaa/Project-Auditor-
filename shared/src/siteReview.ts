import {request} from 'node:https';
import {TLSSocket} from 'node:tls';
import {certificateExpiryNotice} from './scanners/certificateHealth.ts';
import type {IncomingHttpHeaders} from 'node:http';
import type {ScanQueries} from './db/queries.ts';
import {makeDomainVerifier,proofRequestOptions,requestProof,resolvePublicAddress,type Resolver} from './verify.ts';
import {scopeId} from './scopePolicy.ts';
import {assessHomepageHeaders,type HeaderFinding} from './scanners/homepageHeaders.ts';

type Store=Pick<ScanQueries,'getDomainVerification'|'putDomainVerification'|'getScopeAuthorization'|'saveSiteReview'>;
type HeadersResult={status:number;headers:IncomingHttpHeaders;certificateValidTo?:string};
export function homepageRequestOptions(domain:string,address:string){
 const options=proofRequestOptions(domain,address);
 return {...options,path:'/',method:'HEAD',headers:{...options.headers,accept:'*/*'}};
}
function fetchHomepage(domain:string,address:string):Promise<HeadersResult>{
 return new Promise((resolve,reject)=>{
  const req=request(homepageRequestOptions(domain,address),res=>{
   const result={status:res.statusCode??0,headers:res.headers,certificateValidTo:res.socket instanceof TLSSocket?res.socket.getPeerCertificate()?.valid_to:undefined};
   res.destroy();
   resolve(result);
  });
  const timer=setTimeout(()=>req.destroy(new Error('Homepage request timed out')),5000);
  req.once('close',()=>clearTimeout(timer));
  req.once('error',()=>reject(new Error('Homepage request unavailable')));
  req.end();
 });
}
type Dependencies={resolve?:Resolver;proof?:typeof requestProof;homepage?:typeof fetchHomepage};
/** Only an exact, verified HTTPS homepage HEAD; never crawls or follows redirects. */
export function makeSiteReview(store:Store,deps:Dependencies={}){
 return async(accountId:string,id:string):Promise<string|null>=>{
  if(!scopeId(id))return null;
  const grant=await store.getScopeAuthorization(accountId,id);
  if(!grant?.paths.includes('/'))return null;
  const domain=grant.domain;
  let address:string|undefined;
  const verifier=makeDomainVerifier(store,async host=>{
   address=await resolvePublicAddress(host,deps.resolve);
   return (deps.proof??requestProof)(host,address);
  });
  const proof=await verifier.verifiedChallenge(accountId,domain);
  if(!proof||proof!==grant.proofHash||!address)return null;
  const current=await store.getScopeAuthorization(accountId,id);
  if(!current||current.domain!==domain||!current.paths.includes('/')||current.proofHash!==proof)return null;
  let issues:HeaderFinding[]=[];
  let error:string|undefined;
  try{
   const response=await(deps.homepage??fetchHomepage)(domain,address);
   if(response.status<200||response.status>=300)error='Homepage did not return a successful HEAD response. No redirect followed; headers not assessed.';
   else {
    issues=assessHomepageHeaders(response.headers);
    const certificate=certificateExpiryNotice(response.certificateValidTo);
    if(certificate)issues.push(certificate);
   }
  }catch{error='Homepage response unavailable. Headers not assessed.';}
  return store.saveSiteReview(accountId,id,domain,proof,issues,error);
 };
}
