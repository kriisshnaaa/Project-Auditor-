import {FINDING_REVIEW_STATUSES,type FindingReviewStatus,type ReportMutationResult} from '@auditor/shared';
import type {ScanQueries} from '@auditor/shared/db';
import {isScanId} from './scanId';

type Service=Pick<ScanQueries,'requestOwnedCancellation'|'setOwnedFindingReview'|'deleteOwnedReport'>;
const json=(body:object,status=200)=>Response.json(body,{status,headers:{'cache-control':'no-store'}});
function mutationResult(result:ReportMutationResult){
 if(result==='not-found')return json({error:'Report or finding not found'},404);
 if(result==='conflict')return json({error:'This action is not available in the current report state'},409);
 return json({updated:true});
}
async function boundedBody(request:Request):Promise<{body:unknown}|{error:Response}>{
 const invalid=()=>({error:json({error:'Invalid request body'},400)});
 if(!request.body)return invalid();
 const reader=request.body.getReader();
 let size=0,raw='';
 const decoder=new TextDecoder('utf-8',{fatal:true});
 try{
  while(true){
   const {done,value}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   if(size>1024){void reader.cancel().catch(()=>{});return {error:json({error:'Request body too large'},413)};}
   raw+=decoder.decode(value,{stream:true});
  }
  return {body:JSON.parse(raw+decoder.decode())};
 }catch{return invalid();}finally{reader.releaseLock();}
}
export async function mutateReport(request:Request,accountId:string|undefined,id:string,service:()=>Service){
 if(!accountId)return json({error:'Sign in to manage private reports'},401);
 if(!isScanId(id))return json({error:'Report not found'},404);
 if(request.method==='DELETE')return mutationResult(await service().deleteOwnedReport(accountId,id));
 const parsed=await boundedBody(request);
 if('error' in parsed)return parsed.error;
 const body=parsed.body;
 if(!body||typeof body!=='object'||Array.isArray(body))return json({error:'Invalid action'},400);
 const action=body as Record<string,unknown>;
 if(action.action==='cancel'&&Object.keys(action).length===1)return mutationResult(await service().requestOwnedCancellation(accountId,id));
 if(action.action==='review'&&Object.keys(action).length===3&&isScanId(action.findingId)&&FINDING_REVIEW_STATUSES.includes(action.reviewStatus as FindingReviewStatus)){
  return mutationResult(await service().setOwnedFindingReview(accountId,id,action.findingId,action.reviewStatus as FindingReviewStatus));
 }
 return json({error:'Invalid action'},400);
}
