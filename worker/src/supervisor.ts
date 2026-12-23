import {fork} from 'node:child_process';
import {rm} from 'node:fs/promises';
import {createJobWorkspace,defaultWorkspaceRoot} from './workspace.ts';
import {fileURLToPath} from 'node:url';
import type {ScanQueries} from '@auditor/shared/db';

type Outcome={status:'done'|'failed';error?:string};
type Queries=Pick<ScanQueries,'getScan'|'claimScan'|'finishRunningRepoScan'|'isRepoCancellationRequested'>;
type Options={entry?:string;root?:string;timeoutMs?:number;args?:(id:string,url:string)=>string[];signal?:AbortSignal;connectionString?:string};
const failure=(error:string):Outcome=>({status:'failed',error});
const defaultEntry=fileURLToPath(new URL('./scanProcess.ts',import.meta.url));

function scanEnvironment(directory:string,connectionString?:string):NodeJS.ProcessEnv{
 // Only the trusted coordinator receives database/AI config. Its scanner tools use separate allowlists.
 const env:NodeJS.ProcessEnv={PATH:'/usr/local/bin:/usr/bin:/bin',HOME:directory,TMPDIR:directory,TMP:directory,TEMP:directory,LANG:'C.UTF-8',AUDITOR_SCAN_PROCESS:'1'};
 for(const name of ['GITLEAKS_PATH','SEMGREP_PATH','AUDITOR_AI_ENABLED','AUDITOR_AI_SCAN_TOKEN_CAP','AUDITOR_AI_DAILY_TOKEN_CAP','GROQ_API_KEY','NODE_USE_ENV_PROXY','HTTP_PROXY','HTTPS_PROXY','NO_PROXY','http_proxy','https_proxy','no_proxy']){
  if(process.env[name]!==undefined)env[name]=process.env[name];
 }
 if(connectionString)env.DATABASE_URL=connectionString;
 return env;
}

async function runProcess(entry:string,args:string[],directory:string,timeoutMs:number,connectionString?:string,signal?:AbortSignal):Promise<Outcome>{
 if(process.platform==='win32')return failure('Scan process isolation requires a POSIX worker');
 if(signal?.aborted)return failure('Scan cancelled');
 return new Promise(resolve=>{
  const child=fork(entry,args,{cwd:directory,env:scanEnvironment(directory,connectionString),execArgv:['--experimental-strip-types'],detached:true,stdio:['ignore','ignore','ignore','ipc']});
  let result:Outcome|undefined,reason:string|undefined,settled=false;
  const killGroup=()=>{
   if(!child.pid)return;
   try{process.kill(-child.pid,'SIGKILL');}
   catch(error){if((error as NodeJS.ErrnoException).code!=='ESRCH'){reason='Scan process termination failed';child.kill('SIGKILL');}}
  };
  const cancel=()=>{reason??='Scan cancelled';killGroup();};
  const timer=setTimeout(()=>{reason??='Scan deadline exceeded';killGroup();},timeoutMs);
  const finish=(code:number|null)=>{
   if(settled)return;settled=true;
   clearTimeout(timer);signal?.removeEventListener('abort',cancel);
   // A coordinator can exit while its ordinary descendants are still alive.
   killGroup();
   resolve(reason?failure(reason):code===0&&result?result:failure('Scan process failed'));
  };
  child.on('message',(value:unknown)=>{
   if(result||!value||typeof value!=='object'||!('status' in value))return;
   if(value.status==='done')result={status:'done'};
   if(value.status==='failed'&&'error' in value&&typeof value.error==='string'&&value.error.length<=1000)result=failure(value.error);
  });
  child.once('error',()=>{reason??='Scan process failed';if(child.pid)killGroup();else finish(null);});
  child.once('exit',finish);
  signal?.addEventListener('abort',cancel,{once:true});
  if(signal?.aborted)cancel();
 });
}

export function makeSupervisedScan(queries:Queries,options:Options={}){
 const timeoutMs=options.timeoutMs??290_000;
 if(!Number.isSafeInteger(timeoutMs)||timeoutMs<=0||timeoutMs>290_000)throw new Error('Invalid scan deadline');
 return async function run(scanId:string){
  const report=await queries.getScan(scanId);
  if(!report||!await queries.claimScan(scanId))return;
  let directory:string|undefined,outcome:Outcome=failure('Scan preparation failed');
  const control=new AbortController();
  const signal=options.signal?AbortSignal.any([options.signal,control.signal]):control.signal;
  let stopped=false,controlFailed=false,timer:ReturnType<typeof setTimeout>|undefined;
  async function monitor(){
   try{
    if(await queries.isRepoCancellationRequested(scanId)){if(!stopped)control.abort();return;}
   }catch{if(!stopped){controlFailed=true;control.abort();}return;}
   if(!stopped&&!signal.aborted)timer=setTimeout(()=>{void monitor();},1000);
  }
  void monitor();
  try{
   directory=await createJobWorkspace(options.root??defaultWorkspaceRoot());
   outcome=await runProcess(options.entry??defaultEntry,options.args?.(scanId,report.scan.repoUrl)??[scanId,report.scan.repoUrl],directory,timeoutMs,options.connectionString,signal);
   if(controlFailed)outcome=failure('Scan control unavailable');
  }catch{/* Controlled preparation error; raw diagnostics may contain credentials. */}
  finally{
   stopped=true;clearTimeout(timer);
   if(directory){
    try{await rm(directory,{recursive:true,force:true,maxRetries:3,retryDelay:100});}
    catch{outcome=failure('Scan workspace cleanup failed');}
   }
  }
  await queries.finishRunningRepoScan(scanId,outcome.status,outcome.error);
 };
}
