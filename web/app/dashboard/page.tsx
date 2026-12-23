import {getSessionUser} from '../../auth';
import {readConfig} from '../../lib/auth';
import {getDatabase} from '../../lib/db';
import {Shell, Shield} from '../../components/ui/Shell';
import {ScopeForm} from '../../components/ScopeForm';
import {ScanForm} from '../../components/ScanForm';
import {CompareReports} from '../../components/CompareReports';

export const dynamic='force-dynamic';
export default async function Dashboard(){
 try{
  const user=await getSessionUser();
  if(!user)return <Shell active="dashboard"><section className="login-grid">
    <div className="login-copy"><p className="eyebrow">YOUR SECURITY WORKSPACE</p><h1>Every finding.<br/><span>One private place.</span></h1><p>Review your repository and website reports, track audit progress and manage website authorizations in your workspace.</p><div className="login-benefits"><span><i/> Access your own scan history</span><span><i/> Keep vulnerability reports private</span><span><i/> Verify domains you control</span></div></div>
    <article className="panel login-panel" id="website-scope"><div className="login-emblem"><Shield/></div><h2>Welcome to Auditor</h2><p>Sign in to start auditing and manage your workspace.</p>{readConfig(process.env)?<a className="button primary full" href="/api/auth/github">Continue with GitHub <span aria-hidden="true">→</span></a>:<p role="alert" className="error">GitHub sign-in is not configured. Check the server’s OAuth settings before starting an audit.</p>}<a className="text-link" href="/sample-report">Explore a sample report first</a></article>
  </section></Shell>;
  const scans=await getDatabase().queries.listOwnedScans(user.accountId);
  const completed=scans.filter(scan=>scan.status==='done').length;
  const inProgress=scans.filter(scan=>scan.status==='running'||scan.status==='queued').length;
  return <Shell active="dashboard" signedIn>
    <header className="workspace-head"><div><p className="eyebrow">WORKSPACE</p><h1>Welcome, {user.name}</h1><p>Monitor your recent audits and manage authorized targets.</p></div><a className="button secondary" href="#new-scan">New audit <span aria-hidden="true">＋</span></a></header>
    <section className="workspace-stats" aria-label="Recent audit summary">
      <div className="panel stat-card"><span>Recent audits</span><strong>{scans.length}</strong></div><div className="panel stat-card"><span>Completed</span><strong>{completed}</strong></div><div className="panel stat-card"><span>In progress</span><strong>{inProgress}</strong></div>
    </section>
    <div className="workspace-grid">
      <section className="panel workspace-panel" id="new-scan"><p className="eyebrow">REPOSITORY AUDIT</p><h2>Start a new audit</h2><p>Enter a public GitHub repository to inspect.</p><ScanForm/></section>
      <section className="panel workspace-panel"><h2>Recent audits</h2>{scans.length?<ul className="scan-history">{scans.map(scan=><li key={scan.id}><a href={'/scan/'+scan.id}>{scan.repoUrl.replace('https://github.com/','')}</a><span className={'status '+scan.status}>{scan.status==='done'?'Complete':scan.status==='failed'&&scan.error==='Cancelled by owner'?'Cancelled':scan.status==='running'&&scan.cancelRequested?'Cancelling':scan.status}</span><time dateTime={scan.createdAt}>{scan.createdAt.slice(0,10)}</time></li>)}</ul>:<div className="empty-state"><span className="empty-symbol" aria-hidden="true">▤</span><h3>No audits yet</h3><p>Start a repository audit or verified website review to see a report here.</p></div>}</section>
    </div>
    <ScopeForm/>
    {completed>=2&&<CompareReports scans={scans.filter(scan=>scan.status==='done')}/>}
  </Shell>;
 }catch{return <Shell active="dashboard"><section className="panel workspace-panel"><h1>Workspace unavailable</h1><p role="alert">Please try again in a moment.</p><a className="button secondary" href="/">Return home</a></section></Shell>;}
}
