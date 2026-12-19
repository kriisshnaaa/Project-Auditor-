import { APP_NAME } from '@auditor/shared';
import { Shell } from '../components/ui/Shell';
import { ScanForm } from '../components/ScanForm';
export default function Home() {
  return <Shell><div className="brand"><span className="brand-mark">A</span>{APP_NAME}</div><section className="hero"><p className="eyebrow">Repository security audit</p><h1>Find exposed credentials before they become incidents.</h1><p>Review public GitHub repositories for potential leaked secrets without executing their code.</p><ScanForm/></section><p className="scope-note">Currently available: secrets detection. Dependency and code-pattern analysis are planned.</p></Shell>;
}
