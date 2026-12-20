import {afterAll,beforeAll,beforeEach,expect,test,vi} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {drizzle} from 'drizzle-orm/pglite';
import {readFile} from 'node:fs/promises';
import {createQueries,type ScanQueries} from '../db/queries.ts';
import {makeBudgetedComplete} from './budget.ts';
import {explainFindings} from './explain.ts';
import type {Finding} from '../types.ts';
let engine:PGlite,q:ScanQueries;
beforeAll(async()=>{engine=new PGlite();await engine.exec(await readFile(new URL('../../migrations/0002_llm.sql',import.meta.url),'utf8'));q=createQueries(drizzle(engine));},30000);
beforeEach(async()=>{await engine.exec('TRUNCATE llm_usage, llm_cache');});
afterAll(async()=>{await engine?.close();});
const sample={explanation:'Friendly explanation',fix:'Verify and rotate if needed'};
test('atomic reservation limits concurrent workers and rolls back daily usage if scan cap is exhausted',async()=>{
 const reservations=await Promise.all(Array.from({length:5},()=>q.reserveLlmTokens('scan-a',10,20,30)));
 expect(reservations.filter(Boolean)).toHaveLength(2);
 expect(await q.reserveLlmTokens('scan-a',10,20,30)).toBe(false);
 expect(await q.reserveLlmTokens('scan-b',10,20,30)).toBe(true);
 expect(await q.reserveLlmTokens('scan-c',1,20,30)).toBe(false);
});
test('same trusted prompt uses persistent cache across scans without consuming additional budget',async()=>{
 const complete=vi.fn(async()=>sample);
 const first=makeBudgetedComplete({scanId:'scan-a',store:q,complete,scanCap:5000,dailyCap:5000});
 expect(await first('Trusted prompt')).toEqual(sample);
 const second=makeBudgetedComplete({scanId:'scan-b',store:q,complete,scanCap:0,dailyCap:0});
 expect(await second('Trusted prompt')).toEqual(sample);
 expect(await second('Different prompt')).toBeUndefined();
 expect(complete).toHaveBeenCalledTimes(1);
});
test('exhausted budget keeps original guidance and never invokes external model',async()=>{
 const complete=vi.fn(async()=>sample);
 const guarded=makeBudgetedComplete({scanId:'scan-a',store:q,complete,scanCap:0,dailyCap:0});
 const f:Finding={id:'id',scanId:'scan-a',scanner:'secrets',ruleId:'generic-api-key',title:'Credential',severity:'critical',confidence:1,explanation:'Static',fix:'Rotate'};
 expect(await explainFindings([f],{scanId:'scan-a',owner:'a',repo:'b',repoDir:'/tmp'},guarded)).toEqual([f]);
 expect(complete).not.toHaveBeenCalled();
});
test('failed provider attempt stays reserved and invalid response is not cached',async()=>{
 const complete=vi.fn(async()=>({explanation:'bad'}));
 const guarded=makeBudgetedComplete({scanId:'scan-a',store:q,complete,scanCap:3000,dailyCap:3000});
 expect(await guarded('Trusted prompt')).toBeUndefined();
 expect(await guarded('Trusted prompt')).toBeUndefined();
 expect(complete).toHaveBeenCalledTimes(1);
});
test('classification uses a separate validated cache but shares the scan and daily budgets',async()=>{
 const decision={verdict:'potential-idor',confidence:.85};
 const complete=vi.fn(async()=>decision);
 const opts={scanId:'scan-a',store:q,scanCap:4000,dailyCap:4000};
 const explain=makeBudgetedComplete({...opts,complete:async()=>sample});
 const classify=makeBudgetedComplete({...opts,complete,kind:'authz'});
 expect(await explain('Same prompt')).toEqual(sample);
 expect(await classify('Same prompt')).toEqual(decision);
 expect(await classify('Same prompt')).toEqual(decision);
 expect(await classify('Other prompt')).toBeUndefined();
 expect(complete).toHaveBeenCalledTimes(1);
});
