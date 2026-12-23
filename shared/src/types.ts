export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';
export type ScanStatus = 'queued' | 'running' | 'done' | 'failed';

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
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ScanReport {
  scan: Scan;
  findings: Finding[];
}
