import {getSessionScan,withSessionMutation} from '../../../../auth';
import {getScanResponse} from '../../../../lib/getScan';
import {getDatabase} from '../../../../lib/db';
import {mutateReport} from '../../../../lib/reportLifecycle';
export const runtime = 'nodejs';
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return getScanResponse((await params).id,id=>getSessionScan(id,request));
}
export async function PATCH(request:Request,{params}:{params:Promise<{id:string}>}){
  return withSessionMutation(request,async accountId=>mutateReport(request,accountId,(await params).id,()=>getDatabase().queries));
}
export async function DELETE(request:Request,{params}:{params:Promise<{id:string}>}){
  return withSessionMutation(request,async accountId=>mutateReport(request,accountId,(await params).id,()=>getDatabase().queries));
}
