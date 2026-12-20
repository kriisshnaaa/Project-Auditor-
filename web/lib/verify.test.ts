import {expect,test,vi} from 'vitest';
import {handleVerification} from './verify';
import {POST as createRoute} from '../app/api/verify/route';
import {POST as checkRoute} from '../app/api/verify/check/route';
const req=(body:unknown)=>new Request('https://auditor.example/api/verify',{method:'POST',body:JSON.stringify(body)});
const verifier={createVerification:vi.fn(async()=>({domain:'example.com',token:'synthetic',url:'https://example.com/.well-known/auditor-verify.txt',expiresAt:'2026-12-21T00:00:00Z'})),checkVerification:vi.fn(async()=>false)};
test('public verification routes reject even a supplied account ID or spoofed identity header',async()=>{
 for(const route of [createRoute,checkRoute]){
  const response=await route(new Request('https://auditor.example/api/verify',{method:'POST',headers:{'x-account-id':'victim'},body:JSON.stringify({accountId:'victim',domain:'example.com'})}));
  expect(response.status).toBe(401);
 }
});
test('authenticated internal handler uses trusted account, no-store, and rejects unverified proof',async()=>{
 const factory=()=>verifier;
 const response=await handleVerification(req({accountId:'victim',domain:'EXAMPLE.com'}),'create','trusted',factory);
 expect(response.status).toBe(201);expect(response.headers.get('cache-control')).toBe('no-store');
 expect(verifier.createVerification).toHaveBeenCalledWith('trusted','example.com');
 expect((await handleVerification(req({domain:'example.com'}),'check','trusted',factory)).status).toBe(403);
 expect(verifier.checkVerification).toHaveBeenCalledWith('trusted','example.com');
 expect((await handleVerification(req({domain:'http://example.com'}),'create','trusted',factory)).status).toBe(400);
 expect((await handleVerification(req({domain:'x'.repeat(5000)}),'create','trusted',factory)).status).toBe(413);
});
