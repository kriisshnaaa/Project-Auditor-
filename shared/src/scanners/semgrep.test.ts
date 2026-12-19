import { test, expect } from 'vitest';
import { mkdtemp, rm, writeFile, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeSemgrepScanner, mapSemgrep } from './semgrep';
const config=fileURLToPath(new URL('../../../rules/test-rule.yml',import.meta.url));
const ctx={scanId:'test',owner:'test',repo:'test',repoDir:'/tmp'};
test('normalizes rule metadata and does not persist raw matched source',()=>{
 const result=mapSemgrep({results:[{check_id:'ai.runner-test',path:'test.js',start:{line:2},extra:{message:'Synthetic test marker detected.',metadata:{severity:'medium',fix:'Remove marker.'},lines:'private-source'}}],errors:[]},ctx,'/tmp');
 expect(result).toEqual([expect.objectContaining({scanner:'semgrep',ruleId:'ai.runner-test',severity:'medium',file:'test.js',line:2,fix:'Remove marker.'})]);
 expect(JSON.stringify(result)).not.toContain('private-source');
});
test('rejects paths outside the copied scan root and malformed output',()=>{
 expect(()=>mapSemgrep({results:[{check_id:'ai.x',path:'/etc/passwd',start:{line:1},extra:{metadata:{severity:'medium',fix:'Fix'}}}],errors:[]},ctx,'/tmp')).toThrow();
 expect(()=>mapSemgrep({},ctx,'/tmp')).toThrow();
});
test('missing binary and bounded subprocess timeout surface safe failures',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'semgrep-test-'));
 try{
  await writeFile(join(dir,'test.js'),'auditor_test_marker();');
  await expect(makeSemgrepScanner({config,binary:join(dir,'missing')}).run({...ctx,repoDir:dir})).rejects.toThrow('Semgrep binary not found');
  const slow=join(dir,'slow');await writeFile(slow,'#!/bin/sh\nexec sleep 5\n');await chmod(slow,0o700);
  await expect(makeSemgrepScanner({config,binary:slow,timeoutMs:50}).run({...ctx,repoDir:dir})).rejects.toThrow('Semgrep timed out');
 }finally{await rm(dir,{recursive:true,force:true});}
});
test.skipIf(!process.env.SEMGREP_PATH)('real Semgrep detects a planted marker despite repository ignore and nosem directives',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'semgrep-real-'));
 try{
  await writeFile(join(dir,'test.js'),'const ok = 1;\nauditor_test_marker(); // nosemgrep\n');
  await writeFile(join(dir,'.semgrepignore'),'test.js\n');
  const result=await makeSemgrepScanner({config}).run({...ctx,repoDir:dir});
  expect(result).toEqual([expect.objectContaining({ruleId:'ai.runner-test',file:'test.js',line:2})]);
 }finally{await rm(dir,{recursive:true,force:true});}
},30000);
