import type { ScanContext, Scanner } from '@auditor/shared';
import type { ScanQueries } from '@auditor/shared/db';

type LifecycleQueries = Pick<ScanQueries, 'getScan' | 'claimScan' | 'addFindings' | 'setStatus'>;
type ContextFactory = (id: string, repoUrl: string) => Promise<ScanContext>;

export function makeRunScan(queries: LifecycleQueries, scanners: Scanner[], createContext: ContextFactory) {
  return async function runScan(scanId: string): Promise<void> {
    const report = await queries.getScan(scanId);
    if (!report || !await queries.claimScan(scanId)) return;
    const errors: string[] = [];
    try {
      const ctx = await createContext(scanId, report.scan.repoUrl);
      for (const scanner of scanners) {
        try {
          const findings = await scanner.run(ctx);
          await queries.addFindings(scanId, findings);
        } catch {
          // Never persist untrusted exception text; it may contain secrets.
          errors.push(scanner.id);
        }
      }
    } catch {
      errors.push('repository preparation');
    }
    if (errors.length) await queries.setStatus(scanId, 'failed', `Failed: ${errors.join(', ')}`);
    else await queries.setStatus(scanId, 'done');
  };
}
