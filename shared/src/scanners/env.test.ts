import {afterEach,expect,test,vi} from 'vitest';
import {chmod,mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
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
  const makeTool=async(name:string,output:string)=>{
   const file=join(root,name);
   await writeFile(file,`#!${process.execPath}\nif (['DATABASE_URL','ANTHROPIC_API_KEY','GROQ_API_KEY'].some(key=>process.env[key]!==undefined)) process.exit(9);\nconsole.log(${JSON.stringify(output)});\n`);
   await chmod(file,0o700);return file;
  };
  const ctx={scanId:'test',repoDir:dir,owner:'test',repo:'test'};
  vi.stubEnv('GITLEAKS_PATH',await makeTool('gitleaks','[]'));
  expect(await secretsScanner.run(ctx)).toEqual([]);
  expect(await makeSemgrepScanner({binary:await makeTool('semgrep','{"results":[],"errors":[]}')}).run(ctx)).toEqual([]);
 }finally{await rm(root,{recursive:true,force:true});}
},15000);
