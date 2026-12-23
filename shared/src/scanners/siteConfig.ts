import type {Finding} from '../types.ts';
import {normalizeSiteEvidence,SITE_EVIDENCE_CONTROLS} from './siteEvidence.ts';

export const SITE_CONFIG_CONTROLS=[
 ['https','HTTPS configuration','Review HTTPS enforcement and certificate renewal settings.'],
 ['headers','Response security headers','Review the application’s expected response security headers.'],
 ['cookies','Cookie settings','Review session cookie attributes against application requirements.'],
 ['integrity','External resource integrity','Review integrity controls for supported third-party resources.'],
 ['forms','Form data handling','Review transport and handling of sensitive form data.'],
 ['dependencies','Dependency maintenance','Review dependency updates and the documented maintenance process.'],
 ['access','Access policy review','Review account and access policies with the application owner.'],
 ['privacy','Data minimization','Review what personal information the page collects and retains.'],
 ['monitoring','Operational monitoring','Review error monitoring and security event handling.'],
 ['recovery','Recovery readiness','Review backup and restoration arrangements with the owner.'],
] as const;
type Control=typeof SITE_CONFIG_CONTROLS[number][0];
type Outcome='pass'|'review'|'unknown'|'na';
type Page=Record<Control,Outcome>;
export type SiteConfigCoverage={page:number;pass:number;review:number;unknown:number;na:number};
const outcomes:Outcome[]=['pass','review','unknown','na'];
const isRecord=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const exact=(value:unknown,keys:readonly string[]):value is Record<string,unknown>=>isRecord(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const keys=SITE_CONFIG_CONTROLS.map(c=>c[0]);
export function siteConfigTemplate(origin:string){
 return {version:1,origin,pages:[Object.fromEntries(keys.map(key=>[key,'unknown'])) as Page]};
}
export const isReportMetadata=(ruleId:string)=>['dast.imported','site-config.imported','site-config.page','site-evidence.imported','site-evidence.page'].includes(ruleId);
export function normalizeSiteConfig(raw:string,{scanId,domain}:{scanId:string;domain:string}):Finding[]{
 if(new TextEncoder().encode(raw).length>1024*1024)throw Error('Evidence size limit');
 const input:unknown=JSON.parse(raw);
 if(isRecord(input)&&input.version===2)return normalizeSiteEvidence(input,{scanId,domain});
 if(!exact(input,['version','origin','pages'])||input.version!==1||input.origin!=='https://'+domain||!Array.isArray(input.pages)||input.pages.length<1||input.pages.length>20)throw Error('Invalid configuration evidence');
 const rows:Finding[]=[];
 const add=(fields:Omit<Finding,'id'|'scanId'|'scanner'|'confidence'>)=>rows.push({id:crypto.randomUUID(),scanId,scanner:'site-config',confidence:1,...fields});
 add({ruleId:'site-config.imported',title:'Owner-supplied configuration review',severity:'info'});
 input.pages.forEach((page:unknown,index:number)=>{
  if(!exact(page,keys)||!keys.every(k=>outcomes.includes(page[k] as Outcome)))throw Error('Invalid page evidence');
  const coverage:SiteConfigCoverage={page:index+1,pass:0,review:0,unknown:0,na:0};
  const file='Page '+coverage.page;
  for(const [key,label,fix] of SITE_CONFIG_CONTROLS){
   const outcome=page[key] as Outcome;
   coverage[outcome]++;
   if(outcome==='review')add({ruleId:'site-config.'+key,title:label+' — owner marked for review',severity:'info',file,fix});
  }
  add({ruleId:'site-config.page',title:'Page configuration coverage',severity:'info',file,evidence:JSON.stringify(coverage)});
 });
 return rows;
}
export function siteConfigCoverage(rows:Finding[]):SiteConfigCoverage[]{
 const results:SiteConfigCoverage[]=[];
 const measurements=rows.some(r=>r.ruleId==='site-evidence.imported'||r.ruleId==='site-evidence.page');
 if(measurements&&rows.some(r=>r.ruleId==='site-config.imported'||r.ruleId==='site-config.page'))return [];
 const total=measurements?SITE_EVIDENCE_CONTROLS.length:SITE_CONFIG_CONTROLS.length;
 const pageRule=measurements?'site-evidence.page':'site-config.page';
 for(const row of rows.filter(r=>r.ruleId===pageRule)){
  try{
   const value:unknown=JSON.parse(row.evidence??'');
   if(!exact(value,['page',...outcomes]))return [];
   const counts=outcomes.map(key=>value[key]);
   if(typeof value.page!=='number'||!Number.isInteger(value.page)||value.page<1||value.page>20||counts.some(n=>typeof n!=='number'||!Number.isInteger(n)||n<0||n>total)||counts.reduce<number>((sum,n)=>sum+(n as number),0)!==total)return [];
   results.push(value as SiteConfigCoverage);
  }catch{return [];}
 }
 results.sort((a,b)=>a.page-b.page);
 return results.every((value,i)=>value.page===i+1)?results:[];
}
