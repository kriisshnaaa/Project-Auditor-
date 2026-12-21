import {expect,test} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {drizzle} from 'drizzle-orm/pglite';
import {readFile} from 'node:fs/promises';
import {createQueries} from './queries';
test('expired OAuth flows and sessions cannot authenticate',async()=>{
 const engine=new PGlite();
 try{
  await engine.exec(await readFile(new URL('../../migrations/0005_auth.sql',import.meta.url),'utf8'));
  const q=createQueries(drizzle(engine));
  const state='a'.repeat(64),verifier='b'.repeat(64),session='c'.repeat(64);
  await q.saveOAuthFlow(state,verifier);
  await q.saveSession(session,{accountId:'github:123',name:'Alice'});
  await engine.exec("UPDATE oauth_flows SET expires_at = now() - interval '1 second'; UPDATE auth_sessions SET expires_at = now() - interval '1 second';");
  expect(await q.consumeOAuthFlow(state,verifier)).toBe(false);
  expect(await q.getSession(session)).toBeUndefined();
 }finally{await engine.close();}
},30000);
