import {offlineToolCommand} from './offlineTool.ts';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ScannerToolError, type ToolFailure } from '../scannerError.ts';
import type { Finding, ScanContext, Scanner, Severity } from '../types.ts';

const defaultConfigs=['client-exposed-secret','cors-wildcard-credentials','sql-concat','debug-enabled','jwt-no-verify'].map(name=>fileURLToPath(new URL('../../../rules/'+name+'.yml',import.meta.url)));
const severities=new Set<Severity>(['critical','high','medium','low','info']);
const MAX_TARGET=1_000_000, MAX_OUTPUT=8*1024*1024, MAX_FILES=5000, MAX_TOTAL=200*1024*1024;
function info(ctx:ScanContext,ruleId:string,title:string,explanation:string):Finding{
 return {id:randomUUID(),scanId:ctx.scanId,scanner:'semgrep',ruleId,severity:'info',title,explanation,confidence:1};
}
export function mapSemgrep(value:unknown,ctx:ScanContext,root:string):Finding[]{
 if(!value||typeof value!=='object')throw new Error('Invalid Semgrep report');
 const report=value as {results?:unknown;errors?:unknown};
 if(!Array.isArray(report.results)||!Array.isArray(report.errors))throw new Error('Invalid Semgrep report');
 const findings:Finding[]=report.results.map((raw:unknown)=>{
  if(!raw||typeof raw!=='object')throw new Error('Invalid Semgrep finding');
  const r=raw as {check_id?:string;path?:string;start?:{line?:number};extra?:{message?:string;metadata?:{severity?:Severity;fix?:string}}};
  const metadata=r.extra?.metadata;
  if(typeof r.check_id!=='string'||!/^ai\.[a-z0-9-]+$/.test(r.check_id)||typeof r.path!=='string'||!Number.isSafeInteger(r.start?.line)||!r.start?.line||r.start.line<1||!metadata?.severity||!severities.has(metadata.severity)||typeof metadata.fix!=='string'||typeof r.extra?.message!=='string')throw new Error('Invalid Semgrep finding');
  const path=relative(root,resolve(root,r.path));
  if(!path||isAbsolute(path)||path==='..'||path.startsWith('../')||path.startsWith('..\\'))throw new Error('Semgrep finding path outside scan root');
  // Only trusted local rule text and location; do not persist matched source/lines/metavariables.
  return {id:randomUUID(),scanId:ctx.scanId,scanner:'semgrep',ruleId:r.check_id,severity:metadata.severity,title:r.extra.message,file:path,line:r.start.line,explanation:r.extra.message,fix:metadata.fix,confidence:0.8};
 });
 if(report.errors.length)findings.push(info(ctx,'semgrep.parse-incomplete','Static analysis coverage incomplete',report.errors.length+' analysis errors were reported; some source may not have been checked.'));
 return findings;
}
async function copyTargets(source:string,target:string){
 let files=0,total=0,skipped=0;
 async function walk(from:string,to:string,depth=0){
  if(depth>30)throw new Error('Source tree depth limit exceeded');
  await mkdir(to,{recursive:true});
  for(const entry of await readdir(from,{withFileTypes:true})){
   if(entry.isDirectory()&&!['node_modules','.git','.venv','venv'].includes(entry.name))await walk(join(from,entry.name),join(to,entry.name),depth+1);
   if(!entry.isFile()||!(/\.(?:[cm]?js|jsx|ts|tsx|py)$/i.test(entry.name)||/(?:^|\.)env(?:\..+)?$/.test(entry.name)))continue;
   const path=join(from,entry.name),size=(await stat(path)).size;
   if(size>MAX_TARGET||files>=MAX_FILES||total+size>MAX_TOTAL){skipped++;continue;}
   await copyFile(path,join(to,entry.name));files++;total+=size;
  }
 }
 await walk(source,target);
 return {files,skipped};
}
function invoke(binary:string,args:string[],cwd:string,home:string,timeoutMs:number):Promise<string>{
 return new Promise((resolve,reject)=>{
  const detached=process.platform!=='win32'&&process.env.AUDITOR_SCAN_PROCESS!=='1';
  const cmd=offlineToolCommand(binary,args);
  const child=spawn(cmd.binary,cmd.args,{cwd,detached,stdio:['ignore','pipe','ignore'],env:{PATH:'/usr/local/bin:/usr/bin:/bin',HOME:home,TMPDIR:home,LANG:'C.UTF-8',SEMGREP_SEND_METRICS:'off',SEMGREP_ENABLE_VERSION_CHECK:'0'},windowsHide:true});
  let output:Buffer[]=[],size=0,failure:ToolFailure|undefined;
  const terminate=(message:ToolFailure)=>{
   failure=message;
   if(child.pid){try{if(detached)process.kill(-child.pid,'SIGKILL');else if(process.env.AUDITOR_SCAN_PROCESS==='1'&&process.platform!=='win32')process.kill(-process.pid,'SIGKILL');else child.kill('SIGKILL');}catch{/* Already exited */}}
  };
  const timer=setTimeout(()=>terminate('timed out'),timeoutMs);
  child.stdout.on('data',(chunk:Buffer)=>{size+=chunk.length;if(size>MAX_OUTPUT){output=[];terminate('output exceeded limit');}else if(!failure)output.push(chunk);});
  child.once('error',(error:NodeJS.ErrnoException)=>{clearTimeout(timer);reject(new ScannerToolError('Semgrep',error.code==='ENOENT'?'binary not found':'failed to launch'));});
  child.once('close',code=>{clearTimeout(timer);if(failure||code!==0)reject(new ScannerToolError('Semgrep',failure??'scan failed'));else resolve(Buffer.concat(output).toString('utf8'));});
 });
}
export function makeSemgrepScanner(options:{config?:string;binary?:string;timeoutMs?:number}={}):Scanner{
 return {id:'semgrep',async run(ctx){
  const binary=options.binary??process.env.SEMGREP_PATH??'semgrep';
  if(binary!=='semgrep'&&!isAbsolute(binary))throw new Error('SEMGREP_PATH must be absolute');
  const temporary=await mkdtemp(join(tmpdir(),'auditor-semgrep-'));
  try{
   const root=join(temporary,'source');
   const {files,skipped}=await copyTargets(ctx.repoDir,root);
   const findings:Finding[]=[];
   if(skipped)findings.push(info(ctx,'semgrep.target-limit','Static analysis coverage limited',skipped+' source files exceeded scan limits.'));
   if(!files)return findings;
   const configs=options.config?[options.config]:defaultConfigs;
   const args=['scan',...configs.flatMap(config=>['--config',config]),'--json','--metrics=off','--disable-version-check','--no-rewrite-rule-ids','--disable-nosem','--no-git-ignore','--jobs=2','--max-target-bytes='+MAX_TARGET,'--timeout=30','.'];
   const raw=await invoke(binary,args,root,temporary,options.timeoutMs??120_000);
   return [...findings,...mapSemgrep(JSON.parse(raw),ctx,root)];
  }finally{await rm(temporary,{recursive:true,force:true});}
 }};
}
export const semgrepScanner=makeSemgrepScanner();
