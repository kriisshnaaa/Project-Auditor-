import { ScannerToolError, explainFindings, type Complete, type Finding, type ScanContext, type Scanner } from '@auditor/shared';
import type { ScanQueries } from '@auditor/shared/db';
import { RepoFetchError } from './fetchRepo.ts';

type LifecycleQueries = Pick<ScanQueries, 'getScan' | 'claimScan' | 'addFindings' | 'updateExplanations' | 'setStatus'>;
type ContextScope = (id: string, repoUrl: string, use: (ctx: ScanContext) => Promise<void>) => Promise<void>;

export function makeClaimedScan(queries: Pick<LifecycleQueries,'addFindings'|'updateExplanations'>, scanners: Scanner[], withContext: ContextScope, makeComplete?: (ctx:ScanContext)=>Complete|undefined) {
  return async function runClaimedScan(scanId:string,repoUrl:string):Promise<{status:'done'|'failed';error?:string}> {
    const errors: string[] = [];
    try {
      await withContext(scanId, repoUrl, async (ctx) => {
      const persisted:Finding[]=[];
      for (const scanner of scanners) {
        try {
          const findings = await scanner.run(ctx);
          await queries.addFindings(scanId, findings);
          persisted.push(...findings);
        } catch (error) {
          // Never persist untrusted exception text; it may contain secrets.
          errors.push(scanner.id + (error instanceof ScannerToolError ? ' (' + error.reason + ')' : ''));
        }
      }
      try {
        const enriched=await explainFindings(persisted,ctx,makeComplete?.(ctx));
        const changed=enriched.filter((row,i)=>row.explanation!==persisted[i]?.explanation||row.fix!==persisted[i]?.fix);
        if(changed.length)await queries.updateExplanations(scanId,changed);
      }catch{/* Original findings have already been persisted; optional enrichment is non-fatal. */}
      });
    } catch (error) {
      errors.push(error instanceof RepoFetchError ? error.message : 'repository preparation');
    }
    return errors.length?{status:'failed',error:`Failed: ${errors.join(', ')}`}:{status:'done'};
  };
}

export function makeRunScan(queries:LifecycleQueries,scanners:Scanner[],withContext:ContextScope,makeComplete?:(ctx:ScanContext)=>Complete|undefined){
 const runClaimed=makeClaimedScan(queries,scanners,withContext,makeComplete);
 return async (scanId:string)=>{
  const report=await queries.getScan(scanId);
  if(!report||!await queries.claimScan(scanId))return;
  const result=await runClaimed(scanId,report.scan.repoUrl);
  await queries.setStatus(scanId,result.status,result.error);
 };
}
