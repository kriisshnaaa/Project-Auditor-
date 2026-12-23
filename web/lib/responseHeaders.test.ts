import {expect,test} from 'vitest';
import {applicationHeaders} from './responseHeaders';
test('all pages have framing and referrer protection; report routes are private',()=>{
 const routes=applicationHeaders();
 const baseline=Object.fromEntries(routes[0]!.headers.map(({key,value})=>[key,value]));
 expect(baseline['X-Frame-Options']).toBe('DENY');
 expect(baseline['Content-Security-Policy']).toContain("frame-ancestors 'none'");
 expect(baseline['X-Content-Type-Options']).toBe('nosniff');
 expect(baseline['Referrer-Policy']).toBe('no-referrer');
 for(const source of ['/dashboard','/scan/:path*','/api/:path*']){
  const headers=routes.find(route=>route.source===source)?.headers;
  expect(headers).toContainEqual({key:'Cache-Control',value:'private, no-store, max-age=0'});
  expect(headers).toContainEqual({key:'X-Robots-Tag',value:'noindex, nofollow, noarchive'});
 }
});
