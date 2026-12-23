import {afterAll,beforeAll,describe,expect,test} from 'vitest';
import {randomUUID} from 'node:crypto';
import {openDatabase} from './client';
import {openQueue,enqueueScan,SCAN_QUEUE,type ScanJob} from '../queue';
import {Pool} from 'pg';

const connection=process.env.AUDITOR_NATIVE_TEST_DATABASE_URL;
describe.skipIf(!connection)('disposable Compose PostgreSQL integration',()=>{
 let first:ReturnType<typeof openDatabase>,second:ReturnType<typeof openDatabase>;
 let pool:Pool;
 beforeAll(async()=>{
  // This test writes rows. Point only at a freshly initialized disposable Compose database.
  pool=new Pool({connectionString:connection,connectionTimeoutMillis:5000});
  const {rows}=await pool.query("SELECT (SELECT count(*) FROM scans) + (SELECT count(*) FROM llm_usage) + (SELECT count(*) FROM scan_rate_limits) AS count");
  if(rows[0]?.count!=='0')throw new Error('Native integration requires an empty disposable database');
  first=openDatabase(connection!);second=openDatabase(connection!);
 },30000);
 afterAll(async()=>{await Promise.all([first?.close(),second?.close(),pool?.end()]);});
 test('real multi-pool token reservations enforce scan and daily cap',async()=>{
  const a=first.queries,b=second.queries;
  const requests=await Promise.all(Array.from({length:12},(_,i)=>(i%2?a:b).reserveLlmTokens('native-a',10,20,30)));
  expect(requests.filter(Boolean)).toHaveLength(2);
  expect(await a.reserveLlmTokens('native-b',10,20,30)).toBe(true);
  expect(await b.reserveLlmTokens('native-c',1,20,30)).toBe(false);
 });
 test('real native account boundaries, OAuth replay and session revocation',async()=>{
  const a=first.queries,b=second.queries;
  const scan=await a.createScan('https://github.com/example/demo',{accountId:'github:123'});
  expect(await b.getVisibleScan(scan,'github:456')).toBeNull();
  expect(await b.getVisibleScan(scan,'github:123')).toMatchObject({scan:{id:scan}});
  const state='a'.repeat(64),verifier='b'.repeat(64),session='c'.repeat(64);
  await a.saveOAuthFlow(state,verifier);
  expect((await Promise.all([a.consumeOAuthFlow(state,verifier),b.consumeOAuthFlow(state,verifier)])).filter(Boolean)).toHaveLength(1);
  await a.saveSession(session,{accountId:'github:123',name:'Example'});
  expect(await b.getSession(session)).toEqual({accountId:'github:123',name:'Example'});
  await b.revokeSession(session);
  expect(await a.getSession(session)).toBeUndefined();
  await a.putDomainVerification('github:123','example.com','d'.repeat(64));
  expect(await b.getDomainVerification('github:456','example.com')).toBeUndefined();
  expect(await b.getDomainVerification('github:123','example.com')).toMatchObject({tokenHash:'d'.repeat(64)});
 });
 test('native scope persists across pools and revocation invalidates it',async()=>{
  const a=first.queries,b=second.queries;
  const owner='github:321',domain='example.com',hash='e'.repeat(64);
  await a.putDomainVerification(owner,domain,hash);
  const grant=await a.createScopeAuthorization(owner,domain,['/docs'],hash);
  expect(grant).toMatchObject({domain,paths:['/docs']});
  expect(await b.getScopeAuthorization('github:456',grant!.id)).toBeNull();
  expect(await b.getScopeAuthorization(owner,grant!.id)).toMatchObject({domain,paths:['/docs']});
  expect(await b.revokeScopeAuthorization(owner,grant!.id)).toBe(true);
  expect(await a.getScopeAuthorization(owner,grant!.id)).toBeNull();
 });
 test('native website report commit is owner-only and revoked scope cannot write',async()=>{
  const a=first.queries,b=second.queries;
  const owner='github:322',domain='example.com',hash='f'.repeat(64);
  await a.putDomainVerification(owner,domain,hash);
  const grant=(await a.createScopeAuthorization(owner,domain,['/'],hash))!;
  const issues=[{ruleId:'live.missing-csp',title:'Synthetic header finding',severity:'low' as const,confidence:1}];
  expect(await b.saveSiteReview('github:456',grant.id,domain,hash,issues)).toBeNull();
  const id=(await a.saveSiteReview(owner,grant.id,domain,hash,issues))!;
  expect(await b.getOwnedScan(id,owner)).toMatchObject({scan:{kind:'site',status:'done'},findings:issues});
  expect(await b.getOwnedScan(id,'github:456')).toBeNull();
  await b.revokeScopeAuthorization(owner,grant.id);
  expect(await a.saveSiteReview(owner,grant.id,domain,hash,issues)).toBeNull();
 });
 test('native sign-in cap and account-wide revocations work across database pools',async()=>{
  const a=first.queries,b=second.queries;
  const attempts=await Promise.all(Array.from({length:121},(_,i)=>(i%2?a:b).consumeOAuthStartQuota()));
  expect(attempts.filter(Boolean)).toHaveLength(120);
  expect(await b.consumeOAuthStartQuota()).toBe(false);
  const owner='github:941011',other='github:941012',domain='example.com',hash='9'.repeat(64);
  await a.putDomainVerification(owner,domain,hash);
  await b.putDomainVerification(other,domain,hash);
  const grant=await a.createScopeAuthorization(owner,domain,['/'],hash);
  const foreign=await b.createScopeAuthorization(other,domain,['/'],hash);
  expect(grant).not.toBeNull();expect(foreign).not.toBeNull();
  await a.revokeAllWebsiteAccess(owner);
  expect(await b.getScopeAuthorization(owner,grant!.id)).toBeNull();
  expect(await b.getScopeAuthorization(other,foreign!.id)).not.toBeNull();
  const ownerToken='7'.repeat(64),foreignToken='8'.repeat(64);
  await a.saveSession(ownerToken,{accountId:owner,name:'Owner'});
  await b.saveSession(foreignToken,{accountId:other,name:'Other'});
  await b.revokeAccountSessions(owner);
  expect(await a.getSession(ownerToken)).toBeUndefined();
  expect(await a.getSession(foreignToken)).toMatchObject({accountId:other});
 });
 test('native scan quotas are shared across pools and concurrent attempts',async()=>{
  const requests=await Promise.all(Array.from({length:12},(_,i)=>(i%2?first:second).queries.consumeScanQuota('anon:native')));
  expect(requests.filter(Boolean)).toHaveLength(5);
  expect(await second.queries.consumeScanQuota('anon:native')).toBe(false);
 });
 test('native recovery is atomic across workers and guards terminal report writes',async()=>{
  const a=first.queries,b=second.queries;
  const stale=await a.createScan('https://github.com/example/stale');
  const fresh=await a.createScan('https://github.com/example/fresh');
  await a.claimScan(stale);await a.claimScan(fresh);
  const row={id:randomUUID(),scanId:stale,scanner:'fixture',ruleId:'fixture',severity:'info' as const,title:'Synthetic finding',confidence:1};
  await a.addRunningRepoFindings(stale,[row]);
  await pool.query("UPDATE scans SET updated_at=now()-interval '11 minutes' WHERE id=$1",[stale]);
  const counts=await Promise.all([a.recoverExpiredRepoScans(),b.recoverExpiredRepoScans()]);
  expect(counts.reduce((x,y)=>x+y,0)).toBe(1);
  expect(await b.finishRunningRepoScan(stale,'done')).toBe(false);
  await expect(b.addRunningRepoFindings(stale,[{...row,id:randomUUID()}])).rejects.toThrow('Scan is no longer running');
  await expect(b.updateRunningRepoExplanations(stale,[{...row,explanation:'late'}])).rejects.toThrow('Scan is no longer running');
  expect(await a.getScan(stale)).toMatchObject({scan:{status:'failed'},findings:[row]});
  expect(await b.finishRunningRepoScan(fresh,'done')).toBe(true);
 });
 test('native report lifecycle is durable across pools and blocks late completion',async()=>{
  const a=first.queries,b=second.queries,owner='github:lifecycle';
  const id=await a.createScan('https://github.com/example/lifecycle',{accountId:owner});
  expect(await a.claimScan(id)).toBe(true);
  const finding={id:randomUUID(),scanId:id,scanner:'fixture',ruleId:'fixture',severity:'info' as const,title:'Synthetic review item',confidence:1};
  await a.addRunningRepoFindings(id,[finding]);
  expect(await b.requestOwnedCancellation('github:other',id)).toBe('not-found');
  expect(await b.setOwnedFindingReview(owner,id,finding.id,'resolved')).toBe('conflict');
  expect(await b.requestOwnedCancellation(owner,id)).toBe('updated');
  expect(await a.isRepoCancellationRequested(id)).toBe(true);
  await expect(a.addRunningRepoFindings(id,[{...finding,id:randomUUID()}])).rejects.toThrow('Scan is no longer running');
  expect(await a.finishRunningRepoScan(id,'done')).toBe(true);
  expect(await b.getOwnedScan(id,owner)).toMatchObject({scan:{status:'failed',cancelRequested:true,error:'Cancelled by owner'}});
  expect(await b.setOwnedFindingReview(owner,id,finding.id,'resolved')).toBe('updated');
  expect(await a.getOwnedScan(id,owner)).toMatchObject({findings:[{...finding,reviewStatus:'resolved'}]});
  expect(await b.deleteOwnedReport('github:other',id)).toBe('not-found');
  expect(await b.deleteOwnedReport(owner,id)).toBe('updated');
  expect(await a.getScan(id)).toBeNull();
  const remaining=await pool.query('SELECT id FROM findings WHERE scan_id=$1',[id]);
  expect(remaining.rowCount).toBe(0);
 });
 test('transactional queue submission and native worker claim round trip',async()=>{
  const producer=await openQueue(connection!,'producer');
  try{
   const worker=await openQueue(connection!,'worker');
   try{
    const id=await first.createQueuedScan('https://github.com/example/demo',(id,tx)=>enqueueScan(producer,id,tx),'github:123');
    let settled:()=>void=()=>{},reject:(error:unknown)=>void=()=>{};
    const processed=new Promise<void>((resolve,rejectPromise)=>{settled=resolve;reject=rejectPromise;});
    const timer=setTimeout(()=>reject(new Error('Queue test timed out')),12000);
    try{
     await worker.work<ScanJob>(SCAN_QUEUE,{pollingIntervalSeconds:1},async jobs=>{
      try{
       for(const job of jobs){
        expect(job.data.scanId).toBe(id);
        expect(await second.queries.claimScan(id)).toBe(true);
        await second.queries.addFindings(id,[{id:randomUUID(),scanId:id,scanner:'fixture',ruleId:'fixture',severity:'info',title:'Synthetic finding',confidence:1}]);
        await second.queries.setStatus(id,'done');
       }
       settled();
      }catch(error){reject(error);throw error;}
     });
     await processed;
     expect(await first.queries.getVisibleScan(id,'github:123')).toMatchObject({scan:{status:'done'},findings:[{title:'Synthetic finding'}]});
    }finally{clearTimeout(timer);}
   }finally{await worker.stop();}
  }finally{await producer.stop();}
 },30000);
});
