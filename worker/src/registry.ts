import type { Scanner } from '@auditor/shared';
import { secretsScanner } from '@auditor/shared/scanners/secrets';

export const SCANNERS: Scanner[] = [secretsScanner];
