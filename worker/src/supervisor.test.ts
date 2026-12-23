import {fork} from 'node:child_process';
import {once} from 'node:events';
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {mkdtemp,readdir,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {makeSupervisedScan} from './supervisor';
const fixture=fileURLToPath(new URL('./test-fixtures/scan-child.mjs',import.meta.url));
let root:string;
beforeEach(async()=>{root=await mkdtemp(join(tmpdir(),'auditor-supervisor-test-'));});
afterEach(async()=>{await rm(root,{recursive:true,force:true});});
function setup(){
 const report={scan:{id:'scan',repoUrl:'https://github.com/example/demo',status:'queued' as const,error:null,createdAt:'',updatedAt:''},findings:[]};
 const q={getScan:vi.fn(async()=>report),claimScan:vi.fn(async()=>true),isRepoCancellationRequested:vi.fn(async()=>false),finishRunningRepoScan:vi.fn(async()=>true)};
 return q;
}
test('normal process completion marks done and removes temporary files',async()=>{
 const q=setup();
 await makeSupervisedScan(q,{entry:fixture,root,timeoutMs:3000,args:()=>['ok']})('scan');
 expect(q.finishRunningRepoScan).toHaveBeenCalledWith('scan','done',undefined);
 expect(await readdir(root)).toEqual([]);
});
test('deadline kills stalled process group, cleans workspace and marks failed',async()=>{
 const q=setup(),marker=join(root,'marker');
 await makeSupervisedScan(q,{entry:fixture,root,timeoutMs:1600,args:()=>['hang',marker]})('scan');
 expect(await readFile(marker+'.started','utf8')).toBe('started');
 expect(q.finishRunningRepoScan).toHaveBeenCalledWith('scan','failed','Scan deadline exceeded');
 expect((await readdir(root)).sort()).toEqual(['marker.descendant','marker.started']);
 await new Promise(resolve=>setTimeout(resolve,3300));
 expect((await readdir(root)).sort()).toEqual(['marker.descendant','marker.started']);
},8000);
test('nonzero child exit fails closed and cleans workspace',async()=>{
 const q=setup();
 await makeSupervisedScan(q,{entry:fixture,root,timeoutMs:3000,args:()=>['crash']})('scan');
 expect(q.finishRunningRepoScan).toHaveBeenCalledWith('scan','failed','Scan process failed');
 expect(await readdir(root)).toEqual([]);
});
test('duplicate jobs do not launch child work',async()=>{
 const q=setup();q.claimScan.mockResolvedValueOnce(false);
 const args=vi.fn(()=>['ok']);
 await makeSupervisedScan(q,{entry:fixture,root,timeoutMs:3000,args})('scan');
 expect(args).not.toHaveBeenCalled();
 expect(await readdir(root)).toEqual([]);
});

test.skipIf(!process.env.AUDITOR_NATIVE_TEST_DATABASE_URL)('native worker deadline persists failure and removes temporary workspace',async()=>{
 const {openDatabase}=await import('@auditor/shared/db');
 const database=openDatabase(process.env.AUDITOR_NATIVE_TEST_DATABASE_URL!);
 try{
  const marker=join(root,'native-marker');
  const id=await database.queries.createScan('https://github.com/example/demo');
  await makeSupervisedScan(database.queries,{entry:fixture,root,timeoutMs:1600,args:()=>['hang',marker]})(id);
  expect((await database.queries.getScan(id))?.scan).toMatchObject({status:'failed',error:'Scan deadline exceeded'});
  expect((await readdir(root)).sort()).toEqual(['native-marker.descendant','native-marker.started']);
  await new Promise(resolve=>setTimeout(resolve,3300));
  expect((await readdir(root)).sort()).toEqual(['native-marker.descendant','native-marker.started']);
 }finally{await database.close();}
},10000);

test('an already-cancelled worker fails claimed jobs without launching a process',async()=>{
 const q=setup(),controller=new AbortController();
 controller.abort();
 await makeSupervisedScan(q,{entry:fixture,root,timeoutMs:3000,args:()=>['hang'],signal:controller.signal})('scan');
 expect(q.finishRunningRepoScan).toHaveBeenCalledWith('scan','failed','Scan cancelled');
 expect(await readdir(root)).toEqual([]);
});
test.skipIf(!process.env.AUDITOR_NATIVE_TEST_DATABASE_URL)('real coordinator starts with scoped database config and fails closed on invalid repository',async()=>{
 const {openDatabase}=await import('@auditor/shared/db');
 const connectionString=process.env.AUDITOR_NATIVE_TEST_DATABASE_URL!;
 const database=openDatabase(connectionString);
 try{
  const id=await database.queries.createScan('https://example.com/not-a-repository');
  await makeSupervisedScan(database.queries,{root,connectionString,timeoutMs:15000})(id);
  expect((await database.queries.getScan(id))?.scan).toMatchObject({status:'failed',error:'Failed: repository preparation'});
  expect(await readdir(root)).toEqual([]);
 }finally{await database.close();}
},20000);

test('unexpected parent IPC disconnect kills coordinator and its ordinary descendants',async()=>{
 const marker=join(root,'orphan');
 const child=fork(fixture,['guard',marker],{detached:true,env:{TMPDIR:root},execArgv:['--experimental-strip-types'],stdio:['ignore','ignore','ignore','ipc']});
 const exited=once(child,'exit');
 try{
  await vi.waitFor(async()=>expect(await readFile(marker+'.descendant','utf8')).toBe('started'),{timeout:2000});
  child.disconnect();
  expect(await exited).toEqual([null,'SIGKILL']);
  await new Promise(resolve=>setTimeout(resolve,3300));
  expect(await readdir(root)).not.toContain('orphan');
 }finally{
  if(child.pid)try{process.kill(-child.pid,'SIGKILL');}catch{/* already gone */}
 }
},8000);

test('owner cancellation stops an in-flight process and cleans its workspace',async()=>{
 const q=setup(),marker=join(root,'cancel-marker');
 const running=makeSupervisedScan(q,{entry:fixture,root,timeoutMs:7000,args:()=>['hang',marker]})('scan');
 await vi.waitFor(async()=>expect(await readFile(marker+'.descendant','utf8')).toBe('started'),{timeout:2000});
 q.isRepoCancellationRequested.mockResolvedValue(true);
 await running;
 expect(q.finishRunningRepoScan).toHaveBeenCalledWith('scan','failed','Scan cancelled');
 expect((await readdir(root)).sort()).toEqual(['cancel-marker.descendant','cancel-marker.started']);
 await new Promise(resolve=>setTimeout(resolve,3300));
 expect(await readdir(root)).not.toContain('cancel-marker');
},8000);
