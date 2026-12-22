import type {Stats} from 'node:fs';
import {lstat,mkdir,mkdtemp,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const GRACE_MS=10*60_000;
const jobName=/^auditor-job-([1-9][0-9]{0,9})-[A-Za-z0-9]{6}$/;
export const defaultWorkspaceRoot=()=>join(tmpdir(),'auditor-workspaces-'+process.getuid?.());
function privateDirectory(info: Stats){
 return info.isDirectory()&&info.uid===process.getuid?.()&&(info.mode&0o077)===0;
}
export async function prepareWorkspaceRoot(root=defaultWorkspaceRoot()){
 try{await mkdir(root,{mode:0o700});}
 catch(error){if((error as NodeJS.ErrnoException).code!=='EEXIST')throw error;}
 if(!privateDirectory(await lstat(root)))throw new Error('Unsafe worker workspace root');
 return root;
}
export async function createJobWorkspace(root:string){
 await prepareWorkspaceRoot(root);
 return mkdtemp(join(root,`auditor-job-${process.pid}-`));
}
function processGone(pid:number){
 if(!Number.isSafeInteger(pid)||pid<1||pid>2_147_483_647)return false;
 try{process.kill(pid,0);return false;}
 catch(error){return (error as NodeJS.ErrnoException).code==='ESRCH';}
}
// Root must be private to one host/PID namespace; never share it across containers.
export async function cleanupAbandonedWorkspaces(root:string):Promise<number>{
 await prepareWorkspaceRoot(root);
 let removed=0;
 for(const entry of await readdir(root,{withFileTypes:true})){
  const match=jobName.exec(entry.name);
  if(!match||!entry.isDirectory()||!processGone(Number(match[1])))continue;
  const path=join(root,entry.name);
  let info:Stats;
  try{info=await lstat(path);}
  catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')continue;throw error;}
  if(!privateDirectory(info)||Date.now()-info.mtimeMs<GRACE_MS)continue;
  await rm(path,{recursive:true,force:true,maxRetries:3,retryDelay:100});
  removed++;
 }
 return removed;
}
