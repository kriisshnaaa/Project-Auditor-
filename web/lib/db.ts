import { openDatabase } from '@auditor/shared/db';
import { enqueueScan, openQueue } from '@auditor/shared/queue';

let database: ReturnType<typeof openDatabase> | undefined;
let queue: ReturnType<typeof openQueue> | undefined;
export async function createQueuedScan(url: string) {
  const connection = process.env.DATABASE_URL ?? '';
  database ??= openDatabase(connection);
  queue ??= openQueue(connection, 'producer').catch((error: unknown) => {
    queue = undefined;
    throw error;
  });
  const boss = await queue;
  return database.createQueuedScan(url, (id, tx) => enqueueScan(boss, id, tx));
}
