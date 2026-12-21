import { CONTRACT_VERSION } from '@auditor/shared';
import { openDatabase } from '@auditor/shared/db';
import { openQueue, SCAN_QUEUE, type ScanJob } from '@auditor/shared/queue';
import {makeSupervisedScan} from './supervisor.ts';

export function workerHealth() {
  return { component: 'worker', contract: CONTRACT_VERSION, status: 'scaffold' } as const;
}

async function startWorker(connectionString: string) {
  const database = openDatabase(connectionString);
  const queue = await openQueue(connectionString, 'worker').catch(async (error: unknown) => {
    await database.close();
    throw error;
  });
  const controller=new AbortController();
  const runScan=makeSupervisedScan(database.queries,{connectionString,signal:controller.signal});
  let stopping:Promise<void>|undefined;
  const stop=()=>stopping??=(async()=>{controller.abort();await queue.stop();await database.close();})();
  try {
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
