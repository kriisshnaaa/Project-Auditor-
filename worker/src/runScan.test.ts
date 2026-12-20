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
    updateExplanations: vi.fn(async (_id: string, findings: Finding[]) => { report.findings=report.findings.map(f=>findings.find(e=>e.id===f.id)??f); }),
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

test('enrichment runs once across persisted findings, with global severity cap and static guidance retained', async()=>{
 const f=fixture();
 const lows=Array.from({length:20},(_,i):Finding=>({...finding,id:'low-'+i,scanner:'secrets',severity:'low',explanation:'Static explanation',fix:'Static fix'}));
 const critical:Finding={...lows[0]!,id:'critical',severity:'critical'};
 const complete=vi.fn(async()=>({explanation:'Friendly explanation',fix:'Safe fix'}));
 await makeRunScan(f.queries,[{id:'low',run:async()=>lows},{id:'high',run:async()=>[critical]}],f.context,()=>complete)(id);
 expect(f.report.findings).toHaveLength(21);
 expect(complete).toHaveBeenCalledTimes(20);
 expect(f.report.findings.find(r=>r.id==='critical')?.explanation).toContain('Friendly explanation');
 expect(f.report.findings.find(r=>r.id==='low-19')).toEqual(lows[19]);
 expect(f.statuses).toEqual(['running','done']);
});
test('optional explanation persistence failure leaves original findings intact and scan done',async()=>{
 const f=fixture();const row:Finding={...finding,scanner:'secrets',severity:'critical',explanation:'Static',fix:'Original'};
 f.queries.updateExplanations.mockRejectedValueOnce(new Error('private database diagnostic'));
 await makeRunScan(f.queries,[{id:'secret',run:async()=>[row]}],f.context,()=>async()=>({explanation:'AI',fix:'AI'}))(id);
 expect(f.queries.updateExplanations).toHaveBeenCalledTimes(1);
 expect(f.report.findings).toEqual([row]);expect(f.statuses).toEqual(['running','done']);
});
