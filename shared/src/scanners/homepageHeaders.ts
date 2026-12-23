import type {IncomingHttpHeaders} from 'node:http';
import type {Severity} from '../types.ts';

export type HeaderFinding = {ruleId:string;title:string;severity:Severity;confidence:number};
export function assessHomepageHeaders(headers:IncomingHttpHeaders):HeaderFinding[]{
 const findings:HeaderFinding[]=[];
 const add=(ruleId:string,title:string,severity:Severity,confidence:number)=>findings.push({ruleId:'live.'+ruleId,title,severity,confidence});
 if(!String(headers['content-security-policy']??'').trim())add('missing-csp','Content-Security-Policy header missing','low',1);
 if(!headers['strict-transport-security']?.trim()||/\bmax-age\s*=\s*0\b/i.test(headers['strict-transport-security']))add('missing-hsts','Strict-Transport-Security missing or disabled','low',1);
 if(String(headers['x-content-type-options']??'').trim().toLowerCase()!=='nosniff')add('missing-xcto','X-Content-Type-Options nosniff missing','low',1);
 const html=/^(?:text\/html|application\/xhtml\+xml)(?:\s*;|$)/i.test(headers['content-type']??'');
 const framePolicy=/(?:^|;)\s*frame-ancestors\s+[^;\s]/i.test(String(headers['content-security-policy']??''));
 const frameHeader=/^(?:deny|sameorigin)$/i.test(String(headers['x-frame-options']??'').trim());
 if(html&&!framePolicy&&!frameHeader)add('missing-frame-protection','HTML response lacks recognized anti-framing headers; review clickjacking risk','low',0.8);
 const cookies=(headers['set-cookie']??[]).map(cookie=>cookie.split(';').slice(1).map(attr=>attr.trim().toLowerCase()));
 if(cookies.some(attrs=>!attrs.includes('secure')))add('cookie-secure','At least one response cookie lacks Secure','medium',1);
 if(cookies.some(attrs=>!attrs.includes('httponly')))add('cookie-httponly','At least one response cookie lacks HttpOnly; review if intentional','low',1);
 return findings;
}
