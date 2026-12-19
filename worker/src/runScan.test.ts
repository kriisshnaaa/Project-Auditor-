import { expect, test, vi } from 'vitest';
import { makeRunScan } from './runScan';
import { RepoFetchError } from './fetchRepo';
import { ScannerToolError } from '@auditor/shared';
import type { Finding, ScanContext, ScanReport, Scanner, ScanStatus } from '@auditor/shared';
const id = 'ed15ce98-6143-4c5c-9634-d0b32df3ec2e';
function fixture() {
  const report: ScanReport = { scan: { id, repoUrl: 'https://github.com/example/demo', status: 'queued', error: null, createdAt: '', updatedAt: '' }, findings: [] };
  const statuses: ScanStatus[] = [];
  const queries = {
    getScan: vi.fn(async () => report),
    claimScan: vi.fn(async () => { statuses.push('running'); return true; }),
    setStatus: vi.fn(async (_id: string, status: ScanStatus, error?: string) => { statuses.push(status); report.scan.error = error ?? null; }),
    addFindings: vi.fn(async (_id: string, findings: Finding[]) => { report.findings.push(...findings); }),
  };
  const context = vi.fn(async (_id: string, _url: string, use: (ctx: ScanContext) => Promise<void>) => { await use({ scanId: id, owner: 'example', repo: 'demo', repoDir: '/unused' }); });
  return { queries, context, statuses, report };
}
const finding: Finding = { id: '863ab5fa-3c49-4709-9414-392057239781', scanId: id, scanner: 'test', ruleId: 'demo', title: 'Fixture', severity: 'info', confidence: 1 };
const good: Scanner = { id: 'test', run: async () => [finding] };
const broken: Scanner = { id: 'broken', run: async () => { throw new Error('unsafe raw diagnostic'); } };
test('claims scan and saves findings before marking done', async () => {
  const f = fixture();
  await makeRunScan(f.queries, [good], f.context)(id);
  expect(f.statuses).toEqual(['running', 'done']);
  expect(f.report.findings).toEqual([finding]);
});
test('isolates scanner errors and preserves other findings', async () => {
  const f = fixture();
  await makeRunScan(f.queries, [broken, good], f.context)(id);
  expect(f.statuses).toEqual(['running', 'failed']);
  expect(f.report.findings).toEqual([finding]);
  expect(f.report.scan.error).toContain('broken');
  expect(f.report.scan.error).not.toContain('unsafe raw diagnostic');
});
test('skips duplicate claimed jobs', async () => {
  const f = fixture();
  f.queries.claimScan.mockResolvedValueOnce(false);
  await makeRunScan(f.queries, [good], f.context)(id);
  expect(f.context).not.toHaveBeenCalled();
  expect(f.queries.addFindings).not.toHaveBeenCalled();
});

test('repository failure reports a controlled reason without running scanners', async () => {
  const f = fixture();
  f.context.mockRejectedValueOnce(new RepoFetchError('Repository archive too large'));
  await makeRunScan(f.queries, [good], f.context)(id);
  expect(f.statuses).toEqual(['running', 'failed']);
  expect(f.report.scan.error).toContain('Repository archive too large');
  expect(f.queries.addFindings).not.toHaveBeenCalled();
});

test('reports a controlled missing scanner binary reason while retaining partial findings',async()=>{
 const f=fixture();
 const unavailable:Scanner={id:'semgrep',run:async()=>{throw new ScannerToolError('Semgrep','binary not found');}};
 await makeRunScan(f.queries,[unavailable,good],f.context)(id);
 expect(f.report.scan.error).toBe('Failed: semgrep (binary not found)');
 expect(f.report.findings).toEqual([finding]);
});
