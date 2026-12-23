import {expect,test,vi} from 'vitest';
import {handleSiteReview} from './siteReview';
import {POST} from '../app/api/site-reviews/route';
const id='cca5f762-c316-4dc9-a5b0-72ca34c9be5f';
const req=(body:unknown)=>new Request('https://auditor.example/api/site-reviews',{method:'POST',body:JSON.stringify(body)});
test('anonymous review cannot run',async()=>{
 expect((await POST(req({authorizationId:id}))).status).toBe(401);
});
test('only accepts authorization ID, uses session owner, enforces quota before review',async()=>{
 const review=vi.fn(async()=>id),reserve=vi.fn(async()=>true);
 expect((await handleSiteReview(req({authorizationId:id,domain:'example.com'}),'github:1',review,reserve)).status).toBe(400);
 expect((await handleSiteReview(req({authorizationId:id,accountId:'github:2'}),'github:1',review,reserve)).status).toBe(400);
 expect((await handleSiteReview(req({authorizationId:'a'.repeat(600)}),'github:1',review,reserve)).status).toBe(413);
 reserve.mockResolvedValueOnce(false);
 expect((await handleSiteReview(req({authorizationId:id}),'github:1',review,reserve)).status).toBe(429);
 expect(review).not.toHaveBeenCalled();
 const allowed=await handleSiteReview(req({authorizationId:id}),'github:1',review,reserve);
 expect(allowed.status).toBe(201);
 expect(await allowed.json()).toEqual({id});
 expect(review).toHaveBeenCalledExactlyOnceWith('github:1',id);
 expect((await handleSiteReview(req({authorizationId:id}),'github:1',async()=>null,reserve)).status).toBe(403);
});
