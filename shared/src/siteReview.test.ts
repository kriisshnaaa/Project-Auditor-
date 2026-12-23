import {beforeAll,afterAll,expect,test,vi} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {drizzle} from 'drizzle-orm/pglite';
import {readFile} from 'node:fs/promises';
import {createQueries,type ScanQueries} from './db/queries';
import {makeDomainVerifier} from './verify';
import {makeScopeAuthorization} from './scope';
import {makeSiteReview,homepageRequestOptions} from './siteReview';

let db:PGlite,q:ScanQueries;
beforeAll(async()=>{
 db=new PGlite();
 for(const file of ['0001_scans.sql','0003_domain_verifications.sql','0004_scan_ownership.sql','0007_scope_authorizations.sql'])await db.exec(await readFile(new URL('../migrations/'+file,import.meta.url),'utf8'));
 q=createQueries(drizzle(db));
},30000);
afterAll(async()=>db?.close());
const domain='example.com',owner='github:50';
async function setup(paths=['/']){
 const proof={value:''};
 const verifier=makeDomainVerifier(q,async()=>proof.value);
 proof.value=(await verifier.createVerification(owner,domain)).token;
 const scope=makeScopeAuthorization(q,verifier);
 const grant=(await scope.create(owner,{domain,paths,confirmed:true}))!;
 const resolve=vi.fn(async()=>[{address:'8.8.8.8',family:4}]);
 const fetchProof=vi.fn(async()=>proof.value);
 const homepage=vi.fn(async():Promise<{status:number;headers:{'content-type':string;'set-cookie':string[]};certificateValidTo?:string}>=>({status:200,headers:{'content-type':'text/html','set-cookie':['session=private-value']}}));
 return {grant,proof,scope,resolve,fetchProof,homepage,review:makeSiteReview(q,{resolve,proof:fetchProof,homepage})};
}
test('only a pinned HTTPS HEAD to the homepage, never a user-provided path',()=>{
 expect(homepageRequestOptions(domain,'8.8.8.8')).toMatchObject({hostname:'8.8.8.8',servername:domain,path:'/',port:443,method:'HEAD',rejectUnauthorized:true,agent:false});
 expect(()=>homepageRequestOptions(domain,'127.0.0.1')).toThrow();
});
test('verified scope -> bounded review -> private persisted report, without raw cookies or worker job',async()=>{
 const x=await setup();
 expect(await x.review('github:51',x.grant.id)).toBeNull();
 expect(x.resolve).not.toHaveBeenCalled();
 const id=(await x.review(owner,x.grant.id))!;
 expect(x.resolve).toHaveBeenCalledTimes(1);
 expect(x.fetchProof).toHaveBeenCalledExactlyOnceWith(domain,'8.8.8.8');
 expect(x.homepage).toHaveBeenCalledExactlyOnceWith(domain,'8.8.8.8');
 const report=await q.getOwnedScan(id,owner);
 expect(report?.scan).toMatchObject({kind:'site',status:'done',repoUrl:'https://example.com'});
 expect(report?.findings.map(f=>f.ruleId)).toContain('live.missing-csp');
 expect(JSON.stringify(report)).not.toContain('private-value');
 expect(await q.getVisibleScan(id)).toBeNull();
 expect(await q.getOwnedScan(id,'github:51')).toBeNull();
 expect(await q.claimScan(id)).toBe(false);
 expect((await q.listOwnedScans(owner)).map(x=>x.id)).toContain(id);
});
test('missing path, removed proof, private DNS, and revoked scope stop before homepage',async()=>{
 const noRoot=await setup(['/docs']);
 expect(await noRoot.review(owner,noRoot.grant.id)).toBeNull();
 expect(noRoot.resolve).not.toHaveBeenCalled();
 const x=await setup();
 const original=x.proof.value;
 x.proof.value='removed';
 expect(await x.review(owner,x.grant.id)).toBeNull();
 x.proof.value=original;
 x.resolve.mockResolvedValueOnce([{address:'127.0.0.1',family:4}]);
 expect(await x.review(owner,x.grant.id)).toBeNull();
 await x.scope.revoke(owner,x.grant.id);
 expect(await x.review(owner,x.grant.id)).toBeNull();
 expect(x.homepage).not.toHaveBeenCalled();
});
test('non-successful homepage responses never produce a clean report',async()=>{
 const x=await setup();
 x.homepage.mockResolvedValueOnce({status:302,headers:{'content-type':'text/html','set-cookie':[]}});
 const id=(await x.review(owner,x.grant.id))!;
 expect(await q.getOwnedScan(id,owner)).toMatchObject({scan:{status:'failed',error:expect.stringContaining('No redirect followed')},findings:[]});
 expect(x.homepage).toHaveBeenCalledTimes(1);
});
test('revocation during proof or during response prevents unauthorized review persistence',async()=>{
 const x=await setup();
 x.fetchProof.mockImplementationOnce(async()=>{await x.scope.revoke(owner,x.grant.id);return x.proof.value;});
 expect(await x.review(owner,x.grant.id)).toBeNull();
 expect(x.homepage).not.toHaveBeenCalled();
 const y=await setup();
 y.homepage.mockImplementationOnce(async()=>{await y.scope.revoke(owner,y.grant.id);return {status:200,headers:{'content-type':'text/html','set-cookie':[]}};});
 expect(await y.review(owner,y.grant.id)).toBeNull();
});

