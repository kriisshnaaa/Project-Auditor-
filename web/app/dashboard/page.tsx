import {getSessionUser} from '../../auth';
import {getDatabase} from '../../lib/db';
import {Shell} from '../../components/ui/Shell';
import {ScanForm} from '../../components/ScanForm';
export const dynamic='force-dynamic';
export default async function Dashboard(){
 try{
  const user=await getSessionUser();
  if(!user)return <Shell><h1>Scan history</h1><p>Sign in to view your private reports.</p><a href="/api/auth/github">Sign in with GitHub</a><p><a href="/">Back to home</a></p></Shell>;
  const scans=await getDatabase().queries.listOwnedScans(user.accountId);
  return <Shell><nav className="dashboard-nav"><a href="/">Home</a><form action="/api/auth/logout" method="post"><button type="submit">Sign out</button></form></nav><h1>Welcome, {user.name}</h1><h2>New repository scan</h2><ScanForm/><section><h2>Scan history</h2>{scans.length?<ul className="scan-history">{scans.map(scan=><li key={scan.id}><a href={'/scan/'+scan.id}>{scan.repoUrl}</a><span>{scan.status}</span><time dateTime={scan.createdAt}>{scan.createdAt.slice(0,10)}</time></li>)}</ul>:<p>No scans yet.</p>}</section><p className="scope-note">Active website scanning is not enabled.</p></Shell>;
 }catch{return <Shell><p role="alert">Dashboard temporarily unavailable. Please retry.</p><a href="/">Back to home</a></Shell>;}
}
