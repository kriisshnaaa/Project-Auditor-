import {withSessionMutation} from '../../../../auth';
import {getDatabase} from '../../../../lib/db';
export const runtime='nodejs';
export async function POST(request:Request){
 return withSessionMutation(request,async accountId=>{
  if(!accountId)return Response.json({error:'Authentication required'},{status:401,headers:{'cache-control':'no-store'}});
  await getDatabase().queries.revokeAllWebsiteAccess(accountId);
  return Response.json({revoked:true},{headers:{'cache-control':'no-store'}});
 });
}
