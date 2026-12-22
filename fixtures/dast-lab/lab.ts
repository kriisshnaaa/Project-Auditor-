// Disposable TEST FIXTURE. Never import into web/worker or expose publicly.
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
import {once} from 'node:events';

const origin='http://127.0.0.1:17888';
const routes=new Set(['/lab/vulnerable/sql','/lab/clean/sql','/lab/vulnerable/xss','/lab/clean/xss']);
const escapeHtml=(text:string)=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');

export async function startDastLab(port=17888){
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE items (name TEXT NOT NULL); INSERT INTO items VALUES ('apple'),('pear'); PRAGMA query_only=ON;");
 let requests=0;
 const server=createServer({maxHeaderSize:8192},(req,res)=>{
  if(++requests>1500){res.writeHead(429).end();return;}
  res.setHeader('content-type','text/html; charset=utf-8');
  if(req.method!=='GET'){res.writeHead(405).end();return;}
  let url:URL;
  try{url=new URL(req.url??'',origin);}catch{res.writeHead(400).end();return;}
  if(!routes.has(url.pathname)){res.writeHead(404).end();return;}
  const q=url.searchParams.get('q')??'';
  if(q.length>512){res.writeHead(400).end();return;}
  const clean=url.pathname.startsWith('/lab/clean/');
  if(url.pathname.endsWith('/xss')){res.end('<html><body><p>'+(clean?escapeHtml(q):q)+'</p></body></html>');return;}
  try{
   // Intentionally unsafe query in one fixture; data is synthetic, memory-only and read-only.
   const rows=clean?db.prepare('SELECT name FROM items WHERE name = ?').all(q):db.prepare("SELECT name FROM items WHERE name = '"+q+"'").all();
   res.end('<html><body>'+rows.map(r=>escapeHtml(String(r.name))).join(', ')+'</body></html>');
  }catch{res.writeHead(500).end('SQLITE_ERROR: fixture query failed');}
 });
 server.requestTimeout=5000;server.headersTimeout=5000;
 server.listen(port,'127.0.0.1');
 try{await once(server,'listening');}catch(error){db.close();throw error;}
 const address=server.address();
 if(!address||typeof address==='string')throw Error('Lab unavailable');
 return {port:address.port,async close(){await new Promise<void>((ok,fail)=>server.close(err=>err?fail(err):ok()));db.close();}};
}

// Scoring is separate from production report parsing: no private or HTTP origins
// are permitted by that parser. Only this fixed, disposable loopback lab is accepted.
export function scoreDastLabReport(raw:string){
 const invalid=()=>new Error('Invalid or out-of-scope lab report');
 if(Buffer.byteLength(raw)>1024*1024)throw invalid();
 let parsed:unknown;
 try{parsed=JSON.parse(raw);}catch{throw invalid();}
 function record(value:unknown):Record<string,unknown>{
  if(!value||typeof value!=='object'||Array.isArray(value))throw invalid();
  return value as Record<string,unknown>;
 }
 const {site}=record(parsed);
 if(!Array.isArray(site)||site.length!==1)throw invalid();
 const target=record(site[0]);
 if(target['@name']!==origin||!Array.isArray(target.alerts)||target.alerts.length>200)throw invalid();
 const found=new Set<string>(),wanted=new Set(['40018:/lab/vulnerable/sql','40012:/lab/vulnerable/xss']);
 let count=0;
 for(const item of target.alerts){
  const {pluginid,confidence,riskcode,instances}=record(item);
  if(typeof pluginid!=='string'||!/^\d{1,8}$/.test(pluginid)||typeof confidence!=='string'||! /^[0-4]$/.test(confidence)||typeof riskcode!=='string'||! /^[0-3]$/.test(riskcode)||!Array.isArray(instances)||!instances.length)throw invalid();
  count+=instances.length;
  if(count>2000)throw invalid();
  for(const value of instances){
   const {uri,method}=record(value);
   if(typeof uri!=='string'||uri.length>8192||method!=='GET')throw invalid();
   let url:URL;
   try{url=new URL(uri);}catch{throw invalid();}
   if(url.origin!==origin||url.username||url.password||!routes.has(url.pathname))throw invalid();
   if(confidence!=='0'&&(pluginid==='40018'||pluginid==='40012'))found.add(pluginid+':'+url.pathname);
  }
 }
 const tp=[...wanted].filter(x=>found.has(x)).length,fp=found.size-tp,fn=wanted.size-tp;
 return {tp,fp,fn,pass:fp===0&&fn===0};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 await startDastLab();
 process.stdout.write('Disposable loopback DAST fixture ready.\n');
}
