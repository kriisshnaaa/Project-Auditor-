import {expect,test} from 'vitest';
import {readFile} from 'node:fs/promises';
import {startDastLab,scoreDastLabReport} from '../../../fixtures/dast-lab/lab.ts';

test('disposable local lab exposes distinct vulnerable and corrected input handling',async()=>{
 const lab=await startDastLab(0);
 try{
  const origin='http://127.0.0.1:'+lab.port;
  const get=(path:string)=>fetch(origin+path);
  expect(await (await get('/lab/vulnerable/sql?q=apple')).text()).toContain('apple');
  expect(await (await get('/lab/clean/sql?q=apple')).text()).toContain('apple');
  expect((await get('/lab/vulnerable/sql?q=%27')).status).toBe(500);
  expect((await get('/lab/clean/sql?q=%27')).status).toBe(200);
  expect(await (await get('/lab/vulnerable/xss?q=%3Cem%3Efixture%3C%2Fem%3E')).text()).toContain('<em>fixture</em>');
  expect(await (await get('/lab/clean/xss?q=%3Cem%3Efixture%3C%2Fem%3E')).text()).toContain('&lt;em&gt;fixture&lt;/em&gt;');
  expect((await fetch(origin+'/lab/vulnerable/sql',{method:'POST'})).status).toBe(405);
  expect((await get('/unexpected')).status).toBe(404);
 }finally{await lab.close();}
});

const origin='http://127.0.0.1:17888';
const alert=(id:string,path:string)=>({pluginid:id,confidence:'2',riskcode:'3',instances:[{uri:origin+path+'?q=synthetic',method:'GET',attack:'discarded-payload'}]});
const report=(alerts:unknown[])=>JSON.stringify({site:[{'@name':origin,alerts}]});

test('lab score requires both intended vulnerability signals with zero clean-route false positives',()=>{
 const first=alert('40018','/lab/vulnerable/sql'),second=alert('40012','/lab/vulnerable/xss');
 expect(scoreDastLabReport(report([first,second,first]))).toEqual({tp:2,fp:0,fn:0,pass:true});
 expect(scoreDastLabReport(report([first,alert('40012','/lab/clean/xss')]))).toEqual({tp:1,fp:1,fn:1,pass:false});
 expect(scoreDastLabReport(report([]))).toEqual({tp:0,fp:0,fn:2,pass:false});
});

test('lab scorer rejects out-of-lab reports and malformed instances',()=>{
 for(const input of [report([alert('40018','/unexpected')]),report([{pluginid:'40018',instances:[{uri:'https://example.com/'}]}]),'{}',report([{pluginid:'40018',confidence:'2',riskcode:'3',instances:[]}])]){
  expect(()=>scoreDastLabReport(input)).toThrow();
 }
});

test('fixed ZAP plan seeds only disposable lab routes with verified rule identifiers',async()=>{
 const plan=JSON.parse(await readFile(new URL('../../../fixtures/dast-lab/zap-plan.yaml',import.meta.url),'utf8'));
 const lab=await startDastLab(0);
 try{
  const seeds=plan.jobs.find((j:{type:string})=>j.type==='requestor').requests as {url:string;method:string}[];
  expect(seeds).toHaveLength(4);
  for(const seed of seeds){
   expect(new URL(seed.url).origin).toBe(origin);
   expect(seed.method).toBe('GET');
   expect((await fetch(seed.url.replace(origin,'http://127.0.0.1:'+lab.port))).status).toBe(200);
  }
  const active=plan.jobs.find((j:{type:string})=>j.type==='activeScan');
  expect(active.policyDefinition.defaultThreshold).toBe('Off');
  expect(active.policyDefinition.rules.map((r:{id:number})=>r.id)).toEqual([40018,40012]);
  expect(active.parameters.threadPerHost).toBe(1);
  expect(active.parameters.maxScanDurationInMins).toBeGreaterThan(0);
 }finally{await lab.close();}
});
