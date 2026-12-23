import { expect, test } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Finding, ScanReport } from '@auditor/shared';
import { ReportView } from './ReportView';
const scan = { id: '123', repoUrl: 'https://github.com/example/demo', status: 'done' as const, error: null, createdAt: '', updatedAt: '' };
const low: Finding = { id: 'l', scanId: '123', scanner: 'test', ruleId: 'test-low', severity: 'low', title: 'Low issue', confidence: 1 };
const critical: Finding = { ...low, id: 'c', severity: 'critical', title: 'Critical issue', evidence: 'test***', file: 'src/a.ts', line: 17 };
const render = (report: ScanReport) => renderToStaticMarkup(createElement(ReportView, { report }));
test('groups findings by severity, shows location and redacted evidence', () => {
  const html = render({ scan, findings: [low, critical] });
  expect(html.indexOf('Critical issue')).toBeLessThan(html.indexOf('Low issue'));
  expect(html).toContain('src/a.ts:17');
  expect(html).toContain('test***');
});
test('does not imply exhaustive security when report has no findings', () => {
  const html = render({ scan, findings: [] });
  expect(html).toContain('No issues found by enabled scanners');
  expect(html).toContain('not a guarantee');
});
test('shows running and failure states accurately', () => {
  expect(render({ scan: { ...scan, status: 'running' }, findings: [] })).toContain('Scanning repository');
  expect(render({ scan: { ...scan, status: 'failed', error: 'Failed: secrets' }, findings: [] })).toContain('Failed: secrets');
});
test('dependency evidence is not mislabeled as redacted secret data',()=>{
 const html=render({scan,findings:[{...low,scanner:'deps',evidence:'lodash@4.17.11',fix:'4.17.21'}]});
 expect(html).toContain('lodash@4.17.11');
 expect(html).not.toContain('Redacted evidence');
 expect(html).toContain('4.17.21');
});

test('displays static and optional AI guidance as escaped text',()=>{
 const html=render({scan,findings:[{...critical,explanation:'Static explanation\nAI explanation: <script>alert(1)</script>',fix:'Static fix\nAI suggestion: Rotate credential'}]});
 expect(html).toContain('Static explanation');expect(html).toContain('AI explanation: &lt;script&gt;');expect(html).not.toContain('<script>');expect(html).toContain('AI suggestion: Rotate credential');
});
test('website result identifies header-only scope, including limitations',()=>{
 const html=render({scan:{...scan,kind:'site',repoUrl:'https://example.com'},findings:[]});
 expect(html).toContain('Website homepage review');
 expect(html).toContain('No issues found in checked homepage headers');
 expect(html).toContain('No crawling, injection tests');
 expect(html).not.toContain('Repository report');
});

test('empty imported reports are clearly labeled, provenance does not count as a vulnerability',()=>{
 const html=render({scan:{...scan,kind:'site',repoUrl:'https://example.com'},findings:[{...low,scanner:'dast',ruleId:'dast.imported',severity:'info'}]});
 expect(html).toContain('Imported ZAP report');
 expect(html).toContain('0 total findings');
 expect(html).toContain('No supported alerts in the imported report');
 expect(html).not.toContain('Website homepage review');
});
test('completed homepage report provides an import form with permission checkbox',()=>{
 const html=render({scan:{...scan,id:'cca5f762-c316-4dc9-a5b0-72ca34c9be5f',kind:'site',repoUrl:'https://example.com'},findings:[]});
 expect(html).toContain('Import ZAP report');
 expect(html).toContain('type="file"');
 expect(html).toContain('type="checkbox"');
});
test('persisted terminal report shows its timestamp and a print/PDF action',()=>{
 const html=render({scan:{...scan,id:'cca5f762-c316-4dc9-a5b0-72ca34c9be5f',createdAt:'2026-12-23T08:00:00Z'},findings:[]});
 expect(html).toContain('Print / Save as PDF');
 expect(html).toContain('2026-12-23');
 expect(render({scan:{...scan,status:'running'},findings:[]})).not.toContain('Print / Save as PDF');
});
test('owner measurement report is distinct from manual declarations, with coverage not a vulnerability score',()=>{
 const evidence={...low,scanner:'site-evidence',severity:'info' as const};
 const html=render({scan:{...scan,kind:'site',repoUrl:'https://example.com'},findings:[
  {...evidence,ruleId:'site-evidence.imported'},
  {...evidence,id:'page-1',ruleId:'site-evidence.page',evidence:'{"page":1,"pass":3,"review":2,"unknown":6,"na":1}'},
  {...evidence,id:'item',ruleId:'site-evidence.sessionCookies',title:'Session cookie policy coverage — review recommended',file:'Page 1'},
 ]});
 expect(html).toContain('Owner measurement review');
 expect(html).toContain('5 evaluated controls');
 expect(html).toContain('6 not checked');
 expect(html).toContain('not a security score');
 expect(html).not.toContain('Website homepage review');
 expect(html).not.toContain('Owner confirmed');
});
test('completed homepage provides a distinct measurement upload with a template',()=>{
 const html=render({scan:{...scan,id:'cca5f762-c316-4dc9-a5b0-72ca34c9be5f',kind:'site',repoUrl:'https://example.com'},findings:[]});
 expect(html).toContain('Import owner measurement snapshot');
 expect(html).toContain('Download measurement template');
});

test('owner controls distinguish review decisions and active cancellation from completed reports',()=>{
 const id='cca5f762-c316-4dc9-a5b0-72ca34c9be5f';
 const html=render({scan:{...scan,id},findings:[{...low,reviewStatus:'resolved'}]});
 expect(html).toContain('Marked resolved (not verified)');
 expect(html).toContain('Review progress');
 expect(html).toContain('not confirmation of remediation');
 expect(html).toContain('Delete report');
 expect(html).toContain('Search findings');
 expect(html).not.toContain('Cancel scan');
 const pending=render({scan:{...scan,id,status:'running',cancelRequested:true},findings:[low]});
 expect(pending).toContain('Waiting for the worker to stop and clean up');
 expect(pending).not.toContain('Delete report');
 expect(pending).not.toContain('Change review status');
});
