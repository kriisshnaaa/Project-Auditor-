import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
const mocks=vi.hoisted(()=>({user:vi.fn(),scans:vi.fn()}));
vi.mock('../../auth',()=>({getSessionUser:mocks.user}));
vi.mock('../../lib/db',()=>({getDatabase:()=>({queries:{listOwnedScans:mocks.scans}})}));
import Dashboard from './page';
beforeEach(()=>{mocks.user.mockReset();mocks.scans.mockReset();vi.stubEnv('AUDITOR_APP_ORIGIN','https://auditor.example');vi.stubEnv('GITHUB_CLIENT_ID','fixture');vi.stubEnv('GITHUB_CLIENT_SECRET','fixture');});
afterEach(()=>vi.unstubAllEnvs());
test('missing OAuth setup is explained without offering a broken sign-in link',async()=>{
 vi.stubEnv('GITHUB_CLIENT_SECRET','');
 mocks.user.mockResolvedValue(undefined);
 const html=renderToStaticMarkup(await Dashboard());
 expect(html).toContain('GitHub sign-in is not configured');
 expect(html).not.toContain('href="/api/auth/github"');
});
test('signed-out workspace offers sign in without querying private reports',async()=>{
 mocks.user.mockResolvedValue(undefined);
 const html=renderToStaticMarkup(await Dashboard());
 expect(html).toContain('Continue with GitHub');
 expect(html).toContain('href="/api/auth/github"');
 expect(mocks.scans).not.toHaveBeenCalled();
});
test('signed-in workspace renders only the owner data and authorization controls',async()=>{
 mocks.user.mockResolvedValue({accountId:'github:123',name:'Sample User'});
 mocks.scans.mockResolvedValue([{id:'fixture-report',repoUrl:'https://github.com/example/demo',status:'done',createdAt:'2026-12-22T00:00:00Z'}]);
 const html=renderToStaticMarkup(await Dashboard());
 expect(mocks.scans).toHaveBeenCalledWith('github:123');
 expect(html).toContain('Welcome, Sample User');
 expect(html).toContain('href="/scan/fixture-report"');
 expect(html).toContain('Website authorization');
 expect(html).toContain('Revoke all website access');
 expect(html).toContain('Sign out all devices');
 expect(html).toContain('Showing 1 of 1 recent reports');
 expect(html).toContain('review security headers on the HTTPS homepage');
});
test('history comparison offers existing completed report choices',async()=>{
 mocks.user.mockResolvedValue({accountId:'github:123',name:'Sample User'});
 mocks.scans.mockResolvedValue([
  {id:'cca5f762-c316-4dc9-a5b0-72ca34c9be5f',kind:'site',repoUrl:'https://example.com',status:'done',createdAt:'2026-12-22T00:00:00Z'},
  {id:'cca5f762-c316-4dc9-a5b0-72ca34c9be60',kind:'site',repoUrl:'https://example.com',status:'done',createdAt:'2026-12-23T00:00:00Z'},
 ]);
 const html=renderToStaticMarkup(await Dashboard());
 expect(html).toContain('Compare completed reports');
 expect(html).toContain('name="before"');
 expect(html).toContain('name="after"');
});
