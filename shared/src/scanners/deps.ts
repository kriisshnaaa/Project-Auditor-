import { randomUUID } from 'node:crypto';
import type { Finding, ScanContext, Scanner } from '../types.ts';
import { parseDependencies, type Dependency } from './parseDependencies.ts';
type Query = (url:string,options:RequestInit)=>Promise<Response>;
type Advisory = { id: string; affected?: {package?:{name?:string;ecosystem?:string};ranges?:{events?:{fixed?:string}[]}[]}[] };
const MAX_QUERIES=100;
function info(ctx:ScanContext,ruleId:string,title:string,explanation:string):Finding {
 return {id:randomUUID(),scanId:ctx.scanId,scanner:'deps',ruleId,severity:'info',title,explanation,confidence:1};
}
function advisories(value:unknown):Advisory[] {
 if(!value||typeof value!=='object'||Array.isArray(value)) throw new Error('Invalid OSV response');
 const v=value as {vulns?:unknown;next_page_token?:unknown};
 if(v.next_page_token) throw new Error('OSV response requires pagination');
 if(v.vulns===undefined)return [];
 if(!Array.isArray(v.vulns)||v.vulns.some(a=>!a||typeof a!=='object'||typeof a.id!=='string'||!/^[-A-Za-z0-9.]{1,100}$/.test(a.id)))throw new Error('Invalid OSV advisories');
 return v.vulns as Advisory[];
}
function finding(ctx:ScanContext, dep:Dependency, advisory:Advisory):Finding {
 const fixes=new Set<string>();
 for(const a of advisory.affected??[]) if(a.package?.name===dep.name&&a.package?.ecosystem===dep.ecosystem) {
  for(const r of a.ranges??[]) for(const e of r.events??[]) if(typeof e.fixed==='string'&&/^\d[0-9a-z.+!_-]{0,79}$/i.test(e.fixed))fixes.add(e.fixed);
 }
 return {id:randomUUID(),scanId:ctx.scanId,scanner:'deps',ruleId:advisory.id,severity:'medium',
  title:'Known dependency vulnerability',evidence:dep.name+'@'+dep.version,
  explanation:'OSV reports an advisory for this exact version: '+advisory.id+'. Severity is a default triage level, not a CVSS rating.',
  fix:fixes.size?'Advisory-reported fixed versions: '+[...fixes].join(', ')+'. Check the applicable upgrade range.':'Review the advisory for a supported non-affected release.',confidence:0.95};
}
export function makeDepsScanner(request:Query=fetch):Scanner {return {id:'deps',async run(ctx){
 let deps:Dependency[];
 let excluded=0;
 try{deps=await parseDependencies(ctx.repoDir,{publicOnly:true,onExcluded:n=>{excluded=n;}});}catch{return [info(ctx,'deps-manifest-unreadable','Dependency coverage incomplete','A manifest could not be parsed or exceeded a safety limit.')];}
 const results:Finding[]=[];
 if(excluded)results.push(info(ctx,'deps-private-skipped','Non-public dependencies skipped',excluded+' dependencies use a private, local or unsupported origin.'));
 const unresolved=deps.filter(d=>!d.version).length;
 if(unresolved)results.push(info(ctx,'deps-unresolved','Unresolved dependencies skipped',unresolved+' dependencies lack a supported exact public version.'));
 const exact=deps.filter(d=>d.version);
 if(exact.length>MAX_QUERIES)results.push(info(ctx,'deps-query-limit','Dependency coverage limited','Only the first '+MAX_QUERIES+' resolved dependencies were checked.'));
 let failures=0;
 for(let i=0;i<Math.min(exact.length,MAX_QUERIES);i+=4){
  const batch=exact.slice(i,Math.min(i+4,MAX_QUERIES));
  const checked=await Promise.all(batch.map(async dep=>{
   try{
    const response=await request('https://api.osv.dev/v1/query',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({package:{name:dep.name,ecosystem:dep.ecosystem},version:dep.version}),signal:AbortSignal.timeout(5000),redirect:'error'});
    if(!response.ok)throw new Error('OSV unavailable');
    return advisories(await response.json()).map(a=>finding(ctx,dep,a));
   }catch{failures++;return [];}
  }));
  results.push(...checked.flat());
 }
 if(failures)results.push(info(ctx,'deps-osv-unavailable','Advisory coverage incomplete',failures+' OSV checks failed; results do not establish that those dependencies are safe.'));
 return results;
}};}
export const depsScanner=makeDepsScanner();
