import { expect, test, vi } from 'vitest';
import { getScanResponse } from './getScan';
import type { ScanReport } from '@auditor/shared';
const id = 'cca5f762-c316-4dc9-a5b0-72ca34c9be5f';
const report: ScanReport = { scan: { id, repoUrl: 'https://github.com/example/demo', status: 'done', error: null, createdAt: '', updatedAt: '' }, findings: [] };
test('returns exact report and no-store cache header', async () => {
  const get = vi.fn().mockResolvedValue(report);
  const response = await getScanResponse(id, get);
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(await response.json()).toEqual(report);
  expect(get).toHaveBeenCalledWith(id);
});
test('returns 404 for invalid or missing scan IDs', async () => {
  const get = vi.fn().mockResolvedValue(null);
  expect((await getScanResponse('bogus', get)).status).toBe(404);
  expect(get).not.toHaveBeenCalled();
  expect((await getScanResponse(id, get)).status).toBe(404);
});
test('sanitizes database exceptions', async () => {
  const response = await getScanResponse(id, vi.fn().mockRejectedValue(new Error('private connection details')));
  expect(response.status).toBe(503);
  expect(await response.text()).not.toContain('private connection');
});
