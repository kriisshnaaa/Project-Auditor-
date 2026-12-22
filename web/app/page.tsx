import { APP_NAME } from '@auditor/shared';
import { Shell } from '../components/ui/Shell';
import { ScanForm } from '../components/ScanForm';
export default function Home() {
  return <Shell><div className="brand"><span className="brand-mark">A</span>{APP_NAME}</div><nav className="dashboard-nav"><a href="/dashboard">Scan history &amp; sign-in</a></nav><section className="hero"><p className="eyebrow">Repository security audit</p><h1>Find exposed credentials before they become incidents.</h1><p>Review public GitHub repositories for potential leaked secrets without executing their code.</p><ScanForm/></section><p className="scope-note">Repository security checks are available. Sign in for private repository scans and reports. Active website scanning is not enabled.</p></Shell>;
}
