import {isScanId} from './scanId';
type ImportResult={status:'created';id:string}|{status:'not-found'|'invalid'};
const json=(body:unknown,status:number)=>Response.json(body,{status,headers:{'cache-control':'no-store'}});
export async function handleDastImport(request:Request,accountId:string|undefined,save:(account:string,id:string,raw:string)=>Promise<ImportResult>,reserve:()=>Promise<boolean>,format:'ZAP report'|'configuration evidence'='ZAP report'){
 if(!accountId)return json({error:'Sign in to import a report'},401);
 const reader=request.body?.getReader();
 if(!reader)return json({error:'Report required'},400);
 let body:unknown;
 try{
  let size=0;const chunks:Uint8Array[]=[];
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   size+=value.length;if(size>6*1024*1024+512){await reader.cancel();return json({error:'Report too large'},413);}
   chunks.push(value);
  }
  body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
 }catch{return json({error:'Invalid report request'},400);}
 finally{reader.releaseLock();}
 if(!body||typeof body!=='object'||Object.keys(body).length!==3||!('sourceId' in body)||!isScanId(body.sourceId)||!('report' in body)||typeof body.report!=='string'||!('confirmed' in body)||body.confirmed!==true)return json({error:'Select an owned site report and confirm permission to import'},400);
 if(Buffer.byteLength(body.report)>1024*1024)return json({error:'Report too large (maximum 1 MiB)'},413);
 try{
  if(!await reserve())return json({error:'Import limit reached. Try again later.'},429);
  const result=await save(accountId,body.sourceId,body.report);
  if(result.status==='created')return json({id:result.id},201);
  return result.status==='not-found'?json({error:'Completed website report not found'},404):json({error:'Invalid or out-of-scope '+format},400);
 }catch{return json({error:'Report import temporarily unavailable'},503);}
}
