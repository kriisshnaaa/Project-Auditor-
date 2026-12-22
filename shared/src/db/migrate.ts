import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { Client } from 'pg';

type Migration = { name: string; digest: string; sql: string };
type LedgerRow = { name: string; digest: string };
type MigrationConnection = {
  exec(sql: string): Promise<unknown>;
  query(sql: string, values?: string[]): Promise<{ rows: LedgerRow[] }>;
};

export async function loadMigrations(directory = new URL('../../migrations/', import.meta.url)): Promise<Migration[]> {
  const names = (await readdir(directory)).filter(name => name.endsWith('.sql')).sort();
  if (!names.length || names.some((name, index) => !new RegExp('^' + String(index + 1).padStart(4, '0') + '_[a-z0-9_]+\\.sql$').test(name))) {
    throw new Error('Invalid migration sequence');
  }
  return Promise.all(names.map(async name => {
    const raw = await readFile(new URL(name, directory), 'utf8');
    // Existing migrations may include an outer transaction; the runner owns it.
    const sql = raw.trim().replace(/^BEGIN;\s*/i, '').replace(/\s*COMMIT;$/i, '');
    return { name, digest: createHash('sha256').update(raw).digest('hex'), sql };
  }));
}

/** For a new dedicated database or one previously initialized by this runner. */
export async function applyMigrations(connection: MigrationConnection, migrations: Migration[]) {
  await connection.exec('BEGIN');
  try {
    await connection.exec("SET LOCAL lock_timeout = '15s'; SET LOCAL statement_timeout = '60s'; SELECT pg_advisory_xact_lock(713625, 1)");
    await connection.exec('CREATE TABLE IF NOT EXISTS auditor_schema_migrations (name text PRIMARY KEY, digest text NOT NULL)');
    const { rows } = await connection.query('SELECT name, digest FROM auditor_schema_migrations ORDER BY name');
    if (rows.length > migrations.length || rows.some((row, i) => row.name !== migrations[i]?.name || row.digest !== migrations[i]?.digest)) {
      throw new Error('Migration history does not match this release');
    }
    for (const migration of migrations.slice(rows.length)) {
      await connection.exec(migration.sql);
      await connection.query('INSERT INTO auditor_schema_migrations (name,digest) VALUES ($1,$2)', [migration.name, migration.digest]);
    }
    await connection.exec('COMMIT');
    return migrations.length - rows.length;
  } catch (error) {
    await connection.exec('ROLLBACK').catch(() => undefined);
    throw error;
  }
}

if (import.meta.main) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is required');
    process.exitCode = 1;
  } else {
    const client = new Client({ connectionString: url, connectionTimeoutMillis: 5000 });
    try {
      await client.connect();
      const applied = await applyMigrations({
        exec: sql => client.query(sql),
        query: (sql, values) => client.query<LedgerRow>(sql, values),
      }, await loadMigrations());
      console.log(`Database migration succeeded: ${applied} new migration(s).`);
    } catch {
      // Never print connection strings, SQL values or credential-bearing errors.
      console.error('Database migration failed; check connectivity, schema history and database permissions.');
      process.exitCode = 1;
    } finally {
      await client.end();
    }
  }
}
