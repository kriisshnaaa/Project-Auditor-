import {expect,test,vi} from 'vitest';
import {makeAuth,readCookie,readConfig} from './auth';
const config={origin:'https://auditor.example',clientId:'fixture-id',clientSecret:'fixture-secret'};
function fixture(){
 const flows=new Map<string,string>(),sessions=new Map<string,{accountId:string;name:string}>();
 const quota=vi.fn(async()=>true);
 const store={
  consumeOAuthStartQuota:quota,
  async revokeAccountSessions(accountId:string){for(const [key,value] of sessions)if(value.accountId===accountId)sessions.delete(key);},
  async saveOAuthFlow(state:string,verifier:string){flows.set(state,verifier);},
  async consumeOAuthFlow(state:string,verifier:string){if(flows.get(state)!==verifier)return false;flows.delete(state);return true;},
  async saveSession(hash:string,user:{accountId:string;name:string}){sessions.set(hash,user);},
  async getSession(hash:string){return sessions.get(hash);},
  async revokeSession(hash:string){sessions.delete(hash);}
 };
 const transport=vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({access_token:'fixture-token',token_type:'bearer'})).mockResolvedValueOnce(Response.json({id:123,login:'alice',name:'Alice'}));
 return {auth:makeAuth(store,config,transport),transport,sessions,quota,flows};
}
const req=(path:string,cookie?:string,origin?:string)=>new Request(config.origin+path,{headers:{...(cookie?{cookie}:{}),...(origin?{origin}:{})}});
test('OAuth uses browser-bound one-time state and PKCE, stores only hashed session token',async()=>{
 const {auth,transport,sessions}=fixture();
 const start=await auth.start();
 const redirect=new URL(start.headers.get('location')!);
 expect(redirect.origin).toBe('https://github.com');
 expect(redirect.searchParams.get('code_challenge_method')).toBe('S256');
 expect(redirect.searchParams.has('scope')).toBe(false);
 const cookie=start.headers.get('set-cookie')!.split(';')[0]!;
 const callback='/api/auth/github/callback?code=example&state='+redirect.searchParams.get('state');
 expect((await auth.callback(req(callback))).status).toBe(400);
 expect(transport).not.toHaveBeenCalled();
 const result=await auth.callback(req(callback,cookie));
 expect(result.status).toBe(303);
 expect(result.headers.get('location')).toBe(config.origin+'/dashboard');
 const session=result.headers.getSetCookie().find(c=>c.startsWith('__Host-auditor-session='))!;
 expect(session).toContain('HttpOnly');
 expect(session).toContain('Secure');
 const sessionCookie=session.split(';')[0]!;
 const raw=sessionCookie.split('=')[1]!;
 expect(sessions.has(raw)).toBe(false);
 expect(await auth.user(req('/',sessionCookie))).toEqual({accountId:'github:123',name:'Alice'});
 expect((await auth.callback(req(callback,cookie))).status).toBe(400);
 expect(transport).toHaveBeenCalledTimes(2);
 expect((await auth.logout(req('/',sessionCookie,'https://attacker.example'))).status).toBe(403);
 expect(await auth.user(req('/',sessionCookie))).toBeDefined();
 expect((await auth.logout(req('/',sessionCookie,config.origin))).status).toBe(303);
 expect(await auth.user(req('/',sessionCookie))).toBeUndefined();
});
test('rejects duplicate cookies and insecure production origin',()=>{
 expect(readCookie('a=one; a=two','a')).toBeUndefined();
 expect(readConfig({NODE_ENV:'production',AUDITOR_APP_ORIGIN:'http://localhost:3000',GITHUB_CLIENT_ID:'a',GITHUB_CLIENT_SECRET:'b'})).toBeUndefined();
});

test('sign-in initiation quota is checked before storing a challenge',async()=>{
 const {auth,flows,quota,transport}=fixture();
 quota.mockResolvedValueOnce(false);
 const response=await auth.start();
 expect(response.status).toBe(429);
 expect(response.headers.get('cache-control')).toBe('no-store');
 expect(response.headers.get('set-cookie')).toBeNull();
 expect(flows.size).toBe(0);
 expect(transport).not.toHaveBeenCalled();
 quota.mockRejectedValueOnce(new Error('database offline'));
 expect((await auth.start()).status).toBe(503);
 expect(flows.size).toBe(0);
});
test('sign out all sessions is authenticated, origin-bound and isolated to the account',async()=>{
 const {auth,sessions}=fixture();
 const start=await auth.start();
 const state=new URL(start.headers.get('location')!).searchParams.get('state');
 const login=await auth.callback(req('/api/auth/github/callback?code=example&state='+state,start.headers.get('set-cookie')!.split(';')[0]));
 const session=login.headers.getSetCookie().find(c=>c.startsWith('__Host-auditor-session='))!.split(';')[0]!;
 sessions.set('another-alice-session',{accountId:'github:123',name:'Alice'});
 sessions.set('another-bob-session',{accountId:'github:456',name:'Bob'});
 expect((await auth.logoutAll(req('/',session,'https://foreign.example'))).status).toBe(403);
 expect((await auth.logoutAll(req('/',undefined,config.origin))).status).toBe(401);
 expect(sessions.size).toBe(3);
 const response=await auth.logoutAll(req('/',session,config.origin));
 expect(response.status).toBe(303);
 expect(await auth.user(req('/',session))).toBeUndefined();
 expect([...sessions.keys()]).toEqual(['another-bob-session']);
 expect(response.headers.getSetCookie().some(cookie=>cookie.includes('Max-Age=0'))).toBe(true);
});
