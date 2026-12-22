import { beforeEach, expect, test, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
const mocks=vi.hoisted(()=>({user:vi.fn(),scans:vi.fn()}));
vi.mock('../../auth',()=>({getSessionUser:mocks.user}));
vi.mock('../../lib/db',()=>({getDatabase:()=>({queries:{listOwnedScans:mocks.scans}})}));
import Dashboard from './page';
beforeEach(()=>{mocks.user.mockReset();mocks.scans.mockReset();});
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
 expect(html).toContain('This creates an authorization record, not a scan.');
});
