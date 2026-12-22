import { afterEach, beforeEach, expect, test } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { applyMigrations, loadMigrations } from './migrate';

let db: PGlite;
beforeEach(async () => { db = new PGlite(); await db.waitReady; }, 60000);
afterEach(async () => { await db.close(); }, 30000);
function connection() {
  return {
    exec: (sql: string) => db.exec(sql),
    query: (sql: string, values?: string[]) => db.query<{ name: string; digest: string }>(sql, values),
  };
}
test('initializes the actual schema and safely repeats or upgrades', async () => {
  const migrations = await loadMigrations();
  expect(await applyMigrations(connection(), migrations.slice(0, 5))).toBe(5);
  await db.exec("INSERT INTO scans (repo_url) VALUES ('https://github.com/example/demo')");
  expect(await applyMigrations(connection(), migrations)).toBe(migrations.length - 5);
  expect(await applyMigrations(connection(), migrations)).toBe(0);
  expect((await db.query('SELECT repo_url FROM scans')).rows).toEqual([{repo_url:'https://github.com/example/demo'}]);
  expect((await db.query('SELECT * FROM scope_authorizations')).rows).toEqual([]);
}, 30000);
test('rejects altered or newer migration history without changing it', async () => {
  const migrations = await loadMigrations();
  await applyMigrations(connection(), migrations);
  await expect(applyMigrations(connection(), [{...migrations[0]!, digest:'different'}, ...migrations.slice(1)])).rejects.toThrow('history');
  await expect(applyMigrations(connection(), migrations.slice(0,-1))).rejects.toThrow('history');
  expect(await applyMigrations(connection(), migrations)).toBe(0);
}, 30000);
test('rolls back a failed migration and does not mark it applied', async () => {
  const migrations = await loadMigrations();
  await expect(applyMigrations(connection(), [...migrations, { name:'0008_bad.sql', digest:'bad', sql:'CREATE TABLE temporary_probe(id int); SELECT missing_column FROM temporary_probe;' }])).rejects.toThrow();
  expect((await db.query("SELECT to_regclass('public.scans') AS name")).rows).toEqual([{name:null}]);
  expect(await applyMigrations(connection(), migrations)).toBe(migrations.length);
}, 30000);
test('refuses to silently adopt existing untracked application tables', async () => {
  const migrations = await loadMigrations();
  await db.exec('CREATE TABLE scans (id int)');
  await expect(applyMigrations(connection(), migrations)).rejects.toThrow();
  expect((await db.query("SELECT to_regclass('public.auditor_schema_migrations') AS name")).rows).toEqual([{name:null}]);
  expect((await db.query('SELECT * FROM scans')).rows).toEqual([]);
}, 30000);
