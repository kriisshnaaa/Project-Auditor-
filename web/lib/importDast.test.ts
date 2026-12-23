import {expect,test,vi} from 'vitest';
import {handleDastImport} from './importDast';
const id='cca5f762-c316-4dc9-a5b0-72ca34c9be5f';
const req=(body:unknown)=>new Request('https://auditor.example/api/dast-imports',{method:'POST',body:JSON.stringify(body)});
test('import requires session, explicit attestation, valid ID and quota',async()=>{
 const save=vi.fn(async()=>({status:'created' as const,id})),reserve=vi.fn(async()=>true);
 const body={sourceId:id,report:'{}',confirmed:true};
 expect((await handleDastImport(req(body),undefined,save,reserve)).status).toBe(401);
 expect((await handleDastImport(req({...body,confirmed:false}),'github:1',save,reserve)).status).toBe(400);
 expect((await handleDastImport(req({...body,domain:'other.com'}),'github:1',save,reserve)).status).toBe(400);
 expect((await handleDastImport(req({...body,report:'x'.repeat(6*1024*1024+1)}),'github:1',save,reserve)).status).toBe(413);
 reserve.mockResolvedValueOnce(false);
 expect((await handleDastImport(req(body),'github:1',save,reserve)).status).toBe(429);
 expect(save).not.toHaveBeenCalled();
 expect((await handleDastImport(req(body),'github:1',save,reserve)).status).toBe(201);
 expect(save).toHaveBeenCalledExactlyOnceWith('github:1',id,'{}');
});
test('invalid or foreign reports fail with a generic message',async()=>{
 const body={sourceId:id,report:'{}',confirmed:true};
 expect((await handleDastImport(req(body),'github:1',async()=>({status:'not-found'}),async()=>true)).status).toBe(404);
 expect((await handleDastImport(req(body),'github:1',async()=>({status:'invalid'}),async()=>true)).status).toBe(400);
});
test('configuration format uses the same private bounded envelope without exposing submitted content',async()=>{
 const body={sourceId:id,report:'private content',confirmed:true};
 const save=vi.fn(async()=>({status:'invalid' as const}));
 const response=await handleDastImport(req(body),'github:1',save,async()=>true,'configuration evidence');
 expect(response.status).toBe(400);
 expect(await response.json()).toEqual({error:'Invalid or out-of-scope configuration evidence'});
 expect(response.headers.get('cache-control')).toBe('no-store');
 expect(save).toHaveBeenCalledExactlyOnceWith('github:1',id,'private content');
});
