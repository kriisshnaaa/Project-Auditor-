import { randomUUID } from 'node:crypto';
import type { Finding, Scanner, ScanContext } from '../types.ts';
import { parseDependencies, type Dependency } from './parseDependencies.ts';
type Request = (url:string,options:RequestInit)=>Promise<Response>;
const MAX=100, MONTH=30*24*60*60*1000, MAX_METADATA_BYTES=12_000_000;
async function boundedJson(response:Response):Promise<unknown>{
 if(Number(response.headers.get('content-length'))>MAX_METADATA_BYTES){
  await response.body?.cancel();throw new Error('Registry metadata exceeded size cap');
 }
 if(!response.body)throw new Error('Empty response');
 const reader=response.body.getReader();
 const decoder=new TextDecoder();
 let size=0,text='';
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   if(size>MAX_METADATA_BYTES){await reader.cancel();throw new Error('Registry metadata exceeded size cap');}
   text+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(text+decoder.decode());
 }finally{reader.releaseLock();}
}
function publication(value:unknown, ecosystem:Dependency['ecosystem']):number{
 if(!value||typeof value!=='object')throw new Error('Invalid metadata');
 const data=value as {time?:{created?:string};releases?:Record<string,{upload_time_iso_8601?:string}[]>};
 if(ecosystem==='npm')return Date.parse(data.time?.created??'');
 if(!data.releases||typeof data.releases!=='object')return NaN;
 let earliest=Infinity;
 for(const files of Object.values(data.releases))for(const file of files){
  const timestamp=Date.parse(file.upload_time_iso_8601??'');
  if(Number.isFinite(timestamp))earliest=Math.min(earliest,timestamp);
 }
 return earliest;
}
function finding(ctx:ScanContext,ruleId:string,severity:Finding['severity'],title:string,explanation:string,evidence?:string):Finding{
 return {id:randomUUID(),scanId:ctx.scanId,scanner:'phantom-packages',ruleId,severity,title,explanation,confidence:severity==='critical'?0.85:severity==='medium'?0.7:1,...(evidence?{evidence,fix:'Confirm the package name and publisher independently before installing. Do not install an unknown dependency.'}:{})};
}
export function makePhantomScanner(request:Request=fetch,clock=Date.now):Scanner{return {id:'phantom-packages',async run(ctx){
 const results:Finding[]=[];let excluded=0;
 let dependencies:Dependency[];
 try{dependencies=await parseDependencies(ctx.repoDir,{publicOnly:true,onExcluded:n=>{excluded=n;}});}
 catch{return [finding(ctx,'phantom.manifest','info','Package coverage incomplete','A manifest could not be parsed.')];}
 if(excluded)results.push(finding(ctx,'phantom.skipped','info','Non-public dependencies skipped',excluded+' private, local or unsupported dependencies were not sent to registries.'));
 const unique=[...new Map(dependencies.map(d=>[d.ecosystem+':'+d.name,d])).values()];
 if(unique.length>MAX)results.push(finding(ctx,'phantom.limit','info','Package lookup capped','Only the first '+MAX+' distinct public package names were checked.'));
 let failures=0;
 for(let i=0;i<Math.min(unique.length,MAX);i+=4){
  const batch=await Promise.all(unique.slice(i,Math.min(i+4,MAX)).map(async d=>{
   const evidence=d.ecosystem+':'+d.name;
   try{
    const url=d.ecosystem==='npm'?'https://registry.npmjs.org/'+encodeURIComponent(d.name):'https://pypi.org/pypi/'+encodeURIComponent(d.name)+'/json';
    const response=await request(url,{signal:AbortSignal.timeout(5000),redirect:'error',headers:{accept:'application/json'}});
    if(response.status===404)return finding(ctx,'phantom.missing','critical','Package not found on public registry','The public registry returned 404. This may indicate a typo, invented name or a package that is not publicly accessible; it does not establish malicious intent.',evidence);
    if(!response.ok)throw new Error('Registry unavailable');
    const created=publication(await boundedJson(response),d.ecosystem),now=clock();
    if(!Number.isFinite(created)||created>now)throw new Error('Unknown publication date');
    if(now-created<MONTH)return finding(ctx,'phantom.recent','medium','Recently published package','Earliest visible publication is less than 30 days old. Newness is a risk signal, not proof of malicious code.',evidence);
   }catch{failures++;}
   return undefined;
  }));
  for(const f of batch)if(f)results.push(f);
 }
 if(failures)results.push(finding(ctx,'phantom.unavailable','info','Registry coverage incomplete',failures+' package lookups failed or had no publication date.'));
 return results;
}};}
export const phantomPackagesScanner=makePhantomScanner();
