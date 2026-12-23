import {createHash,randomBytes} from 'node:crypto';
import type {ScanQueries} from '@auditor/shared/db';

type Store=Pick<ScanQueries,'consumeOAuthStartQuota'|'saveOAuthFlow'|'consumeOAuthFlow'|'saveSession'|'getSession'|'revokeSession'|'revokeAccountSessions'>;
type Config={origin:string;clientId:string;clientSecret:string};
const token=()=>randomBytes(32).toString('base64url');
const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
const valid=(value:string|undefined|null):value is string=>typeof value==='string'&&/^[A-Za-z0-9_-]{43}$/.test(value);
export function readConfig(env:Record<string,string|undefined>):Config|undefined{
 const {AUDITOR_APP_ORIGIN:origin,GITHUB_CLIENT_ID:clientId,GITHUB_CLIENT_SECRET:clientSecret}=env;
 if(!origin||!clientId||!clientSecret)return;
 try{
  const url=new URL(origin);
  if(url.origin!==origin||!(url.protocol==='https:'||(env.NODE_ENV!=='production'&&url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname))))return;
  return {origin,clientId,clientSecret};
 }catch{return;}
}
export function readCookie(header:string|null,name:string){
 const entries=(header??'').split(';').map(v=>v.trim()).filter(v=>v.startsWith(name+'='));
 return entries.length===1?entries[0]!.slice(name.length+1):undefined;
}
const error=(status:number,message:string)=>Response.json({error:message},{status,headers:{'cache-control':'no-store','referrer-policy':'no-referrer'}});
async function json(response:Response):Promise<Record<string,unknown>>{
 if(!response.ok||!response.body)throw new Error('OAuth provider failed');
 const reader=response.body.getReader();
 const chunks:Uint8Array[]=[];let size=0;
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>65536){await reader.cancel();throw new Error('OAuth response too large');}chunks.push(value);}
  const value:unknown=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid provider response');
  return value as Record<string,unknown>;
 }finally{reader.releaseLock();}
}
export function makeAuth(store:Store,config:Config,transport:typeof fetch=fetch){
 const secure=config.origin.startsWith('https:');
 const prefix=secure?'__Host-':'';
 const flowName=prefix+'auditor-oauth',sessionName=prefix+'auditor-session';
 const callback=config.origin+'/api/auth/github/callback';
 const cookie=(name:string,value:string,age:number)=>name+'='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+age+(secure?'; Secure':'');
 const redirect=(url:string,cookies:string[])=>{
  const headers=new Headers({location:url,'cache-control':'no-store','referrer-policy':'no-referrer'});
  for(const value of cookies)headers.append('set-cookie',value);
  return new Response(null,{status:303,headers});
 };
 const sessionToken=(request:Request)=>readCookie(request.headers.get('cookie'),sessionName);
 const user=async(request:Request)=>{const value=sessionToken(request);return valid(value)?store.getSession(hash(value)):undefined;};
 const sameOrigin=(request:Request)=>request.headers.get('origin')===config.origin;
 return {
  user,sameOrigin,
  async start(){
   try{
    if(!await store.consumeOAuthStartQuota())return error(429,'Sign-in is temporarily rate limited. Try again later.');
    const state=token(),verifier=token();
    await store.saveOAuthFlow(hash(state),hash(verifier));
    const url=new URL('https://github.com/login/oauth/authorize');
    url.search=new URLSearchParams({client_id:config.clientId,redirect_uri:callback,state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'}).toString();
    return redirect(url.href,[cookie(flowName,verifier,600)]);
   }catch{return error(503,'Sign-in temporarily unavailable');}
  },
  async callback(request:Request){
   const params=new URL(request.url).searchParams,state=params.get('state'),code=params.get('code');
   const verifier=readCookie(request.headers.get('cookie'),flowName);
   if(!valid(state)||!valid(verifier)||!code||code.length>512||params.getAll('state').length!==1||params.getAll('code').length!==1)return error(400,'Invalid sign-in request');
   try{
    if(!await store.consumeOAuthFlow(hash(state),hash(verifier)))return error(400,'Invalid or expired sign-in request');
    const options={redirect:'error' as const,cache:'no-store' as const,signal:AbortSignal.timeout(10000)};
    const exchanged=await json(await transport('https://github.com/login/oauth/access_token',{...options,method:'POST',headers:{accept:'application/json','content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:config.clientId,client_secret:config.clientSecret,code,redirect_uri:callback,code_verifier:verifier})}));
    if(typeof exchanged.access_token!=='string'||! /^[A-Za-z0-9_-]{1,512}$/.test(exchanged.access_token)||exchanged.token_type!=='bearer')throw new Error('Invalid access token');
    const profile=await json(await transport('https://api.github.com/user',{...options,headers:{authorization:'Bearer '+exchanged.access_token,accept:'application/vnd.github+json','user-agent':'AI-App-Security-Auditor'}}));
    if(typeof profile.id!=='number'||!Number.isSafeInteger(profile.id)||profile.id<=0||typeof profile.login!=='string'||!profile.login.trim())throw new Error('Invalid GitHub identity');
    const name=(typeof profile.name==='string'&&profile.name.trim()?profile.name:profile.login).trim().slice(0,200);
    const previous=sessionToken(request);if(valid(previous))await store.revokeSession(hash(previous));
    const session=token();await store.saveSession(hash(session),{accountId:'github:'+profile.id,name});
    return redirect(config.origin+'/dashboard',[cookie(flowName,'',0),cookie(sessionName,session,604800)]);
   }catch{return error(503,'Sign-in temporarily unavailable');}
  },
  async logoutAll(request:Request){
   if(!sameOrigin(request))return error(403,'Invalid request origin');
   try{
    const current=await user(request);
    if(!current)return error(401,'Authentication required');
    await store.revokeAccountSessions(current.accountId);
    return redirect(config.origin+'/',[cookie(sessionName,'',0),cookie(flowName,'',0)]);
   }catch{return error(503,'Sign-out temporarily unavailable');}
  },
  async logout(request:Request){
   if(!sameOrigin(request))return error(403,'Invalid request origin');
   try{
    const value=sessionToken(request);if(valid(value))await store.revokeSession(hash(value));
    return redirect(config.origin+'/',[cookie(sessionName,'',0)]);
   }catch{return error(503,'Sign-out temporarily unavailable');}
  }
 };
}
