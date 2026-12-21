import {createHash} from 'node:crypto';
import {isIP} from 'node:net';

export function quotaPrincipal(request:Request,accountId?:string){
 if(accountId)return 'account:'+accountId;
 // Only enable behind a dedicated ingress that overwrites this header and cannot be bypassed.
 if(process.env.AUDITOR_TRUST_PROXY_IP==='1'){
  const value=request.headers.get('x-auditor-client-ip')??'';
  const family=isIP(value);
  if(family){
   const normalized=family===6?new URL('http://['+value+']').hostname:value;
   return 'anon:'+createHash('sha256').update(normalized).digest('hex');
  }
 }
 return 'anon:shared';
}
