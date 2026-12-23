import {expect,test} from 'vitest';
import {normalizeSiteConfig,siteConfigCoverage,isReportMetadata} from './siteConfig.ts';
const ctx={scanId:'fixture',domain:'example.com'};
const unknown={httpsEnforced:null,certificateDaysRemaining:null,tlsPolicyReviewed:null,responsePolicyReviewed:null,sessionCookies:null,insecureResources:null,sensitiveForms:null,resourceIntegrity:null,dependencyReview:null,crossOriginPolicyReviewed:null,scriptReview:null,linkReview:null};
const raw=(pages:unknown[],origin='https://example.com')=>JSON.stringify({version:2,origin,pages});
test('owner measurements derive ordinal page outcomes and keep unknown and not applicable separate',()=>{
 const first={...unknown,httpsEnforced:true,certificateDaysRemaining:14,sessionCookies:{total:3,covered:2},insecureResources:0,sensitiveForms:{total:0,covered:0},dependencyReview:{total:4,covered:4}};
 const rows=normalizeSiteConfig(raw([first,unknown]),ctx);
 expect(siteConfigCoverage(rows)).toEqual([
  {page:1,pass:3,review:2,unknown:6,na:1},{page:2,pass:0,review:0,unknown:12,na:0},
 ]);
 expect(rows.filter(r=>!isReportMetadata(r.ruleId)).map(r=>[r.ruleId,r.file,r.severity])).toEqual([
  ['site-evidence.certificateDaysRemaining','Page 1','info'],['site-evidence.sessionCookies','Page 1','info'],
 ]);
 expect(rows.some(r=>r.ruleId==='site-evidence.imported')).toBe(true);
 expect(JSON.stringify(rows)).not.toContain('certificateDaysRemaining":14');
});
test('rejects raw data, arbitrary fields, invalid counts and unrelated origin',()=>{
 for(const bad of [
  raw([]),raw(Array(21).fill(unknown)),raw([unknown],'https://other.example'),
  raw([{...unknown,url:'https://example.com/private'}]),raw([{...unknown,sessionCookies:{total:2,covered:3}}]),
  raw([{...unknown,sessionCookies:{total:1,covered:1,name:'secret'}}]),
  raw([{...unknown,insecureResources:-1}]),raw([{...unknown,certificateDaysRemaining:1.5}]),
  raw([{...unknown,tlsPolicyReviewed:'yes'}]),raw([{}]),
 ])expect(()=>normalizeSiteConfig(bad,ctx)).toThrow();
});
test('review counts never turn unavailable or malformed input into clean results',()=>{
 const rows=normalizeSiteConfig(raw([unknown]),ctx);
 expect(siteConfigCoverage(rows)[0]?.unknown).toBe(12);
 const marker=rows.find(r=>r.ruleId==='site-evidence.page')!;
 expect(siteConfigCoverage([{...marker,evidence:'{"page":1,"pass":12,"review":7,"unknown":0,"na":0}'}])).toEqual([]);
});
