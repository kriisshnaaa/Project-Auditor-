import { APP_NAME } from '@auditor/shared';
import { Shell } from '../components/ui/Shell';
export default function Home() {
  return <Shell><h1>{APP_NAME}</h1><p>Security review for AI-built applications.</p><p role="status">Development scaffold — scanning is not enabled yet.</p></Shell>;
}
