import {makeDomainVerifier} from '@auditor/shared/verify';
import { openDatabase } from '@auditor/shared/db';
import { enqueueScan, openQueue } from '@auditor/shared/queue';

let database: ReturnType<typeof openDatabase> | undefined;
let queue: ReturnType<typeof openQueue> | undefined;
function getDatabase() {
  database ??= openDatabase(process.env.DATABASE_URL ?? '');
  return database;
}
export function getScan(id: string) { return getDatabase().queries.getScan(id); }
export async function createQueuedScan(url: string) {
  const connection = process.env.DATABASE_URL ?? '';
  const database = getDatabase();
  queue ??= openQueue(connection, 'producer').catch((error: unknown) => {
    queue = undefined;
    throw error;
  });
  const boss = await queue;
  return database.createQueuedScan(url, (id, tx) => enqueueScan(boss, id, tx));
}

export function getDomainVerifier(){return makeDomainVerifier(getDatabase().queries);}