test('an imported DAST report is an offline, private terminal report tied to an owned site review',async()=>{
 const x=await setup();
 const source=(await x.review(owner,x.grant.id))!;
 const raw=JSON.stringify({site:[{'@name':'https://example.com',alerts:[{pluginid:'40018',confidence:'2',riskcode:'3',instances:[{uri:'https://example.com/?private=secret',attack:'private-payload'}]}]}]});
 expect(await q.importDastReport('github:51',source,raw)).toEqual({status:'not-found'});
 expect(await q.importDastReport(owner,source,raw.replaceAll('example.com','other.com'))).toEqual({status:'invalid'});
 const result=await q.importDastReport(owner,source,raw);
 expect(result.status).toBe('created');
 if(result.status!=='created')throw Error('Expected import');
 const imported=await q.getOwnedScan(result.id,owner);
 expect(imported?.scan).toMatchObject({kind:'site',status:'done',repoUrl:'https://example.com'});
 expect(imported?.findings.map(f=>f.ruleId)).toEqual(expect.arrayContaining(['dast.imported','dast.sql-injection']));
 expect(JSON.stringify(imported)).not.toMatch(/private-payload|private=secret/);
 expect(await q.getOwnedScan(result.id,'github:51')).toBeNull();
 expect(await q.claimScan(result.id)).toBe(false);
 const empty=await q.importDastReport(owner,source,JSON.stringify({site:[{'@name':'https://example.com',alerts:[]}]}));
 if(empty.status!=='created')throw Error('Expected empty import');
 expect((await q.getOwnedScan(empty.id,owner))?.findings.map(f=>f.ruleId)).toEqual(['dast.imported']);
});
test('existing homepage response can include a certificate expiry reminder without additional requests',async()=>{
 const x=await setup();
 const expiry=new Date(Date.now()+7*86400000).toUTCString();
 x.homepage.mockResolvedValueOnce({status:200,headers:{'content-type':'text/html','set-cookie':[]},certificateValidTo:expiry});
 const id=(await x.review(owner,x.grant.id))!;
 const report=await q.getOwnedScan(id,owner);
 expect(report?.findings).toEqual(expect.arrayContaining([expect.objectContaining({ruleId:'live.certificate-expiring',severity:'low'})]));
 expect(JSON.stringify(report)).not.toContain(expiry);
 expect(x.fetchProof).toHaveBeenCalledTimes(1);
 expect(x.homepage).toHaveBeenCalledTimes(1);
});
test('configuration review is offline, scoped, private and terminal',async()=>{
 const x=await setup();
 const source=(await x.review(owner,x.grant.id))!;
 const {siteConfigTemplate,siteConfigCoverage}=await import('./scanners/siteConfig.ts');
 const input=siteConfigTemplate('https://example.com');
 input.pages.push({...input.pages[0]!,cookies:'review'});
 const raw=JSON.stringify(input);
 expect(await q.importSiteConfig('github:51',source,raw)).toEqual({status:'not-found'});
 expect(await q.importSiteConfig(owner,source,raw.replace('example.com','other.com'))).toEqual({status:'invalid'});
 const result=await q.importSiteConfig(owner,source,raw);
 if(result.status!=='created')throw Error('Expected import');
 const report=await q.getOwnedScan(result.id,owner);
 expect(report?.scan).toMatchObject({status:'done',kind:'site',repoUrl:'https://example.com'});
 expect(siteConfigCoverage(report!.findings)).toHaveLength(2);
 expect(report?.findings).toEqual(expect.arrayContaining([expect.objectContaining({ruleId:'site-config.cookies',file:'Page 2'})]));
 expect(await q.getVisibleScan(result.id)).toBeNull();
 expect(await q.getOwnedScan(result.id,'github:51')).toBeNull();
 expect(await q.claimScan(result.id)).toBe(false);
 expect(x.homepage).toHaveBeenCalledTimes(1);
 expect(x.fetchProof).toHaveBeenCalledTimes(1);
});
