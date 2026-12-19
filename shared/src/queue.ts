import { PgBoss, type Db as IDatabase } from 'pg-boss';

export const SCAN_QUEUE = 'repository-scan';
export interface ScanJob { scanId: string }

export async function openQueue(connectionString: string, role: 'producer' | 'worker') {
  const boss = new PgBoss({ connectionString, supervise: role === 'worker', schedule: false });
  boss.on('error', () => console.error('Scan queue encountered a database error'));
  try {
    await boss.start();
    await boss.createQueue(SCAN_QUEUE, { retryLimit: 0, expireInSeconds: 300 });
    return boss;
  } catch (error) {
    await boss.stop().catch(() => undefined);
    throw error;
  }
}

export async function enqueueScan(boss: PgBoss, id: string, tx: IDatabase) {
  const jobId = await boss.send(SCAN_QUEUE, { scanId: id }, { id, db: tx });
  if (!jobId) throw new Error('Scan job was not enqueued');
}
