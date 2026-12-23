export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';
export type ScanStatus = 'queued' | 'running' | 'done' | 'failed';

export const FINDING_REVIEW_STATUSES=['open','resolved','false-positive','accepted-risk'] as const;
export type FindingReviewStatus=typeof FINDING_REVIEW_STATUSES[number];
export type ReportMutationResult='updated'|'not-found'|'conflict';

export interface Finding {
  id: string;
  scanId: string;
  scanner: string;
  ruleId: string;
  severity: Severity;
  title: string;
  file?: string;
  line?: number;
  evidence?: string;
  explanation?: string;
  fix?: string;
  confidence: number;
  reviewStatus?: FindingReviewStatus;
}

export interface ScanContext {
  scanId: string;
  repoDir: string;
  owner: string;
  repo: string;
}

export interface Scanner {
  id: string;
  run(ctx: ScanContext): Promise<Finding[]>;
}

export interface Scan {
  id: string;
  repoUrl: string;
  kind?: 'repo' | 'site';
  status: ScanStatus;
  cancelRequested?: boolean;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ScanReport {
  scan: Scan;
  findings: Finding[];
}
