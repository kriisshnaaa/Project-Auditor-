import {offlineToolCommand} from './offlineTool.ts';
import {execFile} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {dirname} from 'node:path';

const script=fileURLToPath(new URL('./flaskAuthz.py',import.meta.url));

/** Execute only the trusted parser, with untrusted source as bounded stdin. */
export function flaskAuthzLines(source:string):Promise<number[]>{
 return new Promise((resolve,reject)=>{
  const cmd=offlineToolCommand('/usr/bin/python3',['-I','-S',script]);
  const child=execFile(cmd.binary,cmd.args,{
   cwd:dirname(script),env:{LANG:'C.UTF-8',PATH:'/usr/bin:/bin'},timeout:3000,maxBuffer:4096,killSignal:'SIGKILL',windowsHide:true,
  },(error,stdout)=>{
   if(error){reject(new Error('Flask AST parser unavailable or incomplete'));return;}
   try{
    const lines:unknown=JSON.parse(stdout);
    if(!Array.isArray(lines)||lines.length>16||!lines.every(n=>Number.isSafeInteger(n)&&n>0))throw new Error();
    resolve(lines as number[]);
   }catch{reject(new Error('Invalid Flask AST parser result'));}
  });
  child.stdin?.on('error',()=>{/* The exit callback handles parser failure. */});
  child.stdin?.end(source);
 });
}
