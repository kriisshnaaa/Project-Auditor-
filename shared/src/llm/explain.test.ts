import { expect, test, vi } from 'vitest';
import { explainFindings } from './explain.ts';
import type { Finding } from '../types.ts';
const ctx = {scanId:'scan',owner:'private-owner',repo:'private-repo',repoDir:'/private/root'};
const finding = (id:string,severity:Finding['severity']='medium'):Finding => ({id,scanId:'scan',scanner:'secrets',ruleId:'generic-api-key',severity,title:'Potential credential',confidence:.9,explanation:'Static explanation.',fix:'Static fix.'});
test('enriches only the top 20 findings in severity order without changing IDs or mutating input',async()=>{
 const rows=[...Array.from({length:20},(_,i)=>finding(String(i))),finding('critical','critical')];
 const complete=vi.fn(async()=>({explanation:'Plain explanation.',fix:'Safe suggestion.'}));
 const output=await explainFindings(rows,ctx,complete);
 expect(complete).toHaveBeenCalledTimes(20);
 expect(output.map(r=>r.id)).toEqual(rows.map(r=>r.id));
 expect(output[20]!.explanation).toContain('Plain explanation.');
 expect(output[19]).toEqual(rows[19]);
 expect(rows[20]!.explanation).toBe('Static explanation.');
 expect(output[20]!.fix).toContain('Static fix.');
});
test('does not send raw finding fields, source paths, or repository metadata',async()=>{
 const secret='unredacted-private-fixture-value';
 const row={...finding('one'),ruleId:secret,title:secret,file:secret,evidence:secret,explanation:secret,fix:secret};
 const complete=vi.fn(async()=>({explanation:'Rotate the credential.',fix:'Use environment variables.'}));
 await explainFindings([row],ctx,complete);
 expect(complete).toHaveBeenCalledTimes(1);
 const sent=JSON.stringify(complete.mock.calls);
 for(const value of [secret,ctx.owner,ctx.repo,ctx.repoDir])expect(sent).not.toContain(value);
});
test('retains the static finding if a provider throws or returns an invalid response',async()=>{
 const row=finding('one');
 for(const complete of [async()=>{throw new Error('timeout');},async()=>({explanation:'',fix:123}),async()=>({explanation:'x'.repeat(2001),fix:'ok'})]){
  expect(await explainFindings([row],ctx,complete)).toEqual([row]);
 }
 expect(await explainFindings([row],ctx)).toEqual([row]);
});
test('supplies useful static text if a finding lacks an explanation or fix',async()=>{
 const row={...finding('one'),explanation:undefined,fix:undefined};
 const [output]=await explainFindings([row],ctx);
 expect(output!.explanation).toMatch(/credential/i);
 expect(output!.fix).toMatch(/rotate|revoke/i);
});
