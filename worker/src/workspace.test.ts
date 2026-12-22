import {afterEach,beforeEach,expect,test} from 'vitest';
import {mkdtemp,mkdir,readdir,rm,symlink,utimes,writeFile,readFile,chmod} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {prepareWorkspaceRoot,createJobWorkspace,cleanupAbandonedWorkspaces} from './workspace';
let base:string,root:string;
beforeEach(async()=>{base=await mkdtemp(join(tmpdir(),'auditor-cleanup-test-'));root=join(base,'work');});
afterEach(async()=>{await rm(base,{recursive:true,force:true});});
async function old(path:string){const date=new Date(Date.now()-20*60_000);await utimes(path,date,date);}
test('only aged job directories of dead workers are removed',async()=>{
 await prepareWorkspaceRoot(root);
 const child=spawn(process.execPath,['-e','']);
 const dead=child.pid!;
 await once(child,'exit');
 const abandoned=join(root,`auditor-job-${dead}-abcdef`);
 const fresh=join(root,`auditor-job-${dead}-ghijkl`);
 const live=await createJobWorkspace(root);
 const unrelated=join(root,'unrelated');
 for(const path of [abandoned,fresh,unrelated])await mkdir(path,{mode:0o700});
 await writeFile(join(abandoned,'temporary'),'synthetic');
 await old(abandoned);await old(live);await old(unrelated);
 const outside=join(base,'outside');await mkdir(outside);await writeFile(join(outside,'keep'),'safe');
 const link=join(root,`auditor-job-${dead}-mnopqr`);await symlink(outside,link);
 expect(await cleanupAbandonedWorkspaces(root)).toBe(1);
 expect((await readdir(root)).sort()).toEqual([fresh.split('/').pop(),live.split('/').pop(),link.split('/').pop(),'unrelated'].sort());
 expect(await readFile(join(outside,'keep'),'utf8')).toBe('safe');
});
test('untrusted workspace root is rejected instead of traversed',async()=>{
 const outside=join(base,'outside');await mkdir(outside);await symlink(outside,root);
 await expect(prepareWorkspaceRoot(root)).rejects.toThrow();
 await rm(root);await mkdir(root);await chmod(root,0o777);
 await expect(prepareWorkspaceRoot(root)).rejects.toThrow();
});
