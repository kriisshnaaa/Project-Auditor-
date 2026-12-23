import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {createHash} from 'node:crypto';
import {POST} from '../app/api/scans/route';
import {GET,PATCH,DELETE as deleteReport} from '../app/api/scans/[id]/route';
import {POST as verify} from '../app/api/verify/route';
import {POST as check} from '../app/api/verify/check/route';
import {POST as scope,DELETE as revoke} from '../app/api/scope/route';
import {POST as review} from '../app/api/site-reviews/route';
import {POST as dast} from '../app/api/dast-imports/route';
import {POST as config} from '../app/api/site-config-imports/route';
import {POST as revokeAll} from '../app/api/scope/revoke-all/route';
import {POST as logoutAll} from '../app/api/auth/logout-all/route';
const id='cca5f762-c316-4dc9-a5b0-72ca34c9be5f';
const origin='https://auditor.example';
const alice='a'.repeat(43),bob='b'.repeat(43);
const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
const mocked=vi.hoisted(()=>({getSession:vi.fn(),getScan:vi.fn(),getOwnedScan:vi.fn(),createQueuedScan:vi.fn(),getDomainVerifier:vi.fn(),consumeScanQuota:vi.fn(),revokeAllWebsiteAccess:vi.fn(),revokeAccountSessions:vi.fn()}));
vi.mock('./db',()=>({
 getDatabase:()=>({queries:{getSession:mocked.getSession,consumeScanQuota:mocked.consumeScanQuota,revokeAllWebsiteAccess:mocked.revokeAllWebsiteAccess,revokeAccountSessions:mocked.revokeAccountSessions}}),
 getScan:mocked.getScan,getOwnedScan:mocked.getOwnedScan,createQueuedScan:mocked.createQueuedScan,getDomainVerifier:mocked.getDomainVerifier
}));
beforeEach(()=>{
 vi.stubEnv('AUDITOR_APP_ORIGIN',origin);vi.stubEnv('GITHUB_CLIENT_ID','test');vi.stubEnv('GITHUB_CLIENT_SECRET','test');
 mocked.getSession.mockImplementation(async(value:string)=>value===hash(alice)?{accountId:'github:1',name:'Alice'}:value===hash(bob)?{accountId:'github:2',name:'Bob'}:undefined);
 mocked.getScan.mockImplementation(async(_id:string,accountId?:string)=>accountId==='github:1'?{scan:{id},findings:[]}:null);
 mocked.getOwnedScan.mockImplementation(async(_id:string,accountId?:string)=>accountId==='github:1'?{scan:{id},findings:[]}:null);
 mocked.createQueuedScan.mockResolvedValue(id);
 mocked.consumeScanQuota.mockResolvedValue(true);
 vi.stubEnv('AUDITOR_TRUST_PROXY_IP','0');
});
afterEach(()=>{vi.unstubAllEnvs();vi.clearAllMocks();});
const headers=(token?:string,requestOrigin=origin)=>({origin:requestOrigin,...(token?{cookie:'__Host-auditor-session='+token}:{}),'x-account-id':'github:1'});
function submission(token?:string,requestOrigin=origin){
 return new Request(origin+'/api/scans',{method:'POST',headers:headers(token,requestOrigin),body:JSON.stringify({repoUrl:'https://github.com/example/demo',accountId:'github:1'})});
}
test('owner reports are bound to session; spoofed header and second account receive 404',async()=>{
 const ctx={params:Promise.resolve({id})};
 expect((await GET(new Request(origin+'/api/scans/'+id,{headers:headers(alice)}),ctx)).status).toBe(200);
 expect((await GET(new Request(origin+'/api/scans/'+id,{headers:headers(bob)}),ctx)).status).toBe(404);
 expect((await GET(new Request(origin+'/api/scans/'+id,{headers:headers()}),ctx)).status).toBe(404);
});
test('submission trusts session only and rejects cross-origin authenticated mutations',async()=>{
 expect((await POST(submission(bob))).status).toBe(201);
 expect(mocked.createQueuedScan).toHaveBeenLastCalledWith('https://github.com/example/demo','github:2');
 expect((await POST(submission())).status).toBe(401);
 expect((await POST(submission(bob,'https://attacker.example'))).status).toBe(403);
 expect(mocked.createQueuedScan).toHaveBeenCalledTimes(1);
});
test('domain proof requires a trusted session and same origin before contacting verifier',async()=>{
 const request=(value?:string,requestOrigin=origin)=>new Request(origin+'/api/verify',{method:'POST',headers:headers(value,requestOrigin),body:JSON.stringify({domain:'example.com'})});
 expect((await verify(request())).status).toBe(401);
 expect((await verify(request(bob,'https://attacker.example'))).status).toBe(403);
 expect(mocked.getDomainVerifier).not.toHaveBeenCalled();
});

