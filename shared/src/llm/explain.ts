import type { Finding, ScanContext, Severity } from '../types.ts';
export type Complete = (prompt:string)=>Promise<unknown>;
type Explanation = {explanation:string;fix:string};
const rank:Record<Severity,number>={critical:0,high:1,medium:2,low:3,info:4};
const patterns:Record<string,string>={
 'ai.client-exposed-secret':'A privileged credential may be exposed in frontend environment configuration.',
 'ai.cors-wildcard-credentials':'Wildcard cross-origin access is configured with credentials.',
 'ai.sql-concat':'Request input is concatenated into SQL instead of parameterized.',
 'ai.debug-enabled':'Flask debug mode is enabled.',
 'ai.jwt-no-verify':'JWT claims are decoded without verifying the signature at this call site.',
};
function category(f:Finding):string|undefined{
 if(f.severity==='info')return;
 if(f.scanner==='secrets')return 'A potential exposed credential was detected; its validity is unknown.';
 if(f.scanner==='deps')return 'A known vulnerability advisory affects an exact dependency version.';
 if(f.scanner==='phantom-packages')return f.ruleId==='phantom.missing'?'A package is absent from a public registry; it may be a typo or non-public.':f.ruleId==='phantom.recent'?'A dependency was recently published; newness alone is not malicious.':undefined;
 if(f.scanner==='semgrep'&&Object.hasOwn(patterns,f.ruleId))return patterns[f.ruleId];
}
function fallback(f:Finding):Finding{
 const signal=category(f);
 return {...f,explanation:f.explanation??signal??'Review the finding and its evidence; automated checks can be incomplete.',fix:f.fix??(f.scanner==='secrets'?'Revoke or rotate any real exposed credential and store replacements securely.':'Review the relevant configuration or dependency before making changes.')};
}
function valid(value:unknown):value is Explanation{
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 const v=value as Record<string,unknown>;
 return Object.keys(v).length===2&&[v.explanation,v.fix].every(s=>typeof s==='string'&&s.trim().length>0&&s.length<=2000);
}
export async function explainFindings(findings:Finding[], _ctx:ScanContext, complete?:Complete):Promise<Finding[]> {
 const result=findings.map(fallback);
 if(!complete)return result;
 const candidates=result.map((f,index)=>({f,index})).sort((a,b)=>rank[a.f.severity]-rank[b.f.severity]).slice(0,20);
 for(const {f,index} of candidates){
  const signal=category(f);
  if(!signal)continue;
  // Only fixed, trusted category descriptions leave this boundary. No evidence, code, paths or repo metadata.
  try{
   const suggestion=await complete('Explain this potential security finding to a beginner. Give a defensive fix, avoid unverified claims or exploit steps, and return JSON with explanation and fix strings. Finding: '+signal);
   if(valid(suggestion))result[index]={...f,explanation:f.explanation+'\nAI explanation: '+suggestion.explanation.trim(),fix:f.fix+'\nAI suggestion: '+suggestion.fix.trim()};
  }catch{/* Optional explanation must not prevent a completed scan. */}
 }
 return result;
}
