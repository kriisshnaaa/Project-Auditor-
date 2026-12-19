import type { ScanReport } from '@auditor/shared';
import { isScanId } from './scanId';

export async function submitRepo(repoUrl: string): Promise<string> {
  const response = await fetch('/api/scans', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({repoUrl})});
  const body = await response.json();
  if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : 'Scan submission unavailable');
  if (!isScanId(body.id)) throw new Error('Invalid scan response');
  return body.id;
}

export async function fetchReport(id: string, signal: AbortSignal): Promise<ScanReport> {
  const response = await fetch(`/api/scans/${encodeURIComponent(id)}`, { cache: 'no-store', signal });
  if (!response.ok) throw new Error('Unable to refresh scan. Retrying…');
  return response.json();
}
