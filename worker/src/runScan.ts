import { ScannerToolError, type ScanContext, type Scanner } from '@auditor/shared';
import type { ScanQueries } from '@auditor/shared/db';
import { RepoFetchError } from './fetchRepo.ts';

type LifecycleQueries = Pick<ScanQueries, 'getScan' | 'claimScan' | 'addFindings' | 'setStatus'>;
type ContextScope = (id: string, repoUrl: string, use: (ctx: ScanContext) => Promise<void>) => Promise<void>;

export function makeRunScan(queries: LifecycleQueries, scanners: Scanner[], withContext: ContextScope) {
  return async function runScan(scanId: string): Promise<void> {
    const report = await queries.getScan(scanId);
    if (!report || !await queries.claimScan(scanId)) return;
    const errors: string[] = [];
    try {
      await withContext(scanId, report.scan.repoUrl, async (ctx) => {
      for (const scanner of scanners) {
        try {
          const findings = await scanner.run(ctx);
          await queries.addFindings(scanId, findings);
        } catch (error) {
          // Never persist untrusted exception text; it may contain secrets.
          errors.push(scanner.id + (error instanceof ScannerToolError ? ' (' + error.reason + ')' : ''));
        }
      }
      });
    } catch (error) {
      errors.push(error instanceof RepoFetchError ? error.message : 'repository preparation');
    }
    if (errors.length) await queries.setStatus(scanId, 'failed', `Failed: ${errors.join(', ')}`);
    else await queries.setStatus(scanId, 'done');
  };
}
