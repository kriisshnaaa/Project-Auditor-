import {execFile} from 'node:child_process';
import {readlink} from 'node:fs/promises';
import {promisify} from 'node:util';

// In a trusted scan coordinator local parsers must have no host network namespace.
// Never fall back to direct tool execution if the launcher fails.
export function offlineToolCommand(binary:string,args:string[],env:NodeJS.ProcessEnv=process.env){
 return env.AUDITOR_SCAN_PROCESS==='1'
  ?{binary:'/usr/bin/unshare',args:['--user','--map-current-user','--net','--',binary,...args]}
  :{binary,args};
}
export async function verifyOfflineTools(){
 if(process.platform!=='linux'||process.getuid?.()===0)throw new Error('Offline scanner requires a non-root Linux worker');
 try{
  const cmd=offlineToolCommand('/usr/bin/readlink',['/proc/self/ns/net'],{AUDITOR_SCAN_PROCESS:'1'});
  const {stdout}=await promisify(execFile)(cmd.binary,cmd.args,{env:{PATH:'/usr/bin:/bin',LANG:'C'},timeout:5000,maxBuffer:1024,killSignal:'SIGKILL'});
  const namespace=stdout.trim();
  if(!/^net:\[\d+\]$/.test(namespace)||namespace===await readlink('/proc/self/ns/net'))throw new Error();
 }catch{throw new Error('Offline scanner network isolation unavailable');}
}
