import type {ReactNode} from 'react';
import type { Finding } from '@auditor/shared';
export function FindingCard({ finding,children }: { finding: Finding;children?:ReactNode }) {
  return <article className="finding-card">
    <div className="finding-title"><h3>{finding.title}</h3><span className={`status ${finding.severity}`}>{finding.severity}</span></div>
    {finding.file && <code className="file-loc">{finding.file}{finding.line ? `:${finding.line}` : ''}</code>}
    <p className="rule-id">{finding.scanner} · {finding.ruleId}</p>
    {finding.evidence && <p>{finding.scanner === 'secrets' ? 'Redacted evidence' : 'Evidence'}: <code>{finding.evidence}</code></p>}
    {finding.explanation && <p>{finding.explanation}</p>}
    {finding.fix && <p><strong>Suggested fix:</strong> {finding.fix}</p>}
    {children}
  </article>;
}
