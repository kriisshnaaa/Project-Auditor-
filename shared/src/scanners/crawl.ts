import {execFile} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {dirname} from 'node:path';
import {request} from 'node:https';
import type {IncomingMessage} from 'node:http';
import {setTimeout as wait} from 'node:timers/promises';
import type {ScanQueries} from '../db/queries.ts';
import {makeDomainVerifier,normalizeDomain,proofRequestOptions,requestProof,resolvePublicAddress,type Resolver} from '../verify.ts';

const MAX_BYTES=128*1024,MAX_PAGES=5,MAX_DEPTH=2;
const parser=fileURLToPath(new URL('./crawlHtml.py',import.meta.url));
type Inventory={links:string[];forms:number;base:boolean;truncated:boolean};
function parseHtml(body:string):Promise<Inventory>{
 if(Buffer.byteLength(body)>MAX_BYTES)throw new Error('HTML exceeds crawl limit');
 return new Promise((resolve,reject)=>{
  const child=execFile('/usr/bin/python3',['-I','-S',parser],{cwd:dirname(parser),env:{LANG:'C.UTF-8',PATH:'/usr/bin:/bin'},timeout:3000,maxBuffer:1024*1024,killSignal:'SIGKILL',windowsHide:true},(error,stdout)=>{
   if(error){reject(new Error('HTML inventory unavailable'));return;}
   try{
    const item=JSON.parse(stdout) as Inventory;
    if(!Array.isArray(item.links)||item.links.length>100||!item.links.every(link=>typeof link==='string'&&link.length<=2048)||!Number.isSafeInteger(item.forms)||item.forms<0||typeof item.base!=='boolean'||typeof item.truncated!=='boolean')throw Error();
    resolve(item);
   }catch{reject(new Error('Invalid HTML inventory'));}
  });
  child.stdin?.on('error',()=>{/* Exit callback handles failure. */});
  child.stdin?.end(body);
 });
}
function validPath(path:string){
 return typeof path==='string'&&path.length<=512&&/^\/(?:[a-z0-9_-][a-z0-9._-]*(?:\/[a-z0-9_-][a-z0-9._-]*)*\/?)?$/i.test(path);
}
export function crawlRequestOptions(domain:string,address:string,path:string){
 if(!validPath(path))throw new Error('Invalid crawl path');
 const opts=proofRequestOptions(domain,address);
 return {...opts,path,headers:{...opts.headers,accept:'text/html'}};
}
export async function readCrawlPage(res:IncomingMessage):Promise<string>{
 if(res.statusCode!==200||!/^text\/html(?:\s*;|$)/i.test(res.headers['content-type']??'')||
    (res.headers['content-encoding']&&res.headers['content-encoding']!=='identity')||Number(res.headers['content-length'])>MAX_BYTES){
  res.destroy();throw new Error('HTML response unavailable');
 }
 const chunks:Buffer[]=[];let length=0;
 for await(const chunk of res){
  const bytes=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);
  length+=bytes.length;
  if(length>MAX_BYTES){res.destroy();throw new Error('HTML exceeds crawl limit');}
  chunks.push(bytes);
 }
 if(!res.complete)throw new Error('Incomplete HTML response');
 return new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));
}
function requestCrawlPage(domain:string,address:string,path:string):Promise<string>{
 return new Promise((resolve,reject)=>{
  const req=request(crawlRequestOptions(domain,address,path),res=>{
   readCrawlPage(res).then(resolve,()=>{req.destroy();reject(new Error('HTML response unavailable'));});
  });
  const timer=setTimeout(()=>req.destroy(new Error('Crawl request timed out')),5000);
  req.once('close',()=>clearTimeout(timer));
  req.once('error',()=>reject(new Error('Crawl request unavailable')));
  req.end();
 });
}
type Store=Pick<ScanQueries,'putDomainVerification'|'getDomainVerification'>;
type Dependencies={resolve?:Resolver;proof?:typeof requestProof;page?:typeof requestCrawlPage};
type Context={accountId:string;domain:string;approvedPaths:string[]};

/** Inventory only: no form submissions, query requests, redirects, scripts or arbitrary paths. */
export function makeSiteCrawler(store:Store,deps:Dependencies={}){
 return {async run(ctx:Context){
  if(normalizeDomain(ctx.domain)!==ctx.domain||!Array.isArray(ctx.approvedPaths)||ctx.approvedPaths.length>20||!ctx.approvedPaths.includes('/')||!ctx.approvedPaths.every(validPath))throw new Error('Invalid crawl scope');
  const allowed=new Set(ctx.approvedPaths);
  let address:string|undefined;
  const verifier=makeDomainVerifier(store,async domain=>{
   address=await resolvePublicAddress(domain,deps.resolve);
   return (deps.proof??requestProof)(domain,address);
  });
  if(!await verifier.checkVerification(ctx.accountId,ctx.domain)||!address)throw new Error('Site ownership not verified');
  const origin='https://'+ctx.domain;
  const seen=new Set(['/']),queue=[{path:'/',depth:0}];
  let visited=0,forms=0,unassessed=0,skipped=0,attempts=0;
  while(queue.length&&attempts<MAX_PAGES){
   const {path,depth}=queue.shift()!;attempts++;
   await wait(1050);
   let inventory:Inventory;
   try{inventory=await parseHtml(await (deps.page??requestCrawlPage)(ctx.domain,address,path));}
   catch{unassessed++;continue;}
   visited++;forms+=inventory.forms;
   if(inventory.base||inventory.truncated)unassessed++;
   if(inventory.base)continue;
   for(const href of inventory.links){
    let url:URL;
    try{
     if(!href||/\s|[?\\]/.test(href))throw Error();
     url=new URL(href,origin+path);
    }catch{skipped++;continue;}
    if(url.origin!==origin||url.username||url.password||!validPath(url.pathname)||!allowed.has(url.pathname)){skipped++;continue;}
    if(seen.has(url.pathname))continue;
    if(depth>=MAX_DEPTH){skipped++;continue;}
    seen.add(url.pathname);queue.push({path:url.pathname,depth:depth+1});
   }
  }
  return {visited,forms,unassessed:unassessed+queue.length,skipped,attempts};
 }};
}
