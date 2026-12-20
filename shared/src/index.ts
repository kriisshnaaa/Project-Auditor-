export const APP_NAME = 'AI App Security Auditor';
export const CONTRACT_VERSION = '0.1.0';
export type { Severity, ScanStatus, Finding, ScanContext, Scanner, Scan, ScanReport } from './types.ts';

export { parseGithubUrl } from './github.ts';
export { ScannerToolError } from './scannerError.ts';

export { explainFindings, type Complete } from './llm/explain.ts';
