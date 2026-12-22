import {afterEach,expect,test,vi} from 'vitest';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {secretsScanner} from './secrets';
import {makeSemgrepScanner} from './semgrep';
afterEach(()=>vi.unstubAllEnvs());
test('Gitleaks and Semgrep tool processes do not inherit service credentials',async()=>{
 vi.stubEnv('DATABASE_URL','database-test-sentinel');
 vi.stubEnv('ANTHROPIC_API_KEY','anthropic-test-sentinel');
 vi.stubEnv('GROQ_API_KEY','model-test-sentinel');
 const root=await mkdtemp(join(tmpdir(),'auditor-env-test-'));
 try{
  const dir=join(root,'source');
  await mkdir(dir);
  await writeFile(join(dir,'fixture.js'),'const harmless = 1;');
  const binary=fileURLToPath(new URL('./test-fixtures/env-probe.sh',import.meta.url));
  const ctx={scanId:'test',repoDir:dir,owner:'test',repo:'test'};
  vi.stubEnv('GITLEAKS_PATH',binary);
  expect(await secretsScanner.run(ctx)).toEqual([]);
  expect(await makeSemgrepScanner({binary}).run(ctx)).toEqual([]);
 }finally{await rm(root,{recursive:true,force:true});}
},15000);

test.skipIf(process.env.AUDITOR_TEST_NETNS!=='1')('local scanner subprocesses run with both credential scrubbing and namespace isolation enabled',async()=>{
 vi.stubEnv('AUDITOR_SCAN_PROCESS','1');
 vi.stubEnv('DATABASE_URL','database-test-sentinel');
 vi.stubEnv('GROQ_API_KEY','model-test-sentinel');
 const root=await mkdtemp(join(tmpdir(),'auditor-offline-tools-'));
 try{
  const dir=join(root,'source');await mkdir(dir);await writeFile(join(dir,'fixture.js'),'const harmless = 1;');
  const binary=fileURLToPath(new URL('./test-fixtures/env-probe.sh',import.meta.url));
  const ctx={scanId:'test',repoDir:dir,owner:'test',repo:'test'};
  vi.stubEnv('GITLEAKS_PATH',binary);
  expect(await secretsScanner.run(ctx)).toEqual([]);
  expect(await makeSemgrepScanner({binary}).run(ctx)).toEqual([]);
  const {flaskAuthzLines}=await import('./flaskAuthz');
  expect(await flaskAuthzLines('value = 1')).toEqual([]);
 }finally{await rm(root,{recursive:true,force:true});}
},15000);
