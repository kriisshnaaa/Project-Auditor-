import type { Scanner, Complete, ScanContext } from '@auditor/shared';
import { secretsScanner } from '@auditor/shared/scanners/secrets';

import { depsScanner } from '@auditor/shared/scanners/deps';

import { phantomPackagesScanner } from '@auditor/shared/scanners/phantomPackages';

import { semgrepScanner } from '@auditor/shared/scanners/semgrep';

import {makeAuthzReviewer} from '@auditor/shared/scanners/authz';

export function makeScanners(makeComplete?:(ctx:ScanContext)=>Complete|undefined):Scanner[]{
 return [secretsScanner,depsScanner,phantomPackagesScanner,semgrepScanner,{id:'llm-authz',run:ctx=>makeAuthzReviewer(makeComplete?.(ctx)).run(ctx)}];
}
export const SCANNERS=makeScanners();