test('anonymous requests cannot reserve quota or queue jobs in development',async()=>{
 vi.stubEnv('NODE_ENV','development');
 expect((await POST(submission())).status).toBe(401);
 expect(mocked.consumeScanQuota).not.toHaveBeenCalled();
 expect(mocked.createQueuedScan).not.toHaveBeenCalled();
 const ctx={params:Promise.resolve({id})};
 expect((await GET(new Request(origin+'/api/scans/'+id),ctx)).status).toBe(404);
 expect(mocked.getScan).not.toHaveBeenCalled();
});
test('all seven website mutation methods reject missing sessions and foreign origins',async()=>{
 const methods=[
  ['POST','/api/verify',verify],['POST','/api/verify/check',check],['POST','/api/scope',scope],['DELETE','/api/scope',revoke],
  ['POST','/api/site-reviews',review],['POST','/api/dast-imports',dast],['POST','/api/site-config-imports',config],
 ] as const;
 for(const [method,path,handler] of methods){
  const request=(token?:string,requestOrigin=origin)=>new Request(origin+path,{method,headers:headers(token,requestOrigin),body:'{}'});
  expect((await handler(request())).status).toBe(401);
  const denied=await handler(request(alice,'https://attacker.example'));
  expect(denied.status).toBe(403);
  expect(denied.headers.get('cache-control')).toBe('no-store');
 }
 expect(mocked.consumeScanQuota).not.toHaveBeenCalled();
 expect(mocked.getDomainVerifier).not.toHaveBeenCalled();
});
test('quota store outage fails closed without queueing',async()=>{
 mocked.consumeScanQuota.mockRejectedValueOnce(new Error('database offline'));
 expect((await POST(submission(bob))).status).toBe(503);
 expect(mocked.createQueuedScan).not.toHaveBeenCalled();
});

test('production rejects anonymous submissions and reads reports only through the owner-only query',async()=>{
 vi.stubEnv('NODE_ENV','production');
 expect((await POST(submission())).status).toBe(401);
 expect(mocked.createQueuedScan).not.toHaveBeenCalled();
 expect((await POST(submission(alice))).status).toBe(201);
 const ctx={params:Promise.resolve({id})};
 expect((await GET(new Request(origin+'/api/scans/'+id,{headers:headers()}),ctx)).status).toBe(404);
 expect((await GET(new Request(origin+'/api/scans/'+id,{headers:headers(alice)}),ctx)).status).toBe(200);
 expect((await GET(new Request(origin+'/api/scans/'+id,{headers:headers(bob)}),ctx)).status).toBe(404);
 expect(mocked.getScan).not.toHaveBeenCalled();
 expect(mocked.getOwnedScan).toHaveBeenCalledWith(id,'github:1');
});
test('verification quota failure denies a proof request before the verifier is called',async()=>{
 mocked.consumeScanQuota.mockResolvedValueOnce(false);
 const request=new Request(origin+'/api/verify',{method:'POST',headers:headers(alice),body:JSON.stringify({domain:'example.com'})});
 expect((await verify(request)).status).toBe(429);
 expect(mocked.getDomainVerifier).not.toHaveBeenCalled();
});

test('report mutations reject missing sessions and foreign origins',async()=>{
 const ctx={params:Promise.resolve({id})};
 for(const [method,handler] of [['PATCH',PATCH],['DELETE',deleteReport]] as const){
  const request=(token?:string,requestOrigin=origin)=>new Request(origin+'/api/scans/'+id,{method,headers:headers(token,requestOrigin),...(method==='PATCH'?{body:'{"action":"cancel"}'}:{})});
  expect((await handler(request(),ctx)).status).toBe(401);
  expect((await handler(request(alice,'https://attacker.example'),ctx)).status).toBe(403);
 }
});

test('account-wide revocations require a same-origin session and cannot select another account',async()=>{
 for(const [handler,path,operation] of [[revokeAll,'/api/scope/revoke-all',mocked.revokeAllWebsiteAccess],[logoutAll,'/api/auth/logout-all',mocked.revokeAccountSessions]] as const){
  const request=(token?:string,requestOrigin=origin)=>new Request(origin+path,{method:'POST',headers:headers(token,requestOrigin),body:'{"accountId":"github:2"}'});
  expect((await handler(request())).status).toBe(401);
  expect((await handler(request(alice,'https://foreign.example'))).status).toBe(403);
  expect(operation).not.toHaveBeenCalled();
  expect((await handler(request(alice))).status).toBe(handler===revokeAll?200:303);
  expect(operation).toHaveBeenCalledExactlyOnceWith('github:1');
 }
});
