import {afterEach,expect,test,vi} from 'vitest';
import {quotaPrincipal} from './rateLimit';
afterEach(()=>vi.unstubAllEnvs());
test('untrusted forwarding headers cannot partition anonymous quota',()=>{
 vi.stubEnv('AUDITOR_TRUST_PROXY_IP','0');
 const request=new Request('https://auditor.example',{headers:{'x-auditor-client-ip':'192.0.2.1','x-forwarded-for':'192.0.2.2'}});
 expect(quotaPrincipal(request)).toBe('anon:shared');
 expect(quotaPrincipal(request,'github:123')).toBe('account:github:123');
});
test('explicit trusted ingress partitions by canonical IP; invalid headers use shared quota',()=>{
 vi.stubEnv('AUDITOR_TRUST_PROXY_IP','1');
 const from=(ip:string)=>quotaPrincipal(new Request('https://auditor.example',{headers:{'x-auditor-client-ip':ip}}));
 expect(from('2001:db8::1')).toBe(from('2001:0db8:0:0:0:0:0:1'));
 expect(from('192.0.2.1')).not.toBe(from('192.0.2.2'));
 expect(from('192.0.2.1,192.0.2.2')).toBe('anon:shared');
});
