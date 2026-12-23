import {withSessionMutation} from '../../../auth';
import {getDatabase} from '../../../lib/db';
import {handleDastImport} from '../../../lib/importDast';
export const runtime='nodejs';
export const POST=(request:Request)=>withSessionMutation(request,accountId=>handleDastImport(request,accountId,(account,id,raw)=>getDatabase().queries.importSiteConfig(account,id,raw),()=>getDatabase().queries.consumeScanQuota('account:'+accountId),'configuration evidence'));
