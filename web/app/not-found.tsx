import { Shell } from '../components/ui/Shell';
export default function NotFound() {
  return <Shell><h1>Scan not found</h1><p>This report does not exist or the ID is invalid.</p><a href="/">Start a new scan</a></Shell>;
}
