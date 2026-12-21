import {randomUUID} from 'node:crypto';
import type {Finding,Severity} from '../types.ts';
import {normalizeDomain} from '../verify.ts';

// ZAP traditional JSON report. Deliberately do not treat report data as trusted code,
// instructions, or proof that the scan was authorized or ran to completion.
const rules:ReadonlyMap<string,{id:string;title:string;severity:Severity;fix:string}>=new Map([
 ['40018',{id:'sql-injection',title:'Potential SQL injection',severity:'high',fix:'Use parameterized queries and least-privilege database access.'}],
 ['40012',{id:'reflected-xss',title:'Potential reflected XSS',severity:'high',fix:'Use context-aware output encoding and safe DOM APIs.'}],
 ['40014',{id:'persistent-xss',title:'Potential persistent XSS',severity:'high',fix:'Sanitize permitted rich content and encode output for its context.'}],
 ['6',{id:'path-traversal',title:'Potential path traversal',severity:'high',fix:'Avoid user-controlled filesystem paths; constrain access to approved resources.'}],
 ['40008',{id:'parameter-tampering',title:'Potential unsafe parameter handling',severity:'medium',fix:'Validate parameters on the server and return generic errors.'}],
]);
const confidenceLevels:ReadonlyMap<string,number>=new Map([['0',0],['1',0.4],['2',0.6],['3',0.8],['4',0.9]]);
const severityLevels:Severity[]=['info','low','medium','high'];
const invalid=()=>new Error('Invalid or out-of-scope DAST report');
function record(value:unknown):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value))throw invalid();
 return value as Record<string,unknown>;
}
function scopedUrl(value:unknown,origin:string){
 if(typeof value!=='string'||value.length>8192||/\s/.test(value))throw invalid();
 let url:URL;
 try{url=new URL(value);}catch{throw invalid();}
 if(url.origin!==origin||url.username||url.password)throw invalid();
 return url;
}

export function normalizeDastReport(raw:string,ctx:{scanId:string;domain:string}):Finding[]{
 if(normalizeDomain(ctx.domain)!==ctx.domain||Buffer.byteLength(raw)>1024*1024)throw invalid();
 let parsed:unknown;
 try{parsed=JSON.parse(raw);}catch{throw invalid();}
 const {site}=record(parsed);
 if(!Array.isArray(site)||site.length!==1)throw invalid();
 const origin='https://'+ctx.domain;
 const target=record(site[0]);
 const siteUrl=scopedUrl(target['@name'],origin);
 if(siteUrl.pathname!=='/'||siteUrl.search||siteUrl.hash)throw invalid();
 const alerts=target.alerts;
 if(!Array.isArray(alerts)||alerts.length>200)throw invalid();
 const findings=new Map<string,Finding>();
 let instancesSeen=0,unsupported=false;
 for(const item of alerts){
  const {pluginid,confidence,riskcode,instances}=record(item);
  if(typeof pluginid!=='string'||!/^\d{1,8}$/.test(pluginid)||typeof confidence!=='string'||typeof riskcode!=='string'||!Array.isArray(instances)||!instances.length)throw invalid();
  const score=confidenceLevels.get(confidence);
  const reportedRisk=/^[0-3]$/.test(riskcode)?Number(riskcode):-1;
  if(score===undefined||reportedRisk<0)throw invalid();
  instancesSeen+=instances.length;
  if(instancesSeen>2000)throw invalid();
  for(const instance of instances)scopedUrl(record(instance).uri,origin);
  if(score===0)continue;
  const rule=rules.get(pluginid);
  if(!rule){unsupported=true;continue;}
  const severity=severityLevels[Math.min(reportedRisk,severityLevels.indexOf(rule.severity))]!;
  const previous=findings.get(rule.id);
  if(previous){
   previous.confidence=Math.max(previous.confidence,score);
   if(severityLevels.indexOf(severity)>severityLevels.indexOf(previous.severity))previous.severity=severity;
   continue;
  }
  findings.set(rule.id,{id:randomUUID(),scanId:ctx.scanId,scanner:'dast',ruleId:'dast.'+rule.id,title:rule.title,severity,confidence:score,fix:rule.fix,explanation:'Scanner-reported signal; requires authorized manual confirmation.'});
 }
 if(unsupported)findings.set('incomplete',{id:randomUUID(),scanId:ctx.scanId,scanner:'dast',ruleId:'dast.incomplete',title:'Additional DAST alert categories were not imported',severity:'info',confidence:1});
 return [...findings.values()];
}
