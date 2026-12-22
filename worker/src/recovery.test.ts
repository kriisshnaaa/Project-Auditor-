import {expect,test,vi} from 'vitest';
import {recoverRepositoryJobs} from './recovery';
test('stale queued rows with missing or terminal jobs fail; live queue jobs remain',async()=>{
 const q={recoverExpiredRepoScans:vi.fn(async()=>2),listStaleQueuedRepoScans:vi.fn(async()=>['missing','failed','active','created','completed','cancelled','retry']),failQueuedRepoScan:vi.fn(async()=>true)};
 const queue={getJobById:vi.fn(async(_name:string,id:string)=>id==='missing'?null:{state:id})};
 expect(await recoverRepositoryJobs(q,queue)).toBe(6);
 expect(q.failQueuedRepoScan.mock.calls).toEqual([['missing'],['failed'],['completed'],['cancelled']]);
});
test('queue lookup failure is not treated as a missing job',async()=>{
 const q={recoverExpiredRepoScans:vi.fn(async()=>0),listStaleQueuedRepoScans:vi.fn(async()=>['job']),failQueuedRepoScan:vi.fn(async()=>true)};
 const queue={getJobById:vi.fn(async()=>{throw new Error('offline');})};
 await expect(recoverRepositoryJobs(q,queue)).rejects.toThrow('offline');
 expect(q.failQueuedRepoScan).not.toHaveBeenCalled();
});
