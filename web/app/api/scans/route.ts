import { createQueuedScan,getDatabase } from '../../../lib/db';
import { submitScan } from '../../../lib/submitScan';
import {withSessionMutation} from '../../../auth';
import {quotaPrincipal} from '../../../lib/rateLimit';

export const runtime = 'nodejs';
export async function POST(request: Request) {
  return withSessionMutation(request,accountId=>submitScan(request,url=>createQueuedScan(url,accountId),()=>getDatabase().queries.consumeScanQuota(quotaPrincipal(request,accountId))));
}
