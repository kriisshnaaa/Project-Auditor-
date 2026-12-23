import {expect,test} from 'vitest';
import {normalizeSiteConfig,siteConfigCoverage,siteConfigTemplate,SITE_CONFIG_CONTROLS} from './siteConfig.ts';
const context={scanId:'fixture',domain:'example.com'};
const raw=(pages:unknown[])=>JSON.stringify({version:1,origin:'https://example.com',pages});
test('owner evidence records review, pass, unknown and inapplicable independently',()=>{
 const page={...siteConfigTemplate('https://example.com').pages[0],https:'pass',cookies:'review',integrity:'na'};
 const rows=normalizeSiteConfig(raw([page,siteConfigTemplate('https://example.com').pages[0]]),context);
 expect(rows.filter(r=>r.ruleId==='site-config.cookies')).toHaveLength(1);
 expect(siteConfigCoverage(rows)).toEqual([
  {page:1,pass:1,review:1,unknown:SITE_CONFIG_CONTROLS.length-3,na:1},
  {page:2,pass:0,review:0,unknown:SITE_CONFIG_CONTROLS.length,na:0},
 ]);
 expect(rows.filter(r=>r.ruleId==='site-config.imported')).toHaveLength(1);
});
test('rejects unexpected data, missing controls, non-owner origin and oversized manifests',()=>{
 const page=siteConfigTemplate('https://example.com').pages[0];
 for(const bad of [raw([]),raw(Array(21).fill(page)),raw([{...page,secret:'private'}]),raw([{...page,https:'yes'}]),raw([{}]),raw([page]).replace('example.com','other.com'),raw([page]).replace('"version":1','"version":2'),'x'.repeat(1024*1024+1)]){
  expect(()=>normalizeSiteConfig(bad,context)).toThrow();
 }
});
test('ignores malformed coverage marker instead of misrepresenting a pass',()=>{
 const rows=normalizeSiteConfig(raw([siteConfigTemplate('https://example.com').pages[0]]),context);
 const marker=rows.find(r=>r.ruleId==='site-config.page')!;
 expect(siteConfigCoverage([{...marker,evidence:'{"page":1,"pass":999,"review":0,"unknown":0,"na":0}'}])).toEqual([]);
});
