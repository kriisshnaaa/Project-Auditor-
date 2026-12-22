import { createQueuedScan,getDatabase } from '../../../lib/db';
import { submitScan } from '../../../lib/submitScan';
import {withSessionMutation} from '../../../auth';
import {quotaPrincipal} from '../../../lib/rateLimit';

export const runtime = 'nodejs';
export async function POST(request: Request) {
  return withSessionMutation(request,accountId=>{
    if(process.env.NODE_ENV==='production'&&!accountId)return Promise.resolve(Response.json({error:'Sign in to start a private scan'},{status:401,headers:{'cache-control':'no-store'}}));
    return submitScan(request,url=>createQueuedScan(url,accountId),()=>getDatabase().queries.consumeScanQuota(quotaPrincipal(request,accountId)));
  });
}
