import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createQueries, type ScanQueries } from './queries';
import { openDatabase } from './client';
import { Pool } from 'pg';
import type { Finding } from '../types';

const legacyId='20000000-0000-4000-8000-000000000001';
let q: ScanQueries;
let close: () => Promise<void>;
let ageScan:(id:string)=>Promise<void>;
beforeAll(async () => {
  const initial = await readFile(new URL('../../migrations/0001_scans.sql', import.meta.url), 'utf8');
  const legacyInsert="INSERT INTO scans (id,repo_url) VALUES ('"+legacyId+"','https://github.com/example/legacy');";
  const migration = initial + "\n" + legacyInsert + "\n" + await readFile(new URL('../../migrations/0004_scan_ownership.sql', import.meta.url), 'utf8') + '\n' + await readFile(new URL('../../migrations/0005_auth.sql', import.meta.url), 'utf8') + '\n' + await readFile(new URL('../../migrations/0006_rate_limits.sql', import.meta.url), 'utf8') + '\n' + await readFile(new URL('../../migrations/0008_report_lifecycle.sql', import.meta.url), 'utf8');
  const testUrl = process.env.AUDITOR_TEST_DATABASE_URL;
  if (testUrl) {
    // Use only a disposable, empty test database. Migration refuses preexisting tables.
    const pool = new Pool({ connectionString: testUrl });
    try { await pool.query(migration); } finally { await pool.end(); }
    const database = openDatabase(testUrl);
    q = database.queries;
    ageScan=async id=>{const admin=new Pool({connectionString:testUrl});try{await admin.query("UPDATE scans SET updated_at=now()-interval '20 minutes' WHERE id=$1",[id]);}finally{await admin.end();}};
    close = database.close;
  } else {
    const engine = new PGlite();
    await engine.exec(migration);
    q = createQueries(drizzle(engine));
    ageScan=async id=>{await engine.query("UPDATE scans SET updated_at=now()-interval '20 minutes' WHERE id=$1",[id]);};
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

test('owned and anonymous reports are isolated; internal account IDs never appear in report DTOs',async()=>{
 const publicId=await q.createScan('https://github.com/example/public');
 const owned=await q.createScan('https://github.com/example/owned',{accountId:'github:123'});
 const site=await q.createScan('https://example.com',{accountId:'github:123',kind:'site'});
 const other=await q.createScan('https://github.com/example/other',{accountId:'github:456'});
 const row:Finding={id:randomUUID(),scanId:site,scanner:'live',ruleId:'live.test',severity:'low',title:'Private finding',confidence:.7};
 await q.addFindings(site,[row]);
 expect(await q.getVisibleScan(publicId)).toMatchObject({scan:{id:publicId}});
 expect(await q.getVisibleScan(owned)).toBeNull();
 expect(await q.getVisibleScan(owned,'github:456')).toBeNull();
 expect(await q.getVisibleScan(site,'github:456')).toBeNull();
 expect(await q.getVisibleScan(site)).toBeNull();
 expect(await q.getVisibleScan(other,'github:123')).toBeNull();
 expect(await q.getVisibleScan(site,'github:123')).toEqual({scan:{id:site,kind:'site',repoUrl:'https://example.com',status:'queued',error:null,createdAt:expect.any(String),updatedAt:expect.any(String)},findings:[row]});
 expect((await q.listOwnedScans('github:123')).map(scan=>scan.id).sort()).toEqual([owned,site].sort());
 expect((await q.listOwnedScans('github:456')).map(scan=>scan.id)).toEqual([other]);
 expect(await q.listOwnedScans('')).toEqual([]);
});

test('database rejects ownerless site scans and invalid account IDs; repo worker cannot claim a site job',async()=>{
 await expect(q.createScan('https://example.com',{kind:'site'})).rejects.toThrow();
 await expect(q.createScan('https://github.com/example/demo',{accountId:'bad identity'})).rejects.toThrow();
 const site=await q.createScan('https://example.com',{kind:'site',accountId:'github:789'});
 expect(await q.claimScan(site)).toBe(false);
 expect((await q.getScan(site))?.scan.status).toBe('queued');
 const repo=await q.createScan('https://github.com/example/demo',{accountId:'github:789'});
 expect(await q.claimScan(repo)).toBe(true);
});

test('migration preserves existing unowned repository reports',async()=>{
 expect(await q.getVisibleScan(legacyId)).toMatchObject({scan:{id:legacyId,repoUrl:'https://github.com/example/legacy',status:'queued'},findings:[]});
 expect(await q.listOwnedScans('github:123')).not.toEqual(expect.arrayContaining([expect.objectContaining({id:legacyId})]));
});

test('OAuth challenges are browser-bound and atomically single-use; session revocation isolates accounts',async()=>{
 const state='a'.repeat(64),verifier='b'.repeat(64),session='c'.repeat(64),other='d'.repeat(64);
 await q.saveOAuthFlow(state,verifier);
 expect(await q.consumeOAuthFlow(state,other)).toBe(false);
 expect((await Promise.all([q.consumeOAuthFlow(state,verifier),q.consumeOAuthFlow(state,verifier)])).sort()).toEqual([false,true]);
 await q.saveSession(session,{accountId:'github:123',name:'Alice'});
 await q.saveSession(other,{accountId:'github:456',name:'Bob'});
 expect(await q.getSession(session)).toEqual({accountId:'github:123',name:'Alice'});
 await q.revokeSession(session);
 expect(await q.getSession(session)).toBeUndefined();
 expect(await q.getSession(other)).toEqual({accountId:'github:456',name:'Bob'});
});


test('expired running repository jobs recover once and late completion cannot overwrite failure',async()=>{
 const stale=await q.createScan('https://github.com/example/stale');
 const fresh=await q.createScan('https://github.com/example/fresh');
 const site=await q.createScan('https://example.com',{kind:'site',accountId:'github:123'});
 await q.claimScan(stale);await q.claimScan(fresh);await q.setStatus(site,'running');
 await ageScan(stale);await ageScan(site);
 expect(await q.recoverExpiredRepoScans()).toBe(1);
 expect(await q.recoverExpiredRepoScans()).toBe(0);
 expect(await q.finishRunningRepoScan(stale,'done')).toBe(false);
 expect((await q.getScan(stale))?.scan).toMatchObject({status:'failed',error:'Scan interrupted or deadline exceeded'});
 expect((await q.getScan(fresh))?.scan.status).toBe('running');
 expect((await q.getScan(site))?.scan.status).toBe('running');
 expect(await q.finishRunningRepoScan(fresh,'done')).toBe(true);
});
test('reconciled queued jobs fail atomically only while queued',async()=>{
 const stale=await q.createScan('https://github.com/example/queued');
 await ageScan(stale);
 expect(await q.listStaleQueuedRepoScans()).toContain(stale);
 expect(await q.failQueuedRepoScan(stale)).toBe(true);
 expect(await q.failQueuedRepoScan(stale)).toBe(false);
 const fresh=await q.createScan('https://github.com/example/fresh');
 await q.claimScan(fresh);
 expect(await q.failQueuedRepoScan(fresh)).toBe(false);
});
test('late scanner writes cannot modify recovered terminal reports',async()=>{
 const id=await q.createScan('https://github.com/example/stale');
 await q.claimScan(id);
 const row:Finding={id:randomUUID(),scanId:id,scanner:'fixture',ruleId:'fixture',severity:'info',title:'Synthetic finding',confidence:1};
 await q.addRunningRepoFindings(id,[row]);
 await ageScan(id);
 await q.recoverExpiredRepoScans();
 await expect(q.addRunningRepoFindings(id,[{...row,id:randomUUID()}])).rejects.toThrow('Scan is no longer running');
 await expect(q.updateRunningRepoExplanations(id,[{...row,explanation:'Late result'}])).rejects.toThrow('Scan is no longer running');
 expect((await q.getScan(id))?.findings).toEqual([row]);
});

test('strict owner-only reports never expose legacy anonymous scans',async()=>{
 const anonymous=await q.createScan('https://github.com/example/demo');
 const owned=await q.createScan('https://github.com/example/demo',{accountId:'github:901'});
 expect(await q.getOwnedScan(anonymous,'github:901')).toBeNull();
 expect(await q.getOwnedScan(owned,'github:902')).toBeNull();
 expect(await q.getOwnedScan(owned,'github:901')).toMatchObject({scan:{id:owned}});
});

test('owner report lifecycle: review annotations are separate, terminal-only and private',async()=>{
 const owner='github:review-owner',id=await q.createScan('https://github.com/example/review',{accountId:owner});
 const finding:Finding={id:randomUUID(),scanId:id,scanner:'fixture',ruleId:'rule',severity:'low',title:'Fixture review',confidence:1};
 const marker:Finding={...finding,id:randomUUID(),ruleId:'site-evidence.imported'};
 await q.addFindings(id,[finding,marker]);
 expect(await q.setOwnedFindingReview(owner,id,finding.id,'resolved')).toBe('conflict');
 await q.setStatus(id,'done');
 expect(await q.setOwnedFindingReview('github:other',id,finding.id,'resolved')).toBe('not-found');
 expect(await q.setOwnedFindingReview(owner,id,marker.id,'resolved')).toBe('not-found');
 expect(await q.setOwnedFindingReview(owner,id,finding.id,'false-positive')).toBe('updated');
 expect((await q.getOwnedScan(id,owner))?.findings).toEqual(expect.arrayContaining([{...finding,reviewStatus:'false-positive'}]));
 expect(await q.setOwnedFindingReview(owner,id,finding.id,'open')).toBe('updated');
 expect((await q.getOwnedScan(id,owner))?.findings).toEqual(expect.arrayContaining([finding]));
 expect(await q.deleteOwnedReport('github:other',id)).toBe('not-found');
 expect(await q.deleteOwnedReport(owner,id)).toBe('updated');
 expect(await q.getScan(id)).toBeNull();
});
test('owner cancellation cannot be bypassed by a later claim or late running write',async()=>{
 const owner='github:cancel-owner';
 const queued=await q.createScan('https://github.com/example/queued',{accountId:owner});
 expect(await q.deleteOwnedReport(owner,queued)).toBe('conflict');
 expect(await q.requestOwnedCancellation('github:other',queued)).toBe('not-found');
 expect(await q.requestOwnedCancellation(owner,queued)).toBe('updated');
 expect(await q.claimScan(queued)).toBe(false);
 expect((await q.getOwnedScan(queued,owner))?.scan).toMatchObject({status:'failed',error:'Cancelled by owner'});
 const running=await q.createScan('https://github.com/example/running',{accountId:owner});
 expect(await q.claimScan(running)).toBe(true);
 expect(await q.requestOwnedCancellation(owner,running)).toBe('updated');
 expect(await q.isRepoCancellationRequested(running)).toBe(true);
 expect(await q.deleteOwnedReport(owner,running)).toBe('conflict');
 await expect(q.addRunningRepoFindings(running,[{id:randomUUID(),scanId:running,scanner:'fixture',ruleId:'late',severity:'info',title:'Late write',confidence:1}])).rejects.toThrow();
 expect(await q.finishRunningRepoScan(running,'done')).toBe(true);
 expect((await q.getOwnedScan(running,owner))?.scan).toMatchObject({status:'failed',error:'Cancelled by owner'});
 expect(await q.deleteOwnedReport(owner,running)).toBe('updated');
});

test('OAuth initiation is capped independently of report submission quotas',async()=>{
 const allowed=await Promise.all(Array.from({length:121},()=>q.consumeOAuthStartQuota()));
 expect(allowed.filter(Boolean)).toHaveLength(120);
 expect(await q.consumeOAuthStartQuota()).toBe(false);
 expect(await q.consumeScanQuota('account:oauth-quota-fixture')).toBe(true);
});
test('account session revocation preserves other accounts',async()=>{
 const owner='github:941001',other='github:941002';
 const [first,second,foreign]=['a','b','c'].map(c=>c.repeat(64));
 await q.saveSession(first!,{accountId:owner,name:'Owner'});
 await q.saveSession(second!,{accountId:owner,name:'Owner'});
 await q.saveSession(foreign!,{accountId:other,name:'Other'});
 await q.revokeAccountSessions(owner);
 expect(await q.getSession(first!)).toBeUndefined();
 expect(await q.getSession(second!)).toBeUndefined();
 expect(await q.getSession(foreign!)).toEqual({accountId:other,name:'Other'});
});
