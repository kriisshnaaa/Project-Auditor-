import {isReportMetadata,type ScanReport,type Severity} from '@auditor/shared';
const levels:Severity[]=['critical','high','medium','low','info'];
const source=(report:ScanReport)=>report.scan.kind==='site'?(report.findings.some(f=>f.ruleId==='site-evidence.imported')?'measurement':report.findings.some(f=>f.ruleId==='site-config.imported')?'configuration':report.findings.some(f=>f.ruleId==='dast.imported')?'import':'homepage'):'repository';
export function compareReports(before:ScanReport,after:ScanReport){
 if(before.scan.id===after.scan.id||before.scan.status!=='done'||after.scan.status!=='done'||before.scan.error||after.scan.error||before.scan.repoUrl!==after.scan.repoUrl||source(before)!==source(after))throw new Error('Select two completed reports of the same target and source');
 const counts=(report:ScanReport)=>{
  const totals:Record<Severity,number>={critical:0,high:0,medium:0,low:0,info:0};
  for(const finding of report.findings)if(!isReportMetadata(finding.ruleId))totals[finding.severity]++;
  return totals;
 };
 const a=counts(before),b=counts(after);
 return levels.map(severity=>({severity,before:a[severity],after:b[severity],change:b[severity]-a[severity]}));
}
