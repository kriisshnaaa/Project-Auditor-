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
