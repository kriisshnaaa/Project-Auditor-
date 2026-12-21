import {afterAll,beforeAll,expect,test} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {drizzle} from 'drizzle-orm/pglite';
import {readFile} from 'node:fs/promises';
import {createQueries,type ScanQueries} from './queries';
let engine:PGlite,q:ScanQueries;
beforeAll(async()=>{
 engine=new PGlite();
 await engine.exec(await readFile(new URL('../../migrations/0006_rate_limits.sql',import.meta.url),'utf8'));
 q=createQueries(drizzle(engine));
},30000);
afterAll(async()=>{await engine?.close();});
test('concurrent attempts share a single hourly limit and the sixth is denied',async()=>{
 const results=await Promise.all(Array.from({length:12},()=>q.consumeScanQuota('anon:test')));
 expect(results.filter(Boolean)).toHaveLength(5);
 expect(await q.consumeScanQuota('anon:test')).toBe(false);
 expect(await q.consumeScanQuota('anon:other')).toBe(true);
});
test('expiry resets a window without allowing failed attempts to extend it',async()=>{
 for(let i=0;i<5;i++)expect(await q.consumeScanQuota('anon:expired')).toBe(true);
 expect(await q.consumeScanQuota('anon:expired')).toBe(false);
 await engine.exec("UPDATE scan_rate_limits SET expires_at = now() - interval '1 second' WHERE scope = 'anon:expired'");
 expect(await q.consumeScanQuota('anon:expired')).toBe(true);
});
test('global quota caps distinct accounts and denied principal attempts do not consume it',async()=>{
 await engine.exec('DELETE FROM scan_rate_limits');
 for(let i=0;i<5;i++)expect(await q.consumeScanQuota('anon:limited')).toBe(true);
 for(let i=0;i<10;i++)expect(await q.consumeScanQuota('anon:limited')).toBe(false);
 for(let i=0;i<55;i++)expect(await q.consumeScanQuota('account:github:'+i)).toBe(true);
 expect(await q.consumeScanQuota('account:github:100')).toBe(false);
});
