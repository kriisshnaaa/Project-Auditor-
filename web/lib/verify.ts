import {normalizeDomain,type makeDomainVerifier} from '@auditor/shared/verify';
type Verifier=Pick<ReturnType<typeof makeDomainVerifier>,'createVerification'|'checkVerification'>;
const json=(body:unknown,status:number)=>Response.json(body,{status,headers:{'cache-control':'no-store'}});

/** accountId must come from a verified server-side session, never request inputs. */
export async function handleVerification(request:Request,mode:'create'|'check',accountId:string|undefined,getVerifier:()=>Verifier,reserve?:()=>Promise<boolean>){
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
 if(!body||typeof body!=='object'||!('domain' in body)||typeof body.domain!=='string')return json({error:'A domain is required'},400);
 const domain=normalizeDomain(body.domain);
 if(!domain)return json({error:'Enter a public DNS hostname without a URL or port'},400);
 try{
  if(reserve&&!await reserve())return json({error:'Verification limit reached. Try again later.'},429);
  const verifier=getVerifier();
  if(mode==='create')return json(await verifier.createVerification(accountId,domain),201);
  const verified=await verifier.checkVerification(accountId,domain);
  return json({verified},verified?200:403);
 }catch{return json({error:'Verification temporarily unavailable'},503);}
}
