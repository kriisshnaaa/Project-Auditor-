import {isScanId} from './scanId';
const json=(body:unknown,status:number)=>Response.json(body,{status,headers:{'cache-control':'no-store'}});
export async function handleSiteReview(request:Request,accountId:string|undefined,review:(accountId:string,id:string)=>Promise<string|null>,reserve:()=>Promise<boolean>){
 if(!accountId)return json({error:'Sign in to review a verified website'},401);
 const reader=request.body?.getReader();
 if(!reader)return json({error:'Authorization ID required'},400);
 let value:unknown;
 try{
  let size=0;const chunks:Uint8Array[]=[];
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>512){await reader.cancel();return json({error:'Request too large'},413);}chunks.push(value);}
  value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
 }catch{return json({error:'Invalid JSON'},400);}
 finally{reader.releaseLock();}
 if(!value||typeof value!=='object'||Object.keys(value).length!==1||!('authorizationId' in value)||!isScanId(value.authorizationId))return json({error:'A valid authorization ID is required'},400);
 try{
  if(!await reserve())return json({error:'Review limit reached. Try again later.'},429);
  const id=await review(accountId,value.authorizationId);
  return id?json({id},201):json({error:'A current authorization covering the homepage and fresh ownership proof is required'},403);
 }catch{return json({error:'Website review temporarily unavailable'},503);}
}
