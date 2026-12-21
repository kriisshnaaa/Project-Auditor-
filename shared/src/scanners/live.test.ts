import {createHash} from 'node:crypto';
import {createServer,request} from 'node:http';
import {expect,test,vi} from 'vitest';
import {makeLiveScanner,readSiteHeaders,siteRequestOptions,type SitePath} from './live.ts';
import {readProofResponse} from '../verify.ts';
import type {ScanQueries} from '../db/queries.ts';

const domain='example.com',accountId='owner',scanId='site-1',token='a'.repeat(64);
const challenge={tokenHash:createHash('sha256').update(token).digest('hex'),expiresAt:new Date(Date.now()+60000).toISOString()};
const store=()=>({getDomainVerification:vi.fn<ScanQueries['getDomainVerification']>(async (account,host)=>account===accountId&&host===domain?challenge:undefined),putDomainVerification:vi.fn<ScanQueries['putDomainVerification']>()});
const ctx={domain,accountId,scanId};
const resolve=()=>vi.fn(async()=>[{address:'8.8.8.8',family:4}]);

test('refuses unauthorized, unsafe DNS, or invalid proof before site checks',async()=>{
 const dns=resolve(),proof=vi.fn(async()=>token),headers=vi.fn();
 const scanner=makeLiveScanner(store(),{resolve:dns,proof,headers});
 await expect(scanner.run({...ctx,accountId:'other'})).rejects.toThrow(/ownership/i);
 expect(dns).not.toHaveBeenCalled();
 await expect(scanner.run({...ctx,domain:'https://example.com'})).rejects.toThrow();
 dns.mockResolvedValueOnce([{address:'8.8.8.8',family:4},{address:'127.0.0.1',family:4}]);
 await expect(scanner.run(ctx)).rejects.toThrow(/ownership/i);
 expect(proof).not.toHaveBeenCalled();
 proof.mockResolvedValueOnce('wrong');
 await expect(scanner.run(ctx)).rejects.toThrow(/ownership/i);
 expect(headers).not.toHaveBeenCalled();
});

test('only fixed HTTPS methods and paths, valid IP, identifying agent and TLS',()=>{
 expect(siteRequestOptions(domain,'8.8.8.8','/')).toMatchObject({hostname:'8.8.8.8',servername:domain,port:443,path:'/',method:'GET',rejectUnauthorized:true,agent:false,headers:{host:domain,'user-agent':'Project-Auditor/0.1'}});
 expect(siteRequestOptions(domain,'8.8.8.8','/.env').method).toBe('HEAD');
 expect(()=>siteRequestOptions(domain,'8.8.8.8','/arbitrary' as SitePath)).toThrow();
 expect(()=>siteRequestOptions(domain,'127.0.0.1','/')).toThrow();
});

test('controlled HTTP fixture: pinned, paced, bounded, no redirects or sensitive body/cookie values',async()=>{
 const hits:{method:string|undefined;path:string|undefined;time:number}[]=[];
 const server=createServer((req,res)=>{
  hits.push({method:req.method,path:req.url,time:Date.now()});
  if(req.url==='/.well-known/auditor-verify.txt'){res.end(token);}
  else if(req.url==='/'){res.writeHead(200,{'content-type':'text/html','set-cookie':['session=private-cookie-value; Path=/','safe=another-private-value; Secure; HttpOnly']});res.end('private-body');}
  else if(req.url==='/.env'){res.writeHead(200,{'content-type':'text/plain'});res.end('private-file-body');}
  else if(req.url==='/.git/config'){res.writeHead(302,{location:'/unexpected'});res.end();}
  else res.writeHead(404).end();
 });
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
 try{
  const addr=server.address();if(!addr||typeof addr==='string')throw Error('Fixture unavailable');
  const dns=resolve(),proof=vi.fn<(domain:string,address:string)=>Promise<string>>(async ()=>new Promise<string>((ok,fail)=>{
   const req=request({hostname:'127.0.0.1',port:addr.port,path:'/.well-known/auditor-verify.txt',method:'GET'},res=>readProofResponse(res).then(ok,fail));
   req.on('error',fail);req.end();
  }));
  const headers=vi.fn(async (_domain:string,_address:string,path:SitePath)=>new Promise<ReturnType<typeof readSiteHeaders>>((ok,fail)=>{
   const req=request({hostname:'127.0.0.1',port:addr.port,path,method:path==='/'?'GET':'HEAD'},res=>ok(readSiteHeaders(res)));
   req.on('error',fail);req.end();
  }));
  const findings=await makeLiveScanner(store(),{resolve:dns,proof,headers}).run(ctx);
  expect(dns).toHaveBeenCalledTimes(1);
  expect(proof).toHaveBeenCalledWith(domain,'8.8.8.8');
  expect(headers.mock.calls).toEqual([[domain,'8.8.8.8','/'],[domain,'8.8.8.8','/.env'],[domain,'8.8.8.8','/.git/config']]);
  expect(hits.map(h=>[h.method,h.path])).toEqual([['GET','/.well-known/auditor-verify.txt'],['GET','/'],['HEAD','/.env'],['HEAD','/.git/config']]);
  expect(hits[1]!.time-hits[0]!.time).toBeGreaterThanOrEqual(1000);
  expect(hits[2]!.time-hits[1]!.time).toBeGreaterThanOrEqual(1000);
  expect(hits[3]!.time-hits[2]!.time).toBeGreaterThanOrEqual(1000);
  expect(findings.map(f=>f.ruleId)).toEqual(['live.missing-csp','live.missing-hsts','live.missing-xcto','live.missing-frame-protection','live.cookie-secure','live.cookie-httponly','live.possible-exposure','live.incomplete']);
  expect(findings.find(f=>f.ruleId==='live.possible-exposure')?.file).toBe('/.env');
  expect(JSON.stringify(findings)).not.toMatch(/private-|unexpected/);
 }finally{await new Promise<void>(r=>server.close(()=>r()));}
},10000);

test('HTML fallback not flagged, secured headers clean, failed request visible',async()=>{
 const headers=vi.fn().mockResolvedValueOnce({status:200,headers:{'content-type':'text/html','content-security-policy':"default-src 'self'; frame-ancestors 'none'",'strict-transport-security':'max-age=31536000','x-content-type-options':'nosniff','set-cookie':['x=y; secure; HTTPONLY']}})
 .mockResolvedValueOnce({status:200,headers:{'content-type':'text/html'}}).mockRejectedValueOnce(Error('private error'));
 const findings=await makeLiveScanner(store(),{resolve:resolve(),proof:async()=>token,headers}).run(ctx);
 expect(findings.map(f=>f.ruleId)).toEqual(['live.incomplete']);
 expect(JSON.stringify(findings)).not.toContain('private error');
},10000);
