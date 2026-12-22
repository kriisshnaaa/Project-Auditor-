import {handleVerification} from '../../../../lib/verify';
import {getDomainVerifier,getDatabase} from '../../../../lib/db';
import {withSessionMutation} from '../../../../auth';
export const runtime='nodejs';
export async function POST(request:Request){
 return withSessionMutation(request,accountId=>handleVerification(request,'check',accountId,getDomainVerifier,()=>getDatabase().queries.consumeScanQuota('account:'+accountId)));
}
