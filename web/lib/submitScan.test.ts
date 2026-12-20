import { expect, test, vi } from 'vitest';
import { submitScan } from './submitScan';

function request(body: unknown) {
  return new Request('http://localhost/api/scans', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
}
test('creates queued scans with normalized URL and returns a new ID for each request', async () => {
  const createScan = vi.fn().mockResolvedValueOnce('scan-1').mockResolvedValueOnce('scan-2');
  const body = { repoUrl: 'https://github.com/example/demo.git/' };
  const first = await submitScan(request(body), createScan);
  expect(first.status).toBe(201);
  expect(await first.json()).toEqual({ id: 'scan-1' });
  expect(await (await submitScan(request(body), createScan)).json()).toEqual({ id: 'scan-2' });
  expect(createScan.mock.calls).toEqual([['https://github.com/example/demo'], ['https://github.com/example/demo']]);
});
test.each([{}, { repoUrl: 123 }, { repoUrl: 'https://example.com/a/b' }, null])('rejects invalid request %# without persisting', async (body) => {
  const createScan = vi.fn();
  expect((await submitScan(request(body), createScan)).status).toBe(400);
  expect(createScan).not.toHaveBeenCalled();
});
test('returns 400 for malformed JSON', async () => {
  const createScan = vi.fn();
  expect((await submitScan(new Request('http://localhost/api/scans', { method: 'POST', body: '{' }), createScan)).status).toBe(400);
  expect(createScan).not.toHaveBeenCalled();
});
test('returns a safe 503 if persistence fails without exposing a connection string', async () => {
  const response = await submitScan(request({ repoUrl: 'https://github.com/example/demo' }), vi.fn().mockRejectedValue(new Error('database secret')));
  expect(response.status).toBe(503);
  expect(await response.text()).not.toContain('database secret');
});
test('refuses oversized request bodies before persisting', async () => {
  const createScan = vi.fn();
  const response = await submitScan(request({ repoUrl: 'x'.repeat(5000) }), createScan);
  expect(response.status).toBe(413);
  expect(createScan).not.toHaveBeenCalled();
});
test('site scan submissions are forbidden until account and ownership gates are enabled',async()=>{
 const createScan=vi.fn();
 expect((await submitScan(request({kind:'site',domain:'example.com'}),createScan)).status).toBe(403);
 expect((await submitScan(request({kind:'site',repoUrl:'https://github.com/example/demo'}),createScan)).status).toBe(403);
 expect(createScan).not.toHaveBeenCalled();
});
