import {randomUUID} from 'node:crypto';
import {request} from 'node:https';
import type {IncomingMessage,IncomingHttpHeaders} from 'node:http';
import {setTimeout as wait} from 'node:timers/promises';
import type {ScanQueries} from '../db/queries.ts';
import type {Finding,Severity} from '../types.ts';
import {makeDomainVerifier,normalizeDomain,proofRequestOptions,requestProof,resolvePublicAddress,type Resolver} from '../verify.ts';

const paths=['/','/.env','/.git/config'] as const;
export type SitePath=typeof paths[number];
export function siteRequestOptions(domain:string,address:string,path:SitePath){
 if(!paths.includes(path))throw new Error('Unsupported site path');
 const opts=proofRequestOptions(domain,address);
 return {...opts,path,method:path==='/'?'GET':'HEAD',headers:{...opts.headers,accept:'*/*'}};
}
type SiteHeaders={status:number;headers:IncomingHttpHeaders};
export function readSiteHeaders(res:IncomingMessage):SiteHeaders{
 // No body consumption, persistence or redirect handling.
 const result={status:res.statusCode??0,headers:res.headers};
 res.destroy();
 return result;
}
function requestSiteHeaders(domain:string,address:string,path:SitePath):Promise<SiteHeaders>{
 return new Promise((resolve,reject)=>{
  const req=request(siteRequestOptions(domain,address,path),res=>resolve(readSiteHeaders(res)));
  const timer=setTimeout(()=>req.destroy(new Error('Site request timed out')),5000);
  req.once('close',()=>clearTimeout(timer));
  req.once('error',()=>reject(new Error('Site request unavailable')));
  req.end();
 });
}
type Store=Pick<ScanQueries,'putDomainVerification'|'getDomainVerification'>;
type SiteContext={scanId:string;accountId:string;domain:string};
type Dependencies={resolve?:Resolver;proof?:typeof requestProof;headers?:typeof requestSiteHeaders};

// Deliberately separate from repo Scanner: cannot accidentally run on a repository job.
export function makeLiveScanner(store:Store,deps:Dependencies={}){
 return {id:'live',async run(ctx:SiteContext):Promise<Finding[]>{
  if(normalizeDomain(ctx.domain)!==ctx.domain)throw new Error('Invalid site domain');
  let address:string|undefined;
  const verifier=makeDomainVerifier(store,async domain=>{
   address=await resolvePublicAddress(domain,deps.resolve);
   return (deps.proof??requestProof)(domain,address);
  });
  if(!await verifier.checkVerification(ctx.accountId,ctx.domain)||!address)throw new Error('Site ownership not verified');
  const findings:Finding[]=[];
  const add=(ruleId:string,title:string,severity:Severity,file:SitePath,confidence:number)=>findings.push({
   id:randomUUID(),scanId:ctx.scanId,scanner:'live',ruleId:'live.'+ruleId,title,severity,file,confidence,
  });
  // Exactly one proof and three fixed site requests at most; delay after each response.
  for(const path of paths){
   await wait(1050);
   let result:SiteHeaders;
   try{result=await (deps.headers??requestSiteHeaders)(ctx.domain,address,path);}
   catch{add('incomplete','Site response could not be checked','info',path,1);continue;}
   const {status,headers}=result;
   if(path==='/'){
    if(status<200||status>=300){add('incomplete','Root response was not successful; headers not assessed','info',path,1);continue;}
    if(!String(headers['content-security-policy']??'').trim())add('missing-csp','Content-Security-Policy header missing','low',path,1);
    if(!headers['strict-transport-security']?.trim()||/\bmax-age\s*=\s*0\b/i.test(headers['strict-transport-security']))add('missing-hsts','Strict-Transport-Security missing or disabled','low',path,1);
    if(String(headers['x-content-type-options']??'').trim().toLowerCase()!=='nosniff')add('missing-xcto','X-Content-Type-Options nosniff missing','low',path,1);
    const html=/^(?:text\/html|application\/xhtml\+xml)(?:\s*;|$)/i.test(headers['content-type']??'');
    const framePolicy=/(?:^|;)\s*frame-ancestors\s+[^;\s]/i.test(String(headers['content-security-policy']??''));
    const frameHeader=/^(?:deny|sameorigin)$/i.test(String(headers['x-frame-options']??'').trim());
    if(html&&!framePolicy&&!frameHeader)add('missing-frame-protection','HTML response lacks recognized anti-framing headers; review clickjacking risk','low',path,0.8);
    const cookies=(headers['set-cookie']??[]).map(cookie=>cookie.split(';').slice(1).map(attr=>attr.trim().toLowerCase()));
    if(cookies.some(attrs=>!attrs.includes('secure')))add('cookie-secure','At least one response cookie lacks Secure','medium',path,1);
    if(cookies.some(attrs=>!attrs.includes('httponly')))add('cookie-httponly','At least one response cookie lacks HttpOnly; review if intentional','low',path,1);
   }else if(status===200&&/^(?:text\/plain|application\/octet-stream)(?:\s*;|$)/i.test(headers['content-type']??'')){
    add('possible-exposure','Potentially reachable sensitive path; contents not checked','medium',path,0.6);
   }else if(status!==200&&status!==401&&status!==403&&status!==404&&status!==410){
    add('incomplete','Sensitive path could not be assessed; no redirect followed','info',path,1);
   }
  }
  return findings;
 }};
}
