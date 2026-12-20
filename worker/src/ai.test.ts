import {expect,test,vi} from 'vitest';
import {makeWorkerComplete} from './ai.ts';
const ctx={scanId:'scan',owner:'a',repo:'b',repoDir:'/tmp'};
const store=()=>({reserveLlmTokens:vi.fn(async()=>false),getLlmCached:vi.fn(async()=>undefined),putLlmCached:vi.fn(async()=>{})});
test('requires explicit enable, a configured key, and valid bounded caps',()=>{
 const q=store();
 for(const env of [{GROQ_API_KEY:'synthetic'},{AUDITOR_AI_ENABLED:'1'},{AUDITOR_AI_ENABLED:'1',GROQ_API_KEY:'synthetic',AUDITOR_AI_DAILY_TOKEN_CAP:'9999999'},{AUDITOR_AI_ENABLED:'1',GROQ_API_KEY:'synthetic',AUDITOR_AI_SCAN_TOKEN_CAP:'invalid'}])expect(makeWorkerComplete(q,env)).toBeUndefined();
});
test('enabled worker checks budget before transport and fails closed on exhausted or unavailable state',async()=>{
 const q=store(),request=vi.fn(async()=>Response.json({choices:[]}));
 const factory=makeWorkerComplete(q,{AUDITOR_AI_ENABLED:'1',GROQ_API_KEY:'synthetic',AUDITOR_AI_SCAN_TOKEN_CAP:'2000',AUDITOR_AI_DAILY_TOKEN_CAP:'4000'},request);
 expect(factory).toBeDefined();
 expect(await factory!(ctx)('Trusted prompt')).toBeUndefined();
 expect(q.reserveLlmTokens).toHaveBeenCalledWith('scan',expect.any(Number),2000,4000);
 expect(request).not.toHaveBeenCalled();
 q.reserveLlmTokens.mockRejectedValueOnce(new Error('DB not available'));
 await expect(factory!(ctx)('Trusted prompt')).rejects.toThrow();
 expect(request).not.toHaveBeenCalled();
});
test('registered reviewer uses a per-scan classifier with opt-in and budget checks',async()=>{
 const {makeScanners}=await import('./registry.ts');
 const {fileURLToPath}=await import('node:url');
 const repoDir=fileURLToPath(new URL('../../fixtures/express-no-auth/',import.meta.url));
 const q=store(),request=vi.fn(async()=>Response.json({choices:[{message:{content:'{"verdict":"potential-idor","confidence":0.85}'}}]}));
 const env={AUDITOR_AI_ENABLED:'1',GROQ_API_KEY:'synthetic'};
 const factory=makeWorkerComplete(q,env,request,'authz');
 const scanner=makeScanners(factory).find(s=>s.id==='llm-authz')!;
 expect(await scanner.run({...ctx,repoDir})).toEqual(expect.arrayContaining([expect.objectContaining({severity:'medium'})]));
 expect(request).not.toHaveBeenCalled();
 q.reserveLlmTokens.mockResolvedValueOnce(true);
 expect(await scanner.run({...ctx,repoDir})).toEqual(expect.arrayContaining([expect.objectContaining({severity:'high'})]));
 expect(request).toHaveBeenCalledTimes(1);
});
