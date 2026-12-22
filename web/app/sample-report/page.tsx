import type { ScanReport } from '@auditor/shared';
import { Shell } from '../../components/ui/Shell';
import { ReportView } from '../../components/ReportView';

// Standalone illustration; never claims to be a real scan or touches private reports.
const sample: ScanReport = {
  scan:{id:'sample',repoUrl:'https://github.com/example/sample-app',status:'done',error:null,createdAt:'',updatedAt:''},
  findings:[
    {id:'example-1',scanId:'sample',scanner:'secrets',ruleId:'example-credential',severity:'critical',title:'Potential credential committed to source',file:'src/config.ts',line:12,evidence:'[redacted sample]',confidence:0.95,explanation:'A credential-like value is stored directly in the source file.',fix:'Remove the value, rotate the credential and store it in a secret manager.'},
    {id:'example-2',scanId:'sample',scanner:'deps',ruleId:'example-dependency',severity:'high',title:'Dependency requires review',file:'package-lock.json',confidence:0.9,explanation:'A pinned dependency may have a known security advisory.',fix:'Review the advisory and test an appropriate fixed release.'},
    {id:'example-3',scanId:'sample',scanner:'static',ruleId:'example-config',severity:'medium',title:'Permissive application configuration',file:'src/server.ts',line:24,confidence:0.75,explanation:'Review the configuration against the intended application boundaries.',fix:'Restrict the configuration to the minimum required privileges.'},
  ],
};
export default function SampleReport(){
 return <Shell active="sample"><div className="sample-banner"><span className="pill">Sample report</span><p>Illustrative findings only. No repository was scanned to produce this example.</p><a href="/#scan">Start your own audit →</a></div><ReportView report={sample}/></Shell>;
}
