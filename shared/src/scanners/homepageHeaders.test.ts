import {expect,test} from 'vitest';
import {assessHomepageHeaders} from './homepageHeaders';
test('each homepage configuration finding includes practical static guidance with no raw header values',()=>{
 const findings=assessHomepageHeaders({'content-type':'text/html','set-cookie':['session=private-value']});
 expect(findings).toHaveLength(6);
 for(const finding of findings){
  expect(finding.fix).toEqual(expect.any(String));
  expect(finding.fix?.length).toBeGreaterThan(15);
 }
 expect(JSON.stringify(findings)).not.toContain('private-value');
});
