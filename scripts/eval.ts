import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withSyntheticFixture } from '../fixtures/materialize.ts';
import { makeScanners } from '../worker/src/registry.ts';
import { makeDepsScanner } from '../shared/src/scanners/deps.ts';
import { makePhantomScanner } from '../shared/src/scanners/phantomPackages.ts';
import type { Finding } from '../shared/src/types.ts';
type Expected=Record<string,{expected:string[]}>;
const fixtureRoot=fileURLToPath(new URL('../fixtures/',import.meta.url));
const scanners=['secrets','deps','phantom-packages','semgrep','llm-authz'];
const scannerFor=(id:string)=>id.startsWith('authz.')?'llm-authz':id.startsWith('ai.')?'semgrep':id.startsWith('phantom.')?'phantom-packages':/^(GHSA|CVE|PYSEC|OSV|MAL)-/.test(id)?'deps':'secrets';
export function validateExpected(value:unknown):Expected{
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid expected fixture map');
 const entries=Object.entries(value);
 for(const [key,val] of entries){
  if(!/^[a-z0-9][a-z0-9-]*$/.test(key)||!val||typeof val!=='object'||Object.keys(val).length!==1||!Array.isArray(val.expected)||val.expected.some((x:unknown)=>typeof x!=='string'||!/^[-A-Za-z0-9.]+$/.test(x))||new Set(val.expected).size!==val.expected.length)throw new Error('Invalid fixture label: '+key);
 }
 if(!Object.hasOwn(value,'clean-app')||(value as Expected)['clean-app']?.expected.length)throw new Error('Clean fixture must have no expected findings');
 return value as Expected;
}
export function score(expected:Expected,observed:Record<string,Finding[]>){
 const totals=new Map(scanners.map(scanner=>[scanner,{scanner,tp:0,fp:0,fn:0}]));
 let cleanViolations=0;
 for(const [fixture,labels] of Object.entries(expected)){
  const found=observed[fixture]??[];
  if(fixture==='clean-app')cleanViolations+=found.filter(f=>['critical','high','medium'].includes(f.severity)).length;
  for(const scanner of scanners){
   const row=totals.get(scanner)!;
   const actual=new Set(found.filter(f=>f.scanner===scanner&&f.severity!=='info').map(f=>f.ruleId));
   const wanted=new Set(labels.expected.filter(id=>scannerFor(id)===scanner));
   for(const id of actual)if(wanted.has(id))row.tp++;else row.fp++;
   for(const id of wanted)if(!actual.has(id))row.fn++;
  }
 }
 return {rows:[...totals.values()].map(r=>({...r,precision:r.tp+r.fp?r.tp/(r.tp+r.fp):null,recall:r.tp+r.fn?r.tp/(r.tp+r.fn):null})),cleanViolations};
}
export function hasIncompleteCoverage(findings:Finding[]){
 return findings.some(f=>f.severity==='info'&&/unavailable|unreadable|limit|manifest|incomplete/.test(f.ruleId));
}
async function main(){
 const gate=process.argv.includes('--gate');
 const expectedPath=gate?join(fixtureRoot,'expected.json'):(process.argv[2]??join(fixtureRoot,'expected.json'));
 const expected=validateExpected(JSON.parse(await readFile(expectedPath,'utf8')));
 const snapshot=JSON.parse(await readFile(join(fixtureRoot,'osv-snapshot.json'),'utf8')) as Record<string,unknown>;
 const deps=makeDepsScanner(async(_url,options)=>{
  const q=JSON.parse(String(options.body));const key=q.package.name+'@'+q.version;
  if(!Object.hasOwn(snapshot,key))throw new Error('Missing advisory snapshot: '+key);
  return Response.json(snapshot[key]);
 });
 // Controlled historical registry outcomes, not claims of present registry state.
 const phantom=makePhantomScanner(async url=>{
  if(url.endsWith('/auditor-fixture-nonexistent-8d39f27a'))return new Response(null,{status:404});
  if(/\/(express|lodash)$/.test(url))return Response.json({time:{created:'2010-01-01T00:00:00Z'}});
  if(/\/(requests|flask)\/json$/.test(url))return Response.json({releases:{'1':[{upload_time_iso_8601:'2010-01-01T00:00:00Z'}]}});
  throw new Error('Unknown fixture registry package');
 },()=>Date.parse('2026-12-19T00:00:00Z'));
 const active=makeScanners(()=>async()=>({verdict:'potential-idor',confidence:.85})).map(s=>s.id==='deps'?deps:s.id==='phantom-packages'?phantom:s);
 const observed:Record<string,Finding[]>={};
 let incomplete=false;
 for(const fixture of Object.keys(expected)){
  const hits:Finding[]=[];
  const source=join(fixtureRoot,fixture);
  const scan=async(repoDir:string)=>{
   for(const scanner of active){
    try{const findings=await scanner.run({scanId:'eval',repoDir,owner:'fixture',repo:fixture});hits.push(...findings);if(hasIncompleteCoverage(findings))incomplete=true;}
    catch{console.error('Scanner failed:',fixture,scanner.id);incomplete=true;}
   }
  };
  const templateFiles=fixture==='nextjs-exposed-key'?['.env.example']:fixture==='flask-debug'?['app.py']:[];
  if(templateFiles.length)await withSyntheticFixture(source,templateFiles,scan);else await scan(source);
  observed[fixture]=hits;
  console.log(fixture+': '+hits.filter(f=>f.severity!=='info').map(f=>f.ruleId).join(', '));
 }
 const report=score(expected,observed);
 console.log('Synthetic fixture-level unique rule metrics; OSV snapshot + controlled registry outcomes; local analyzers real; authz classification uses a mock, not a real model.');
 console.table(report.rows.map(r=>({...r,precision:r.precision===null?'n/a':(r.precision*100).toFixed(1)+'%',recall:r.recall===null?'n/a':(r.recall*100).toFixed(1)+'%'})));
 console.log('Clean fixture medium+ findings:',report.cleanViolations);
 if(incomplete||report.cleanViolations)process.exitCode=1;
 if(gate){
  const recall=report.rows.find(r=>r.scanner==='semgrep')?.recall??0;
  const clean=observed['clean-app']?.length??Infinity;
  const authzRecall=report.rows.find(r=>r.scanner==='llm-authz')?.recall??0;
  if(recall<0.8||authzRecall<0.8||clean!==0||incomplete){console.error('Fixture gate failed: rule recall, clean fixture or coverage');process.exitCode=1;}
  else console.log('Fixture gate passed: Semgrep and mock-authz recall >=80%, clean fixture 0, no reported analysis limits.');
 }
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{console.error(e instanceof Error?e.message:'Evaluation failed');process.exitCode=1;});
