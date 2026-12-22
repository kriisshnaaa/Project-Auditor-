import {validateScopeRequest,type makeScopeAuthorization} from '@auditor/shared/scope';
type Service=Pick<ReturnType<typeof makeScopeAuthorization>,'create'|'revoke'>;
const json=(body:unknown,status:number)=>Response.json(body,{status,headers:{'cache-control':'no-store'}});
export async function handleScopeAuthorization(request:Request,accountId:string|undefined,getService:()=>Service,reserve?:()=>Promise<boolean>){
 if(!accountId)return json({error:'Authentication required'},401);
 const reader=request.body?.getReader();
 if(!reader)return json({error:'JSON body required'},400);
 let body:unknown;
 try{
  const decoder=new TextDecoder('utf-8',{fatal:true});
  let length=0,text='';
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   length+=value.byteLength;
   if(length>4096){await reader.cancel();return json({error:'Request body too large'},413);}
   text+=decoder.decode(value,{stream:true});
  }
  body=JSON.parse(text+decoder.decode());
 }catch{return json({error:'Invalid JSON'},400);}
 finally{reader.releaseLock();}
 try{
  if(request.method==='DELETE'){
   if(!body||typeof body!=='object'||!('id' in body)||typeof body.id!=='string')return json({error:'Authorization ID required'},400);
   return await getService().revoke(accountId,body.id)?json({revoked:true},200):json({error:'Authorization not found'},404);
  }
  if(!validateScopeRequest(body))return json({error:'Exact scope and explicit authorization declaration required'},400);
  if(reserve&&!await reserve())return json({error:'Authorization limit reached. Try again later.'},429);
  const grant=await getService().create(accountId,body);
  return grant?json({authorization:grant,executionEnabled:false},201):json({error:'Fresh domain ownership proof required'},403);
 }catch{return json({error:'Authorization service temporarily unavailable'},503);}
}
