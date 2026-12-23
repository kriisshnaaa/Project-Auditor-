import {expect,test,vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
const {getSessionScan}=vi.hoisted(()=>({getSessionScan:vi.fn()}));
vi.mock('../../../auth',()=>({getSessionScan}));
import ScanPage from './page';
test('an owned report offers sign-out, not a misleading sign-in action',async()=>{
 const id='cca5f762-c316-4dc9-a5b0-72ca34c9be5f';
 getSessionScan.mockResolvedValue({scan:{id,repoUrl:'https://example.com',status:'done',kind:'site',createdAt:'2026-12-23'},findings:[]});
 const html=renderToStaticMarkup(await ScanPage({params:Promise.resolve({id})}));
 expect(html).toContain('action="/api/auth/logout"');
 expect(html).toContain('Sign out');
});
