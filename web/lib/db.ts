import { openDatabase } from '@auditor/shared/db';

let database: ReturnType<typeof openDatabase> | undefined;
export function getQueries() {
  database ??= openDatabase(process.env.DATABASE_URL ?? '');
  return database.queries;
}
