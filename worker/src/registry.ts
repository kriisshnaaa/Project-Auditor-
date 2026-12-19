import type { Scanner } from '@auditor/shared';
import { secretsScanner } from '@auditor/shared/scanners/secrets';

import { depsScanner } from '@auditor/shared/scanners/deps';

import { phantomPackagesScanner } from '@auditor/shared/scanners/phantomPackages';

export const SCANNERS: Scanner[] = [secretsScanner, depsScanner, phantomPackagesScanner];
