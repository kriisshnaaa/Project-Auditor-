import { expect, test, vi } from 'vitest';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDependencies } from './parseDependencies';
import { makeDepsScanner } from './deps';
const repoDir=fileURLToPath(new URL('../../../fixtures/vulnerable-deps/',import.meta.url));
const ctx={repoDir,scanId:'test',owner:'test',repo:'test'};
test('parses npm resolved version and pinned Python requirement; leaves range unresolved',async()=>{
 expect(await parseDependencies(repoDir)).toEqual(expect.arrayContaining([
  {ecosystem:'npm',name:'lodash',version:'4.17.11'},
  {ecosystem:'PyPI',name:'requests',version:'2.19.0'},
  {ecosystem:'PyPI',name:'flask'}
 ]));
});
test('queries exact versions only and reports advisory and fix; one coverage info',async()=>{
 const request=vi.fn(async(_url: string,options:RequestInit)=>{
  const {package:p}=JSON.parse(String(options.body));
  return Response.json({vulns:[{id:'GHSA-test-1234',affected:[{package:p,ranges:[{events:[{introduced:'0'},{fixed:'99.0.0'}]}]}]}]});
 });
 const result=await makeDepsScanner(request).run(ctx);
 expect(request).toHaveBeenCalledTimes(2);
 expect(result.filter(x=>x.ruleId==='GHSA-test-1234')).toHaveLength(2);
 expect(result.find(x=>x.ruleId==='GHSA-test-1234')?.fix).toContain('99.0.0');
 expect(result.filter(x=>x.severity==='info')).toHaveLength(1);
});
test('network failure is reported without aborting the scan; unresolved dependencies summarized',async()=>{
 const result=await makeDepsScanner(async()=>{throw new Error('network')}).run(ctx);
 expect(result).toEqual(expect.arrayContaining([expect.objectContaining({ruleId:'deps-osv-unavailable',severity:'info'}),expect.objectContaining({ruleId:'deps-unresolved',severity:'info'})]));
});
test('malformed API response is not falsely clean',async()=>{
 const result=await makeDepsScanner(async()=>Response.json({vulns:'invalid'})).run(ctx);
 expect(result.some(x=>x.ruleId==='deps-osv-unavailable')).toBe(true);
});
test.skipIf(!process.env.TEST_REAL_OSV)('real OSV lookup of known vulnerable lodash is opt-in',async()=>{
 const result=await makeDepsScanner().run(ctx);
 expect(result.some(x=>x.ruleId.startsWith('GHSA-')&&x.evidence?.includes('lodash@4.17.11')&&x.fix?.includes('4.17.21'))).toBe(true);
},30000);

test('skips private registry and custom Python index and parses v1 transitive locks',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'deps-test-'));
 try{
  await writeFile(join(dir,'package-lock.json'),JSON.stringify({lockfileVersion:1,dependencies:{internal:{version:'1.0.0',resolved:'https://private.invalid/internal.tgz'},lodash:{version:'4.17.11',dependencies:{tiny:{version:'1.2.3'}}}}}));
  await writeFile(join(dir,'requirements.txt'),'--extra-index-url https://private.invalid\ninternal-py==1.0.0\n');
  expect(await parseDependencies(dir)).toEqual(expect.arrayContaining([{ecosystem:'npm',name:'internal'},{ecosystem:'npm',name:'tiny',version:'1.2.3'},{ecosystem:'PyPI',name:'internal-py'}]));
 }finally{await rm(dir,{recursive:true,force:true});}
});
