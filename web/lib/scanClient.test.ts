import {afterEach,expect,test,vi} from 'vitest';
import {fetchReport} from './scanClient';
const id='cca5f762-c316-4dc9-a5b0-72ca34c9be5f';
afterEach(()=>vi.unstubAllGlobals());
test('expired or unavailable private report is a terminal access failure',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({error:'Scan not found'},{status:404})));
 await expect(fetchReport(id,new AbortController().signal)).rejects.toMatchObject({status:404,retryable:false});
});
test('temporary service failure is retryable',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({error:'Unavailable'},{status:503})));
 await expect(fetchReport(id,new AbortController().signal)).rejects.toMatchObject({status:503,retryable:true});
});
test('unexpected report ID is rejected instead of rendering unrelated report data',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({scan:{id:'some-other-id',status:'done'},findings:[]})));
 await expect(fetchReport(id,new AbortController().signal)).rejects.toMatchObject({retryable:false});
});
