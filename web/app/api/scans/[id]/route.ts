import {getSessionScan} from '../../../../auth';
import {getScanResponse} from '../../../../lib/getScan';
export const runtime = 'nodejs';
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return getScanResponse((await params).id,id=>getSessionScan(id,request));
}
