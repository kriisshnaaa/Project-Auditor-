import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { createQueries } from './queries.ts';

/** Own a small connection pool per long-lived application process. */
export function openDatabase(connectionString: string) {
  if (!connectionString) throw new Error('DATABASE_URL is required');
  const pool = new Pool({ connectionString, max: 5, connectionTimeoutMillis: 5000 });
  return { queries: createQueries(drizzle(pool)), close: () => pool.end() };
}
