import {makeSiteReview} from '@auditor/shared/siteReview';
import {withSessionMutation} from '../../../auth';
import {getDatabase} from '../../../lib/db';
import {handleSiteReview} from '../../../lib/siteReview';
export const runtime='nodejs';
export const POST=(request:Request)=>withSessionMutation(request,accountId=>handleSiteReview(request,accountId,(account,id)=>makeSiteReview(getDatabase().queries)(account,id),()=>getDatabase().queries.consumeScanQuota('account:'+accountId)));
