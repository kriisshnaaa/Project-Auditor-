import { afterEach, beforeEach, expect, test } from 'vitest';
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, type Server } from 'node:http';
import { gzipSync } from 'node:zlib';
import { pack } from 'tar-stream';
import { fetchRepo, withRepository } from './fetchRepo';

let root: string;
let server: Server | undefined;
beforeEach(async () => { root = await mkdtemp(join(tmpdir(), 'auditor-test-')); });
afterEach(async () => {
  server?.closeAllConnections();
  if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
  await rm(root, { recursive: true, force: true });
});
async function archive(entries: { name: string; body?: string; type?: 'file'|'symlink'; linkname?: string }[]) {
  const p = pack();
  const buffers: Buffer[] = [];
  const finished = new Promise<Buffer>((resolve, reject) => {
    p.on('data', (b: unknown) => { if (Buffer.isBuffer(b)) buffers.push(b); else reject(new Error('Unexpected archive chunk')); }); p.on('end', () => resolve(Buffer.concat(buffers))); p.on('error', reject);
  });
  for (const entry of entries) p.entry({ name: entry.name, type: entry.type ?? 'file', linkname: entry.linkname }, entry.body ?? '');
  p.finalize();
  return gzipSync(await finished);
}
async function localFetch(bytes: Buffer, slow = false) {
  server = createServer((_req, res) => { if (!slow) res.end(bytes); });
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('test server address missing');
  return (_url: string, init: RequestInit) => fetch(`http://127.0.0.1:${addr.port}`, init);
}
test('downloads and extracts only regular files beneath one archive root', async () => {
  const fetcher = await localFetch(await archive([{ name: 'repo-main/a.txt', body: 'a' }, { name: 'repo-main/src/b.txt', body: 'b' }]));
  const dest = join(root, 'repo');
  expect(await fetchRepo('example', 'demo', dest, { fetcher })).toEqual({ dir: dest, fileCount: 2 });
  expect(await readFile(join(dest, 'src/b.txt'), 'utf8')).toBe('b');
});
test.each(['repo-main/../../escaped', '/absolute', 'repo-main/..\\escaped'])('rejects invalid archive path %s and removes partial output', async (name) => {
  const fetcher = await localFetch(await archive([{ name: 'repo-main/safe.txt', body: 'x' }, { name, body: 'bad' }]));
  await expect(fetchRepo('example', 'demo', join(root, 'repo'), { fetcher })).rejects.toThrow();
  expect(await readdir(root)).toEqual([]);
});
test('rejects symlinks and cleans partial output', async () => {
  const fetcher = await localFetch(await archive([{ name: 'repo-main/link', type: 'symlink', linkname: '/etc/passwd' }]));
  await expect(fetchRepo('example', 'demo', join(root, 'repo'), { fetcher })).rejects.toThrow();
  expect(await readdir(root)).toEqual([]);
});
test.each([{ files: 1 }, { archiveBytes: 2 }, { expandedBytes: 20 }])('rejects excessive archive limits %j', async (limits) => {
  const fetcher = await localFetch(await archive([{ name: 'root/one', body: 'x' }, { name: 'root/two', body: 'y' }]));
  await expect(fetchRepo('example', 'demo', join(root, 'repo'), { fetcher, limits })).rejects.toThrow();
  expect(await readdir(root)).toEqual([]);
});
test('times out slow download and cleans directory', async () => {
  const fetcher = await localFetch(Buffer.alloc(0), true);
  await expect(fetchRepo('example', 'demo', join(root, 'repo'), { fetcher, limits: { timeoutMs: 100 } })).rejects.toThrow(/timed out/i);
  expect(await readdir(root)).toEqual([]);
});
test('temporary repository is removed even when the consumer throws', async () => {
  const fetcher = await localFetch(await archive([{ name: 'root/a', body: 'x' }]));
  let dir = '';
  await expect(withRepository('example', 'demo', async (value) => { dir = value.dir; expect(await stat(dir)).toBeDefined(); throw new Error('scanner failed'); }, { fetcher })).rejects.toThrow('scanner failed');
  await expect(stat(dir)).rejects.toThrow();
});
