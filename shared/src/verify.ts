import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {lookup} from 'node:dns/promises';
import {BlockList,isIP} from 'node:net';
import {request,type RequestOptions} from 'node:https';
import type {IncomingMessage} from 'node:http';
import type {ScanQueries} from './db/queries.ts';

const PROOF_PATH='/.well-known/auditor-verify.txt';
const TIMEOUT=5000,MAX_BODY=256;
export function normalizeDomain(value:string):string|null{
 if(typeof value!=='string'||value.length>253||!value.includes('.')||!/^[a-z0-9.-]+$/i.test(value))return null;
 const host=value.toLowerCase();
 const labels=host.split('.');
 if(labels.some(label=>! /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)))return null;
 if(!/^[a-z][a-z0-9-]*[a-z0-9]$/.test(labels.at(-1)??'')||isIP(host)||/\.(?:local|localhost|internal|lan|home|test|invalid|onion|example)$/.test(host))return null;
 // WHATWG rejects or canonicalizes unusual numeric host spellings.
 try{return new URL('https://'+host).hostname===host?host:null;}catch{return null;}
}
const blocked4=new BlockList();
for(const [address,prefix] of [
 ['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],
 ['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.88.99.0',24],['192.168.0.0',16],
 ['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',3],
] as const)blocked4.addSubnet(address,prefix,'ipv4');
const global6=new BlockList();global6.addSubnet('2000::',3,'ipv6');
const blocked6=new BlockList();
for(const [address,prefix] of [['2001::',23],['2001:db8::',32],['2002::',16],['3fff::',20]] as const)blocked6.addSubnet(address,prefix,'ipv6');
export function publicAddress(address:string):boolean{
 const family=isIP(address);
 return family===4?!blocked4.check(address,'ipv4'):family===6&&global6.check(address,'ipv6')&&!blocked6.check(address,'ipv6')&&!address.includes('%');
}
export function proofRequestOptions(domain:string,address:string):RequestOptions{
 if(normalizeDomain(domain)!==domain||!publicAddress(address))throw new Error('Unsafe proof destination');
 return {hostname:address,servername:domain,port:443,path:PROOF_PATH,method:'GET',rejectUnauthorized:true,agent:false,
  headers:{host:domain,'user-agent':'Project-Auditor/0.1','accept':'text/plain','accept-encoding':'identity'},maxHeaderSize:8192};
}
export async function readProofResponse(res:IncomingMessage):Promise<string>{
 if(res.statusCode!==200||Number(res.headers['content-length'])>MAX_BODY){res.destroy();throw new Error('Proof unavailable');}
 let length=0;const chunks:Buffer[]=[];
 for await(const chunk of res){
  const bytes=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);
  length+=bytes.length;
  if(length>MAX_BODY){res.destroy();throw new Error('Proof too large');}
  chunks.push(bytes);
 }
 if(!res.complete)throw new Error('Incomplete proof response');
 return Buffer.concat(chunks).toString('utf8');
}
export function requestProof(domain:string,address:string):Promise<string>{
 return new Promise((resolve,reject)=>{
  const req=request(proofRequestOptions(domain,address),res=>{
   readProofResponse(res).then(resolve,()=>{req.destroy();reject(new Error('Proof unavailable'));});
  });
  const timer=setTimeout(()=>req.destroy(new Error('Proof timed out')),TIMEOUT);
  req.once('close',()=>clearTimeout(timer));
  req.once('error',()=>reject(new Error('Proof unavailable')));
  req.end();
 });
}
export type Resolver=(domain:string)=>Promise<{address:string;family:number}[]>;
type ProofFetch=(domain:string)=>Promise<string>;
export async function resolvePublicAddress(domain:string,resolve:Resolver=domain=>lookup(domain,{all:true})):Promise<string>{
  if(normalizeDomain(domain)!==domain)throw new Error('Invalid domain');
  let timer:ReturnType<typeof setTimeout>|undefined;
  const addresses=await Promise.race([resolve(domain),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('DNS lookup timed out')),TIMEOUT);})]).finally(()=>clearTimeout(timer));
  if(!addresses.length||addresses.length>32||addresses.some(({address,family})=>isIP(address)!==family||!publicAddress(address)))throw new Error('Unsafe DNS result');
  return addresses[0]!.address;
}
export function makeProofFetcher(resolve?:Resolver,fetchPinned=requestProof):ProofFetch{
 return async domain=>fetchPinned(domain,await resolvePublicAddress(domain,resolve));
}
const hash=(token:string)=>createHash('sha256').update(token).digest('hex');
type Store=Pick<ScanQueries,'putDomainVerification'|'getDomainVerification'>;
function accountValid(accountId:string){return typeof accountId==='string'&&accountId.length>0&&accountId.length<=128&&!/\s/.test(accountId);}
export function makeDomainVerifier(store:Store,fetchProof:ProofFetch=makeProofFetcher()){
 async function verifiedChallenge(accountId:string,input:string):Promise<string|null>{
   const domain=normalizeDomain(input);
   if(!domain||!accountValid(accountId))return null;
   const challenge=await store.getDomainVerification(accountId,domain);
   if(!challenge)return null;
   let proof:string;
   try{proof=(await fetchProof(domain)).trim();}catch{return null;}
   if(!/^[a-f0-9]{64}$/.test(proof)||!timingSafeEqual(Buffer.from(hash(proof),'hex'),Buffer.from(challenge.tokenHash,'hex')))return null;
   const current=await store.getDomainVerification(accountId,domain);
   return current?.tokenHash===challenge.tokenHash?challenge.tokenHash:null;
 }
 return {
  verifiedChallenge,
  async createVerification(accountId:string,input:string){
   const domain=normalizeDomain(input);
   if(!domain||!accountValid(accountId))throw new Error('Invalid verification request');
   const token=randomBytes(32).toString('hex');
   const expiresAt=await store.putDomainVerification(accountId,domain,hash(token));
   return {domain,token,expiresAt,url:'https://'+domain+PROOF_PATH};
  },
  async checkVerification(accountId:string,input:string):Promise<boolean>{
   return Boolean(await verifiedChallenge(accountId,input));
  }
 };
}
