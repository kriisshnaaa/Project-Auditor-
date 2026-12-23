import { notFound } from 'next/navigation';
import type { ScanReport } from '@auditor/shared';
import {getSessionScan} from '../../../auth';
import { getScanResponse } from '../../../lib/getScan';
import { Shell } from '../../../components/ui/Shell';
import { LiveReport } from '../../../components/LiveReport';
export const dynamic = 'force-dynamic';
export default async function ScanPage({params}: {params: Promise<{id: string}>}) {
  const result = await getScanResponse((await params).id, getSessionScan);
  if (result.status === 404) notFound();
  return <Shell signedIn={result.ok}><nav className="breadcrumb"><a href="/dashboard">← Workspace</a></nav>{result.ok ? <LiveReport initial={await result.json() as ScanReport}/> : <p role="alert">Report temporarily unavailable. Please retry.</p>}</Shell>;
}
