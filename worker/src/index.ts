import { CONTRACT_VERSION } from '@auditor/shared';
import { openDatabase } from '@auditor/shared/db';
import { openQueue, SCAN_QUEUE, type ScanJob } from '@auditor/shared/queue';
import {verifyOfflineTools} from '@auditor/shared/scanners/offlineTool';
import {prepareWorkspaceRoot,cleanupAbandonedWorkspaces} from './workspace.ts';
import {recoverRepositoryJobs} from './recovery.ts';
import {makeSupervisedScan} from './supervisor.ts';

export function workerHealth() {
  return { component: 'worker', contract: CONTRACT_VERSION, status: 'scaffold' } as const;
}

async function startWorker(connectionString: string) {
  await verifyOfflineTools();
  const root=await prepareWorkspaceRoot();
  const database = openDatabase(connectionString);
  const queue = await openQueue(connectionString, 'worker').catch(async (error: unknown) => {
    await database.close();
    throw error;
  });
  const controller=new AbortController();
  const runScan=makeSupervisedScan(database.queries,{connectionString,signal:controller.signal,root});
  let stopping:Promise<void>|undefined,recovery:Promise<void>|undefined,timer:ReturnType<typeof setInterval>|undefined;
  const recover=async()=>{
    await recoverRepositoryJobs(database.queries,queue);
    await cleanupAbandonedWorkspaces(root);
  };
  const tick=()=>{
    if(recovery)return;
    recovery=recover().then(()=>undefined).catch(()=>{console.error('Scan recovery failed');}).finally(()=>{recovery=undefined;});
  };
  const stop=()=>stopping??=(async()=>{controller.abort();clearInterval(timer);await recovery;try{await queue.stop();}finally{await database.close();}})();
  try {
    await recover();
    timer=setInterval(tick,60_000);
    await queue.work<ScanJob>(SCAN_QUEUE, { pollingIntervalSeconds: 1 }, async (jobs) => {
      for (const job of jobs) await runScan(job.data.scanId);
    });
    console.log('Scan worker ready');
    process.once('SIGINT', () => { void stop(); });
    process.once('SIGTERM', () => { void stop(); });
  } catch (error) {
    await stop();
    throw error;
  }
}

if (import.meta.url === new URL(process.argv[1] ?? '', 'file:').href) {
  if (!process.env.DATABASE_URL) console.log(workerHealth());
  else startWorker(process.env.DATABASE_URL).catch(() => { console.error('Unable to start scan worker'); process.exitCode = 1; });
}
