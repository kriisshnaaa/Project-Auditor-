import type {ScanQueries} from '@auditor/shared/db';
import {SCAN_QUEUE} from '@auditor/shared/queue';

type Queries=Pick<ScanQueries,'recoverExpiredRepoScans'|'listStaleQueuedRepoScans'|'failQueuedRepoScan'>;
type Queue={getJobById(name:string,id:string):Promise<{state:string}|null|undefined>};

export async function recoverRepositoryJobs(q:Queries,queue:Queue):Promise<number>{
 let recovered=await q.recoverExpiredRepoScans();
 for(const id of await q.listStaleQueuedRepoScans()){
  const job=await queue.getJobById(SCAN_QUEUE,id);
  if(!job||['failed','completed','cancelled'].includes(job.state)){
   if(await q.failQueuedRepoScan(id))recovered++;
  }
 }
 return recovered;
}
