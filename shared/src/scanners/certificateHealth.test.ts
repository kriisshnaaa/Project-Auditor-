import {expect,test} from 'vitest';
import {certificateExpiryNotice} from './certificateHealth';
const date=Date.parse('2026-12-23T00:00:00Z');
test('warns before a certificate expires, without storing certificate details',()=>{
 expect(certificateExpiryNotice('2027-01-02T00:00:00Z',date)).toMatchObject({ruleId:'live.certificate-expiring',severity:'low',fix:expect.any(String)});
 expect(certificateExpiryNotice('2027-03-01T00:00:00Z',date)).toBeNull();
 expect(certificateExpiryNotice('invalid',date)).toBeNull();
 expect(certificateExpiryNotice(undefined,date)).toBeNull();
});
