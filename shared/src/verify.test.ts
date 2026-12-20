import {afterAll,beforeAll,expect,test,vi} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {drizzle} from 'drizzle-orm/pglite';
import {readFile} from 'node:fs/promises';
import {createQueries,type ScanQueries} from './db/queries.ts';
import {makeDomainVerifier,normalizeDomain,makeProofFetcher,publicAddress,proofRequestOptions} from './verify.ts';

let engine:PGlite,q:ScanQueries;
beforeAll(async()=>{engine=new PGlite();await engine.exec(await readFile(new URL('../migrations/0003_domain_verifications.sql',import.meta.url),'utf8'));q=createQueries(drizzle(engine));},30000);
afterAll(async()=>{await engine?.close();});

test('accepts canonical DNS hostnames only, not URLs, credentials, alternate IPs or local names',()=>{
 expect(normalizeDomain('EXAMPLE.com')).toBe('example.com');
 for(const value of ['https://example.com','example.com:444','example.com/a','x@example.com','example.com.','localhost','foo.local','127.1','0x7f000001','2130706433','[::1]','example.com\\foo','foo.internal','foo%2ecom'])expect(normalizeDomain(value),value).toBeNull();
});
test('rejects special-purpose IPv4 and IPv6 addresses, including mapped and transition ranges',()=>{
 for(const address of ['0.0.0.0','10.0.0.1','100.64.0.1','127.0.0.1','169.254.169.254','172.16.0.1','192.0.0.1','192.168.1.1','198.18.0.1','198.51.100.1','203.0.113.1','224.0.0.1','240.0.0.1','::1','::ffff:127.0.0.1','fc00::1','fe80::1','2001:db8::1','2002::1','64:ff9b::1','3fff::1'])expect(publicAddress(address),address).toBe(false);
 for(const address of ['8.8.8.8','1.1.1.1','2606:4700:4700::1111'])expect(publicAddress(address),address).toBe(true);
});
test('rejects any unsafe DNS answer and pins approved address while preserving certificate hostname',async()=>{
 const request=vi.fn(async()=> 'proof');
 const resolve=vi.fn(async()=>[{address:'8.8.8.8',family:4},{address:'127.0.0.1',family:4}]);
 const fetch=makeProofFetcher(resolve,request);
 await expect(fetch('example.com')).rejects.toThrow();
 expect(request).not.toHaveBeenCalled();
 resolve.mockResolvedValueOnce([{address:'8.8.8.8',family:4}]);
 expect(await fetch('example.com')).toBe('proof');
 expect(request).toHaveBeenCalledWith('example.com','8.8.8.8');
 const opts=proofRequestOptions('example.com','8.8.8.8');
 expect(opts).toMatchObject({hostname:'8.8.8.8',servername:'example.com',port:443,path:'/.well-known/auditor-verify.txt',method:'GET',rejectUnauthorized:true,agent:false,headers:{host:'example.com'}});
 expect(()=>proofRequestOptions('example.com','127.0.0.1')).toThrow();
});
test('random account-scoped token stored only as hash; fresh proof required and expiry enforced',async()=>{
 let proof='';
 const fetch=vi.fn(async()=>proof);
 const verifier=makeDomainVerifier(q,fetch);
 const challenge=await verifier.createVerification('account-a','example.com');
 expect(challenge.token).toMatch(/^[a-f0-9]{64}$/);
 expect(challenge.url).toBe('https://example.com/.well-known/auditor-verify.txt');
 const row=await q.getDomainVerification('account-a','example.com');
 expect(row?.tokenHash).not.toBe(challenge.token);
 expect(await verifier.checkVerification('account-a','example.com')).toBe(false);
 proof=challenge.token+'\n';
 expect(await verifier.checkVerification('account-a','example.com')).toBe(true);
 expect(await verifier.checkVerification('account-b','example.com')).toBe(false);
 proof='wrong';
 expect(await verifier.checkVerification('account-a','example.com')).toBe(false);
 const rotated=await verifier.createVerification('account-a','example.com');
 expect(rotated.token).not.toBe(challenge.token);
 proof=challenge.token;
 expect(await verifier.checkVerification('account-a','example.com')).toBe(false);
 proof=rotated.token;
 await engine.exec("UPDATE domain_verifications SET expires_at=now()-interval '1 second' WHERE account_id='account-a'");
 const before=fetch.mock.calls.length;
 expect(await verifier.checkVerification('account-a','example.com')).toBe(false);
 expect(fetch).toHaveBeenCalledTimes(before);
});
test('rotation during an in-flight proof check cannot authorize the old token',async()=>{
 const verifier=makeDomainVerifier(q,async()=>{
  await verifier.createVerification('account-race','example.com');
  return original.token;
 });
 const original=await verifier.createVerification('account-race','example.com');
 expect(await verifier.checkVerification('account-race','example.com')).toBe(false);
});

test('proof response accepts only a bounded 200 and never follows a redirect',async()=>{
 const {readProofResponse}=await import('./verify.ts');
 expect(typeof readProofResponse).toBe('function');
 const {createServer,get}=await import('node:http');
 let hits=0;
 const server=createServer((req,res)=>{
  hits++;
  if(req.url==='/redirect'){res.writeHead(302,{location:'/ok'});res.end();return;}
  if(req.url==='/large'){res.write('x'.repeat(257));res.end();return;}
  res.end('test-proof\n');
 });
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  const addr=server.address();if(!addr||typeof addr==='string')throw new Error('Test server unavailable');
  const receive=(path:string)=>new Promise<string>((resolve,reject)=>get({hostname:'127.0.0.1',port:addr.port,path},res=>{readProofResponse(res).then(resolve,reject);}).on('error',reject));
  expect(await receive('/ok')).toBe('test-proof\n');
  await expect(receive('/redirect')).rejects.toThrow();
  await expect(receive('/large')).rejects.toThrow();
  expect(hits).toBe(3);
 }finally{await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()));}
});
