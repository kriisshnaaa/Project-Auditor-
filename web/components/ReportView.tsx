import {isReportMetadata,siteConfigCoverage,type Finding,type ScanReport,type Severity} from '@auditor/shared';
import {SiteConfigForm} from './SiteConfigForm';
import {SiteEvidenceImportForm} from './SiteEvidenceImportForm';
import {SiteConfigSummary} from './SiteConfigSummary';
import { FindingCard } from './FindingCard';
import {DastImportForm} from './DastImportForm';
import {isScanId} from '../lib/scanId';
import {PrintReport} from './PrintReport';

const severityOrder: Severity[] = ['critical', 'high', 'medium', 'low', 'info'];
export function ReportView({ report }: { report: ScanReport }) {
  const {scan}=report;
  const imported=report.findings.some(f=>f.ruleId==='dast.imported');
  const measurement=report.findings.some(f=>f.ruleId==='site-evidence.imported');
  const configuration=measurement||report.findings.some(f=>f.ruleId==='site-config.imported');
  const findings=report.findings.filter(f=>!isReportMetadata(f.ruleId));
  const site=scan.kind==='site';
  const status = { queued: 'Waiting for worker', running: 'Scanning repository', done: 'Scan complete', failed: 'Scan failed' }[scan.status];
  const bySeverity = new Map<Severity, Finding[]>(severityOrder.map(s => [s, []]));
  for (const finding of findings) bySeverity.get(finding.severity)?.push(finding);
  return <>
    <div className="report-head"><div><p className="eyebrow">{measurement?'Owner measurement review':configuration?'Owner configuration review':imported?'Imported ZAP report':site?'Website homepage review':'Repository report'}</p><h1>{scan.repoUrl.replace('https://github.com/', '')}</h1>{scan.createdAt&&<p className="muted">Report created <time dateTime={scan.createdAt}>{scan.createdAt}</time></p>}</div><span className={`status ${scan.status}`} role="status">{measurement?'Analyzed':configuration?'Recorded':imported?'Imported':status}</span></div>
    {isScanId(scan.id)&&(scan.status==='done'||scan.status==='failed')&&<div className="report-toolbar no-print"><PrintReport/></div>}
    {configuration&&<SiteConfigSummary pages={siteConfigCoverage(report.findings)} measurement={measurement}/>}
    {!configuration&&<section className="panel report-summary"><div className="summary-heading"><div><p className="eyebrow">FINDINGS OVERVIEW</p><h2>{findings.length} {configuration?'controls marked for review':'total findings'}</h2></div><span className="muted">By severity</span></div>
    <div className="severity-bar" aria-hidden="true">{severityOrder.map(s=>{const count=bySeverity.get(s)?.length??0;return count>0?<span key={s} className={'bar-part '+s} style={{flexGrow:count}}/>:null;})}</div>
    <div className="severity-grid">{severityOrder.map(s => <div key={s} className={`severity-tile ${s}`}><span>{s}</span><strong>{bySeverity.get(s)?.length ?? 0}</strong></div>)}</div></section>}
    {scan.status === 'failed' && <p className="error" role="alert">{scan.error ?? 'Scan could not be completed. Results may be partial.'}</p>}
    {scan.status === 'done' && findings.length === 0 && <div className="empty"><h2>{configuration?'No controls marked for review':imported?'No supported alerts in the imported report':site?'No issues found in checked homepage headers':'No issues found by enabled scanners'}</h2><p>This result is not a guarantee of security.</p></div>}
    {(scan.status === 'queued' || scan.status === 'running') && <p>Results update automatically as the worker runs.</p>}
    {severityOrder.map(s => {
      const group = bySeverity.get(s) ?? [];
      return group.length > 0 && <section key={s} className="finding-group"><h2>{configuration?'Controls marked for review':s+' findings'} <span>{group.length}</span></h2>{group.map(f => <FindingCard key={f.id} finding={f}/>)}</section>;
    })}
    <p className="scope-note">{measurement?'Offline evaluation of owner-supplied aggregate measurements. No live pages were requested, and source observations have not been independently verified. Review items are not confirmed vulnerabilities.':configuration?'Owner-supplied page configuration outcomes only. No live pages were accessed, and declarations have not been independently verified.':imported?'User-supplied ZAP report. Supported alert summaries only. Test execution, permission and completeness have not been independently verified.':site?'HTTPS homepage HEAD response only. Includes a certificate expiry reminder when available. No crawling, injection tests, authenticated content or redirects. Missing headers are review findings, not proof of exploitation.':'Static analysis only. Credential validity is not tested. Large files and nested archives may be excluded by scanner limits; findings can include false positives.'}</p>
    {site&&!imported&&!configuration&&scan.status==='done'&&isScanId(scan.id)&&<><SiteConfigForm sourceId={scan.id} origin={scan.repoUrl}/><SiteEvidenceImportForm sourceId={scan.id} origin={scan.repoUrl}/><DastImportForm sourceId={scan.id}/></>}
  </>;
}
