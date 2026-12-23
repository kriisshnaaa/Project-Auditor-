import {headers} from 'next/headers';
import {getDatabase,getOwnedScan} from './lib/db';
import {makeAuth,readConfig} from './lib/auth';

export function authService(){
 const config=readConfig(process.env);
 // Lazy store: the public overview and sample still work without configured OAuth.
 return config?makeAuth({
  consumeOAuthStartQuota:()=>getDatabase().queries.consumeOAuthStartQuota(),
  revokeAccountSessions:(...args)=>getDatabase().queries.revokeAccountSessions(...args),
  saveOAuthFlow:(...args)=>getDatabase().queries.saveOAuthFlow(...args),
  consumeOAuthFlow:(...args)=>getDatabase().queries.consumeOAuthFlow(...args),
  saveSession:(...args)=>getDatabase().queries.saveSession(...args),
  getSession:(...args)=>getDatabase().queries.getSession(...args),
  revokeSession:(...args)=>getDatabase().queries.revokeSession(...args),
 },config):undefined;
}
export const authUnavailable=()=>Response.json({error:'GitHub sign-in is not configured'},{status:503,headers:{'cache-control':'no-store'}});
export async function getSessionUser(request?:Request){
 const auth=authService();
 if(!auth)return undefined;
 return auth.user(request??new Request(readConfig(process.env)!.origin,{headers:await headers()}));
}
export async function getSessionScan(id:string,request?:Request){
 const accountId=(await getSessionUser(request))?.accountId;
 return accountId?getOwnedScan(id,accountId):null;
}
export async function withSessionMutation(request:Request,action:(accountId:string|undefined)=>Promise<Response>){
 try{
  const user=await getSessionUser(request);
  if(user&&!authService()?.sameOrigin(request))return Response.json({error:'Invalid request origin'},{status:403,headers:{'cache-control':'no-store'}});
  return await action(user?.accountId);
 }catch{return Response.json({error:'Service temporarily unavailable'},{status:503,headers:{'cache-control':'no-store'}});}
}
