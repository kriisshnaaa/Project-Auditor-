import {handleScopeAuthorization} from '../../../lib/scope';
import {getDomainVerifier,getDatabase} from '../../../lib/db';
import {withSessionMutation} from '../../../auth';
import {makeScopeAuthorization} from '@auditor/shared/scope';
export const runtime='nodejs';
const handler=(request:Request)=>withSessionMutation(request,accountId=>handleScopeAuthorization(request,accountId,()=>makeScopeAuthorization(getDatabase().queries,getDomainVerifier()),()=>getDatabase().queries.consumeScanQuota('account:'+accountId)));
export const POST=handler;
export const DELETE=handler;
