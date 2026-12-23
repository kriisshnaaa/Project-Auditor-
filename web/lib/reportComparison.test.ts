import {expect,test} from 'vitest';
import type {ScanReport,Finding} from '@auditor/shared';
import {compareReports} from './reportComparison';
const issue=(ruleId:string,severity:Finding['severity'],scanner='live'):Finding=>({id:ruleId,scanId:'fixture',scanner,ruleId,title:'Fixture',severity,confidence:1});
const report=(id:string,findings:Finding[],overrides:Partial<ScanReport['scan']>={}):ScanReport=>({scan:{id,kind:'site',repoUrl:'https://example.com',status:'done',error:null,createdAt:'2026-12-23',updatedAt:'2026-12-23',...overrides},findings});
test('compares severity counts only for comparable completed reports and ignores provenance marker',()=>{
 const marker=issue('dast.imported','info','dast');
 const older=report('old',[marker,issue('dast.one','high','dast'),issue('dast.two','low','dast')]);
 const newer=report('new',[marker,issue('dast.one','high','dast'),issue('dast.three','medium','dast')]);
 expect(compareReports(older,newer)).toEqual([
  {severity:'critical',before:0,after:0,change:0},{severity:'high',before:1,after:1,change:0},{severity:'medium',before:0,after:1,change:1},{severity:'low',before:1,after:0,change:-1},{severity:'info',before:0,after:0,change:0},
 ]);
});
test('rejects mixed providers, targets, incomplete and identical reports',()=>{
 const a=report('a',[]);
 for(const b of [report('b',[issue('dast.imported','info','dast')]),report('b',[],{repoUrl:'https://other.com'}),report('b',[],{status:'failed'}),report('b',[],{kind:'repo'}),a]){
  expect(()=>compareReports(a,b)).toThrow('Select two completed reports of the same target and source');
 }
});
test('configuration reports compare review counts, not coverage metadata or homepage results',()=>{
 const marker=issue('site-config.imported','info','site-config');
 const page=issue('site-config.page','info','site-config');
 const older=report('a',[marker,page,issue('site-config.cookies','info','site-config')]);
 const newer=report('b',[marker,page,page]);
 expect(compareReports(older,newer).find(r=>r.severity==='info')).toMatchObject({before:1,after:0,change:-1});
 expect(()=>compareReports(older,report('c',[]))).toThrow();
});
test('measurement reports compare only with other measurement reports, excluding coverage markers',()=>{
 const marker=issue('site-evidence.imported','info','site-evidence');
 const page=issue('site-evidence.page','info','site-evidence');
 const older=report('a',[marker,page,issue('site-evidence.sessionCookies','info','site-evidence')]);
 const newer=report('b',[marker,page]);
 expect(compareReports(older,newer).find(r=>r.severity==='info')).toMatchObject({before:1,after:0,change:-1});
 expect(()=>compareReports(older,report('c',[]))).toThrow();
 expect(()=>compareReports(older,report('d',[issue('site-config.imported','info','site-config')]))).toThrow();
});
