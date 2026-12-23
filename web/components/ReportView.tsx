import type { Finding, ScanReport, Severity } from '@auditor/shared';
import { FindingCard } from './FindingCard';
import {DastImportForm} from './DastImportForm';
import {isScanId} from '../lib/scanId';
import {PrintReport} from './PrintReport';

const severityOrder: Severity[] = ['critical', 'high', 'medium', 'low', 'info'];
export function ReportView({ report }: { report: ScanReport }) {
  const {scan}=report;
  const imported=report.findings.some(f=>f.ruleId==='dast.imported');
  const findings=report.findings.filter(f=>f.ruleId!=='dast.imported');
  const site=scan.kind==='site';
  const status = { queued: 'Waiting for worker', running: 'Scanning repository', done: 'Scan complete', failed: 'Scan failed' }[scan.status];
  const bySeverity = new Map<Severity, Finding[]>(severityOrder.map(s => [s, []]));
  for (const finding of findings) bySeverity.get(finding.severity)?.push(finding);
  return <>
    <div className="report-head"><div><p className="eyebrow">{imported?'Imported ZAP report':site?'Website homepage review':'Repository report'}</p><h1>{scan.repoUrl.replace('https://github.com/', '')}</h1>{scan.createdAt&&<p className="muted">Report created <time dateTime={scan.createdAt}>{scan.createdAt}</time></p>}</div><span className={`status ${scan.status}`} role="status">{imported?'Imported':status}</span></div>
    {isScanId(scan.id)&&(scan.status==='done'||scan.status==='failed')&&<div className="report-toolbar no-print"><PrintReport/></div>}
    <section className="panel report-summary"><div className="summary-heading"><div><p className="eyebrow">FINDINGS OVERVIEW</p><h2>{findings.length} total findings</h2></div><span className="muted">By severity</span></div>
    <div className="severity-bar" aria-hidden="true">{severityOrder.map(s=>{const count=bySeverity.get(s)?.length??0;return count>0?<span key={s} className={'bar-part '+s} style={{flexGrow:count}}/>:null;})}</div>
    <div className="severity-grid">{severityOrder.map(s => <div key={s} className={`severity-tile ${s}`}><span>{s}</span><strong>{bySeverity.get(s)?.length ?? 0}</strong></div>)}</div></section>
    {scan.status === 'failed' && <p className="error" role="alert">{scan.error ?? 'Scan could not be completed. Results may be partial.'}</p>}
    {scan.status === 'done' && findings.length === 0 && <div className="empty"><h2>{imported?'No supported alerts in the imported report':site?'No issues found in checked homepage headers':'No issues found by enabled scanners'}</h2><p>This result is not a guarantee of security.</p></div>}
    {(scan.status === 'queued' || scan.status === 'running') && <p>Results update automatically as the worker runs.</p>}
    {severityOrder.map(s => {
      const group = bySeverity.get(s) ?? [];
      return group.length > 0 && <section key={s} className="finding-group"><h2>{s} findings <span>{group.length}</span></h2>{group.map(f => <FindingCard key={f.id} finding={f}/>)}</section>;
    })}
    <p className="scope-note">{imported?'User-supplied ZAP report. Supported alert summaries only. Test execution, permission and completeness have not been independently verified.':site?'HTTPS homepage HEAD response only. Includes a certificate expiry reminder when available. No crawling, injection tests, authenticated content or redirects. Missing headers are review findings, not proof of exploitation.':'Static analysis only. Credential validity is not tested. Large files and nested archives may be excluded by scanner limits; findings can include false positives.'}</p>
    {site&&!imported&&scan.status==='done'&&isScanId(scan.id)&&<DastImportForm sourceId={scan.id}/>}
  </>;
}
