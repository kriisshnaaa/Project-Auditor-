import {expect,test} from 'vitest';
import {handleScopeAuthorization} from './scope';
import {POST} from '../app/api/scope/route';
const req=(body:unknown)=>new Request('https://auditor.example/api/scope',{method:'POST',body:JSON.stringify(body)});
test('authorization endpoint rejects anonymous account spoofing',async()=>{
 const response=await POST(req({accountId:'github:123',domain:'example.com',paths:['/'],confirmed:true}));
 expect(response.status).toBe(401);
});
test('handler accepts only explicit declarations and uses the trusted session account',async()=>{
 const calls:string[]=[];
 const service={create:async(accountId:string)=>{calls.push(accountId);return null;},revoke:async()=>false};
 const body={accountId:'github:999',domain:'example.com',paths:['/docs'],confirmed:true};
 expect((await handleScopeAuthorization(req(body),'github:123',()=>service)).status).toBe(403);
 expect(calls).toEqual(['github:123']);
 expect((await handleScopeAuthorization(req({...body,confirmed:false}),'github:123',()=>service)).status).toBe(400);
 expect((await handleScopeAuthorization(req({...body,domain:'x'.repeat(5000)}),'github:123',()=>service)).status).toBe(413);
});
test('quota rejection blocks proof requests before the service is created',async()=>{
 const body={domain:'example.com',paths:['/docs'],confirmed:true};
 const response=await handleScopeAuthorization(req(body),'github:123',()=>{throw Error('must not create service');},async()=>false);
 expect(response.status).toBe(429);
});
