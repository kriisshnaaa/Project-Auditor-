import type { ScanReport } from '@auditor/shared';
import { isScanId } from './scanId';

export async function getScanResponse(id: string, get: (id: string) => Promise<ScanReport | null>) {
  const headers = { 'cache-control': 'no-store' };
  if (!isScanId(id)) return Response.json({ error: 'Scan not found' }, { status: 404, headers });
  try {
    const report = await get(id);
    return report ? Response.json(report, { headers }) : Response.json({ error: 'Scan not found' }, { status: 404, headers });
  } catch {
    return Response.json({ error: 'Scan report is temporarily unavailable' }, { status: 503, headers });
  }
}
