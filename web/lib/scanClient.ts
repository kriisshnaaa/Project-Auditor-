import type { ScanReport } from '@auditor/shared';
import { isScanId } from './scanId';

export async function submitRepo(repoUrl: string): Promise<string> {
  const response = await fetch('/api/scans', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({repoUrl})});
  const body = await response.json();
  if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : 'Scan submission unavailable');
  if (!isScanId(body.id)) throw new Error('Invalid scan response');
  return body.id;
}

export class ReportRequestError extends Error {
  constructor(message:string,readonly status:number,readonly retryable:boolean){super(message);}
}

export async function fetchReport(id: string, signal: AbortSignal): Promise<ScanReport> {
  const response = await fetch(`/api/scans/${encodeURIComponent(id)}`, {cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(15000)])});
  if (!response.ok) {
    const retryable=response.status===429||response.status>=500;
    throw new ReportRequestError(retryable?'Report temporarily unavailable':'Report unavailable. Sign in again or return to your workspace.',response.status,retryable);
  }
  let data:ScanReport;
  try{data=await response.json();}catch{throw new ReportRequestError('Invalid report response',response.status,false);}
  if(!data||data.scan?.id!==id||!['queued','running','done','failed'].includes(data.scan.status)||!Array.isArray(data.findings)){
    throw new ReportRequestError('Invalid report response',response.status,false);
  }
  return data;
}
