import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { createQueries } from './queries.ts';
import type { Db as IDatabase } from 'pg-boss';

export type { ScanQueries } from './queries.ts';

/** Own a small connection pool per long-lived application process. */
export function openDatabase(connectionString: string) {
  if (!connectionString) throw new Error('DATABASE_URL is required');
  const pool = new Pool({ connectionString, max: 5, connectionTimeoutMillis: 5000 });
  return {
    queries: createQueries(drizzle(pool)),
    async createQueuedScan(repoUrl: string, enqueue: (id: string, tx: IDatabase) => Promise<void>, accountId?:string) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const id = await createQueries(drizzle(client)).createScan(repoUrl,{accountId});
        await enqueue(id, { executeSql: (text, values) => client.query(text, values) });
        await client.query('COMMIT');
        return id;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally { client.release(); }
    },
    close: () => pool.end(),
  };
}
