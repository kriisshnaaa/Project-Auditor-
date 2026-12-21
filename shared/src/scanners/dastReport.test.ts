import {expect,test} from 'vitest';
import {normalizeDastReport} from './dastReport.ts';

const domain='example.com',scanId='scan-1';
const instance=(uri='https://example.com/search?token=private-token')=>({uri,method:'GET',param:'query',attack:'private-payload',evidence:'private-evidence'});
const alert=(pluginid:string,uri?:string,confidence='2')=>({pluginid,alert:'untrusted-title',riskcode:'3',confidence,instances:[instance(uri)],desc:'untrusted-html',solution:'untrusted-fix'});
const report=(alerts:unknown[],site='https://example.com')=>JSON.stringify({'@version':'test','site':[{'@name':site,alerts}]});

test('maps supported SQL injection, XSS and traversal alerts to existing findings without copying sensitive evidence',()=>{
 const findings=normalizeDastReport(report([alert('40018'),alert('40012'),alert('40014'),alert('6'),alert('40008')]),{scanId,domain});
 expect(findings.map(f=>f.ruleId)).toEqual(['dast.sql-injection','dast.reflected-xss','dast.persistent-xss','dast.path-traversal','dast.parameter-tampering']);
 expect(findings[0]).toMatchObject({scanId,scanner:'dast',severity:'high',confidence:0.6});
 expect(findings[4]?.severity).toBe('medium');
 expect(JSON.stringify(findings)).not.toMatch(/private-|untrusted-|\/search/);
});

test('rejects out-of-scope site or instance, credentials, alternative ports and malformed reports',()=>{
 for(const input of [report([alert('40018')],'https://other.com'),report([alert('40018','https://other.com/search')]),report([alert('40018','https://example.com:444/search')]),report([alert('40018','https://user:password@example.com/search')]),'{}','not json',report([{pluginid:'40018',confidence:'2',riskcode:'3'}])]){
  expect(()=>normalizeDastReport(input,{scanId,domain})).toThrow();
 }
});

test('deduplicates repeated rules, ignores false-positive alerts, and discloses unsupported rules',()=>{
 const findings=normalizeDastReport(report([alert('40018'),alert('40018',undefined,'3'),alert('40012',undefined,'0'),alert('99999')]),{scanId,domain});
 expect(findings.map(f=>f.ruleId)).toEqual(['dast.sql-injection','dast.incomplete']);
 expect(findings[0]?.confidence).toBe(0.8);
 expect(findings[1]?.severity).toBe('info');
});

test('accepts a valid empty report but rejects oversized input',()=>{
 expect(normalizeDastReport(report([]),{scanId,domain})).toEqual([]);
 expect(()=>normalizeDastReport(' '.repeat(1024*1024+1),{scanId,domain})).toThrow();
});
