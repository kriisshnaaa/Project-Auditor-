import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createQueries, type ScanQueries } from './queries';
import { openDatabase } from './client';
import { Pool } from 'pg';
import type { Finding } from '../types';

let q: ScanQueries;
let close: () => Promise<void>;
beforeAll(async () => {
  const migration = await readFile(new URL('../../migrations/0001_scans.sql', import.meta.url), 'utf8');
  const testUrl = process.env.AUDITOR_TEST_DATABASE_URL;
  if (testUrl) {
    // Use only a disposable, empty test database. Migration refuses preexisting tables.
    const pool = new Pool({ connectionString: testUrl });
    try { await pool.query(migration); } finally { await pool.end(); }
    const database = openDatabase(testUrl);
    q = database.queries;
    close = database.close;
  } else {
    const engine = new PGlite();
    await engine.exec(migration);
    q = createQueries(drizzle(engine));
    close = () => engine.close();
  }
}, 30000);
afterAll(async () => { await close?.(); });

describe('scan persistence', () => {
  test('new scans are independent, queued, and have no findings', async () => {
    const url = 'https://github.com/example/demo';
    const id = await q.createScan(url);
    expect(await q.createScan(url)).not.toBe(id);
    expect(await q.getScan(id)).toMatchObject({ scan: { id, repoUrl: url, status: 'queued' }, findings: [] });
    expect(await q.getScan(randomUUID())).toBeNull();
  });
  test('round-trips two findings, preserving optional fields and scan isolation', async () => {
    const id = await q.createScan('https://github.com/example/demo');
    const other = await q.createScan('https://github.com/example/other');
    const findings: Finding[] = [
      { id: randomUUID(), scanId: id, scanner: 'fixture', ruleId: 'r1', severity: 'high', title: 'Test finding', file: 'src/index.ts', line: 3, evidence: 'fake***', confidence: 0.85, explanation: 'Explanation', fix: 'Fix' },
      { id: randomUUID(), scanId: id, scanner: 'fixture', ruleId: 'r2', severity: 'info', title: 'Test note', confidence: 1 },
    ];
    await q.addFindings(id, findings);
    expect((await q.getScan(id))?.findings).toEqual(expect.arrayContaining(findings));
    expect((await q.getScan(id))?.findings).toHaveLength(2);
    expect((await q.getScan(other))?.findings).toEqual([]);
    await expect(q.addFindings(other, findings)).rejects.toThrow();
  });
  test('updates persisted status and error', async () => {
    const id = await q.createScan('https://github.com/example/demo');
    await q.setStatus(id, 'running');
    expect((await q.getScan(id))?.scan.status).toBe('running');
    await q.setStatus(id, 'failed', 'Scan interrupted');
    expect((await q.getScan(id))?.scan).toMatchObject({ status: 'failed', error: 'Scan interrupted' });
  });
  test('database rejects invalid confidence and orphan findings', async () => {
    const id = await q.createScan('https://github.com/example/demo');
    const f: Finding = { id: randomUUID(), scanId: id, scanner: 'fixture', ruleId: 'r1', severity: 'low', title: 'Invalid', confidence: 2 };
    await expect(q.addFindings(id, [f])).rejects.toThrow();
    const unknown = randomUUID();
    await expect(q.addFindings(unknown, [{ ...f, scanId: unknown, confidence: 0.5 }])).rejects.toThrow();
    expect((await q.getScan(id))?.findings).toEqual([]);
  });
});

test('only one worker can claim a queued scan', async () => {
  const id = await q.createScan('https://github.com/example/claim');
  const claims = await Promise.all([q.claimScan(id), q.claimScan(id)]);
  expect(claims.sort()).toEqual([false, true]);
  expect((await q.getScan(id))?.scan.status).toBe('running');
  await q.setStatus(id, 'done');
  expect(await q.claimScan(id)).toBe(false);
});

test('updates only explanation and fix for findings in the requested scan atomically', async () => {
 const id=await q.createScan('https://github.com/example/one');
 const other=await q.createScan('https://github.com/example/two');
 const f:Finding={id:randomUUID(),scanId:id,scanner:'secrets',ruleId:'generic-api-key',severity:'critical',title:'Credential',confidence:.9,evidence:'safe***',fix:'Rotate'};
 const foreign={...f,id:randomUUID(),scanId:other};
 await q.addFindings(id,[f]); await q.addFindings(other,[foreign]);
 await expect(q.updateExplanations(id,[{...f,fix:'New fix'},{...foreign,scanId:id,fix:'Must not change'}])).rejects.toThrow();
 expect((await q.getScan(id))?.findings).toEqual([f]);
 expect((await q.getScan(other))?.findings).toEqual([foreign]);
 await q.updateExplanations(id,[{...f,title:'Must not change',evidence:'Must not change',explanation:'AI explanation: Review credential.',fix:'New fix'}]);
 expect((await q.getScan(id))?.findings).toEqual([{...f,explanation:'AI explanation: Review credential.',fix:'New fix'}]);
});
