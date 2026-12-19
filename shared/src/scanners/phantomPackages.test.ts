import { test, expect, vi } from 'vitest';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makePhantomScanner } from './phantomPackages';
import { parseDependencies } from './parseDependencies';
const ctx={scanId:'test',owner:'test',repo:'test',repoDir:fileURLToPath(new URL('../../../fixtures/phantom-deps/',import.meta.url))};
const now=Date.parse('2026-12-19T00:00:00Z');
test('missing package is critical, established package yields none',async()=>{
 const request=vi.fn(async(url:string)=>url.endsWith('/express')?Response.json({time:{created:'2010-01-01'}}):new Response(null,{status:404}));
 const findings=await makePhantomScanner(request,()=>now).run(ctx);
 expect(findings).toHaveLength(1);expect(findings[0]).toMatchObject({ruleId:'phantom.missing',severity:'critical',evidence:'npm:auditor-fixture-nonexistent-8d39f27a'});
});
test('new packages are medium and failures are info',async()=>{
 const request=vi.fn(async(url:string)=>{if(url.endsWith('/express'))throw new Error('timeout');return Response.json({time:{created:'2026-12-01'}});});
 const findings=await makePhantomScanner(request,()=>now).run(ctx);
 expect(findings).toEqual(expect.arrayContaining([expect.objectContaining({ruleId:'phantom.recent',severity:'medium'}),expect.objectContaining({ruleId:'phantom.unavailable',severity:'info'})]));
});
test('custom registry, scoped private, direct URL, and private Python index never queried',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'phantom-'));
 try{
  await writeFile(join(dir,'.npmrc'),'@internal:registry=https://private.invalid/\n');
  await writeFile(join(dir,'package.json'),JSON.stringify({dependencies:{'@internal/package':'1.0.0',local:'file:../local',direct:'https://private.invalid/pkg.tgz',express:'^4.0.0'}}));
  await writeFile(join(dir,'requirements.txt'),'--extra-index-url https://private.invalid\nprivate-py==1.0.0\n');
  const request=vi.fn(async()=>Response.json({time:{created:'2010-01-01'}}));
  const result=await makePhantomScanner(request,()=>now).run({...ctx,repoDir:dir});
  expect(request).toHaveBeenCalledTimes(1);expect(request.mock.calls[0]).toEqual([expect.stringContaining('/express'),expect.anything()]);
  expect(result.some(f=>f.severity==='info')).toBe(true);
  expect(await parseDependencies(dir,{publicOnly:true})).toEqual([{ecosystem:'npm',name:'express'}]);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('PyPI release dates use earliest publication, not most recent release',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'phantom-py-'));
 try{
  await writeFile(join(dir,'requirements.txt'),'requests==2.0.0\n');
  const findings=await makePhantomScanner(async()=>Response.json({releases:{'1':[{upload_time_iso_8601:'2010-01-01'}],'2':[{upload_time_iso_8601:'2026-12-01'}]}}),()=>now).run({...ctx,repoDir:dir});
  expect(findings).toEqual([]);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test.skipIf(!process.env.TEST_REAL_REGISTRY)('live registry confirms synthetic missing package',async()=>{
 const findings=await makePhantomScanner().run(ctx);
 expect(findings.some(f=>f.ruleId==='phantom.missing'&&f.evidence?.includes('8d39f27a'))).toBe(true);
 expect(findings.some(f=>f.evidence==='npm:express')).toBe(false);
},20000);
test('custom default registry and Python direct URL are skipped, 403 is not treated as missing',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'phantom-origins-'));
 try{
  await writeFile(join(dir,'.npmrc'),'registry=https://private.invalid/\n');
  await writeFile(join(dir,'package.json'),JSON.stringify({dependencies:{internal:'1.0.0'}}));
  await writeFile(join(dir,'requirements.txt'),'https://private.invalid/archive.whl\nrequests==2.0.0\n');
  const request=vi.fn(async()=>new Response(null,{status:403}));
  const findings=await makePhantomScanner(request,()=>now).run({...ctx,repoDir:dir});
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0]).toEqual(['https://pypi.org/pypi/requests/json',expect.anything()]);
  expect(findings.map(f=>f.ruleId)).toEqual(['phantom.skipped','phantom.unavailable']);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('oversized registry body is bounded and reported as unavailable',async()=>{
 const request=vi.fn(async()=>new Response(JSON.stringify({time:{created:'2010-01-01'}}),{headers:{'content-length':'13000000'}}));
 const findings=await makePhantomScanner(request,()=>now).run(ctx);
 expect(findings.map(f=>f.ruleId)).toEqual(['phantom.unavailable']);
});
