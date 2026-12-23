import {describe,expect,it,vi} from 'vitest';
import {mutateReport} from './reportLifecycle';
const id='a0000000-0000-4000-a000-000000000001';
const findingId='a0000000-0000-4000-a000-000000000002';
function setup(){
 const q={requestOwnedCancellation:vi.fn(async()=>'updated' as const),deleteOwnedReport:vi.fn(async()=>'updated' as const),setOwnedFindingReview:vi.fn(async()=>'updated' as const)};
 return {q,service:vi.fn(()=>q)};
}
function patch(body:unknown){return new Request('http://localhost/api/scans/'+id,{method:'PATCH',body:JSON.stringify(body)});}
describe('report mutations',()=>{
 it('rejects unauthenticated and malformed requests before opening the database',async()=>{
  const {service}=setup();
  expect((await mutateReport(patch({action:'cancel'}),undefined,id,service)).status).toBe(401);
  expect((await mutateReport(patch({action:'review',findingId,reviewStatus:'verified'}),'owner',id,service)).status).toBe(400);
  expect((await mutateReport(patch({action:'cancel',accountId:'other'}),'owner',id,service)).status).toBe(400);
  expect((await mutateReport(patch({action:'cancel'}),'owner','bad',service)).status).toBe(404);
  expect((await mutateReport(patch({action:'cancel',pad:'x'.repeat(1500)}),'owner',id,service)).status).toBe(413);
  expect(service).not.toHaveBeenCalled();
 });
 it('dispatches authenticated review, cancellation and deletion',async()=>{
  const {q,service}=setup();
  expect((await mutateReport(patch({action:'review',findingId,reviewStatus:'resolved'}),'owner',id,service)).status).toBe(200);
  expect(q.setOwnedFindingReview).toHaveBeenCalledWith('owner',id,findingId,'resolved');
  expect((await mutateReport(patch({action:'cancel'}),'owner',id,service)).status).toBe(200);
  expect(q.requestOwnedCancellation).toHaveBeenCalledWith('owner',id);
  const response=await mutateReport(new Request('http://localhost',{method:'DELETE'}),'owner',id,service);
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(q.deleteOwnedReport).toHaveBeenCalledWith('owner',id);
 });
 it('preserves ownership and terminal-state failures',async()=>{
  const {q,service}=setup();
  const denied=vi.spyOn(q,'requestOwnedCancellation') as unknown as ReturnType<typeof vi.fn>;
  denied.mockResolvedValueOnce('not-found').mockResolvedValueOnce('conflict');
  expect((await mutateReport(patch({action:'cancel'}),'owner',id,service)).status).toBe(404);
  expect((await mutateReport(patch({action:'cancel'}),'owner',id,service)).status).toBe(409);
 });
});
