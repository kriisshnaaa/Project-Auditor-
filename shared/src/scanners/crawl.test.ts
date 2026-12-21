import {createHash} from 'node:crypto';
import {createServer,request} from 'node:http';
import {expect,test,vi} from 'vitest';
import {makeSiteCrawler,crawlRequestOptions,readCrawlPage} from './crawl.ts';
import type {ScanQueries} from '../db/queries.ts';

const domain='example.com',accountId='owner',token='a'.repeat(64);
const challenge={tokenHash:createHash('sha256').update(token).digest('hex'),expiresAt:new Date(Date.now()+60000).toISOString()};
const store=()=>({getDomainVerification:vi.fn<ScanQueries['getDomainVerification']>(async (account,host)=>account===accountId&&host===domain?challenge:undefined),putDomainVerification:vi.fn<ScanQueries['putDomainVerification']>()});
const ctx={domain,accountId,approvedPaths:['/','/about','/contact','/redirect']};
const resolve=async()=>[{address:'8.8.8.8',family:4}];

test('refuses missing ownership and invalid scope before requesting pages',async()=>{
 const page=vi.fn();
 const crawler=makeSiteCrawler(store(),{resolve,proof:async()=>token,page});
 await expect(crawler.run({...ctx,accountId:'other'})).rejects.toThrow(/ownership/i);
 await expect(crawler.run({...ctx,approvedPaths:['/','/x?secret=1']})).rejects.toThrow(/scope/i);
 expect(page).not.toHaveBeenCalled();
});

test('only canonical paths and public pinned HTTPS destinations are accepted',()=>{
 expect(crawlRequestOptions(domain,'8.8.8.8','/about')).toMatchObject({hostname:'8.8.8.8',servername:domain,method:'GET',port:443,path:'/about',rejectUnauthorized:true,agent:false,headers:{host:domain,'accept-encoding':'identity'}});
 for(const path of ['//other.com','/a?x=1','/a/../b','/%2e%2e','/a#b','/a\\b'])expect(()=>crawlRequestOptions(domain,'8.8.8.8',path)).toThrow();
 expect(()=>crawlRequestOptions(domain,'127.0.0.1','/')).toThrow();
});

test('local HTML crawl follows only approved discovered links once; never follows redirects or submits forms',async()=>{
 const hits:string[]=[];
 const server=createServer((req,res)=>{
  const path=req.url??'';hits.push(path);
  if(path==='/redirect'){res.writeHead(302,{location:'/private'});res.end();return;}
  res.setHeader('content-type','text/html; charset=utf-8');
  if(path==='/')res.end('<a href="/about">About</a><a href="/about#top">Again</a><a href="/redirect">Redirect</a><a href="/private">Private</a><a href="https://other.com/contact">External</a><a href="/contact?token=private-value">Query</a><form action="/private" method="post"><input name="secret"></form><!-- <a href="/contact">ignored</a> --><script>const x=\'<a href="/contact">\'</script>');
  else if(path==='/about')res.end('<a href="/contact">Contact</a><a href="/">Home</a>');
  else res.end('<form action="/private"></form>');
 });
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
 try{
  const addr=server.address();if(!addr||typeof addr==='string')throw Error('Fixture unavailable');
  const page=(_domain:string,_address:string,path:string)=>new Promise<string>((ok,fail)=>{
   const req=request({hostname:'127.0.0.1',port:addr.port,path,method:'GET'},res=>readCrawlPage(res).then(ok,fail));req.on('error',fail);req.end();
  });
  const result=await makeSiteCrawler(store(),{resolve,proof:async()=>token,page}).run(ctx);
  expect(hits).toEqual(['/','/about','/redirect','/contact']);
  expect(result).toMatchObject({visited:3,forms:2,unassessed:1});
  expect(JSON.stringify(result)).not.toMatch(/private|token|other.com/);
 }finally{await new Promise<void>(r=>server.close(()=>r()));}
},15000);

test('oversized HTML and base URL are not followed',async()=>{
 const page=vi.fn(async()=>'<base href="https://other.com/"><a href="/about">About</a>');
 const result=await makeSiteCrawler(store(),{resolve,proof:async()=>token,page}).run(ctx);
 expect(result).toMatchObject({visited:1,unassessed:1});
 expect(page).toHaveBeenCalledTimes(1);
 page.mockResolvedValue('<a>'.repeat(50000));
 const oversized=await makeSiteCrawler(store(),{resolve,proof:async()=>token,page}).run(ctx);
 expect(oversized).toMatchObject({visited:0,unassessed:1});
},10000);

test('request budget stops breadth-first discovery at five pages',async()=>{
 const paths=['/','/a','/b','/c','/d','/e','/f'];
 const page=vi.fn(async (_domain:string,_address:string,path:string)=>path==='/'?paths.slice(1).map(p=>'<a href="'+p+'">page</a>').join(''):'<p>Page</p>');
 const result=await makeSiteCrawler(store(),{resolve,proof:async()=>token,page}).run({...ctx,approvedPaths:paths});
 expect(result).toMatchObject({attempts:5,visited:5,unassessed:2});
 expect(page.mock.calls.map(call=>call[2])).toEqual(['/','/a','/b','/c','/d']);
// Five requests each wait 1.05s and may take up to 3s in the real HTML parser.
},30000);

test('stream reader rejects oversized or compressed responses without returning contents',async()=>{
 const server=createServer((req,res)=>{
  res.setHeader('content-type','text/html');
  if(req.url==='/compressed'){res.setHeader('content-encoding','gzip');res.end('not inspected');}
  else{res.write('x'.repeat(128*1024));res.end('x');}
 });
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
 try{
  const addr=server.address();if(!addr||typeof addr==='string')throw Error('Fixture unavailable');
  const read=(path:string)=>new Promise<string>((ok,fail)=>{
   const req=request({hostname:'127.0.0.1',port:addr.port,path},res=>readCrawlPage(res).then(ok,fail));req.on('error',fail);req.end();
  });
  await expect(read('/oversized')).rejects.toThrow(/limit|unavailable/);
  await expect(read('/compressed')).rejects.toThrow(/unavailable/);
 }finally{await new Promise<void>(r=>server.close(()=>r()));}
});
