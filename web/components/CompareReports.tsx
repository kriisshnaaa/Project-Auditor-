'use client';
import {useState,type FormEvent} from 'react';
import type {Scan} from '@auditor/shared';
import {fetchReport} from '../lib/scanClient';
import {compareReports} from '../lib/reportComparison';
export function CompareReports({scans}:{scans:Scan[]}){
 const [before,setBefore]=useState(''),[after,setAfter]=useState(''),[result,setResult]=useState<ReturnType<typeof compareReports>|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function compare(event:FormEvent){
  event.preventDefault();if(!before||!after||before===after||busy)return;
  setBusy(true);setError('');setResult(null);
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),15000);
  try{
   const [a,b]=await Promise.all([fetchReport(before,controller.signal),fetchReport(after,controller.signal)]);
   setResult(compareReports(a,b));
  }catch(e){setError(e instanceof Error?e.message:'Comparison unavailable');}
  finally{clearTimeout(timeout);setBusy(false);}
 }
 const options=scans.map(scan=><option key={scan.id} value={scan.id}>{scan.repoUrl} — {scan.createdAt.slice(0,16).replace('T',' ')} ({scan.id.slice(0,8)})</option>);
 return <section className="panel workspace-panel report-actions">
  <h2>Compare completed reports</h2><p>Compare counts for the same target and report source. Coverage and evidence may differ. A decrease does not establish that an issue was fixed. Configuration and measurement reviews count review items as informational, not verified vulnerabilities.</p>
  <form className="scope-form" onSubmit={compare}>
   <label htmlFor="compare-before">Earlier report</label>
   <select name="before" id="compare-before" required disabled={busy} value={before} onChange={e=>{setBefore(e.target.value);setResult(null);}}><option value="">Choose report</option>{options}</select>
   <label htmlFor="compare-after">Later report</label>
   <select name="after" id="compare-after" required disabled={busy} value={after} onChange={e=>{setAfter(e.target.value);setResult(null);}}><option value="">Choose report</option>{options}</select>
   <button disabled={busy||!before||!after||before===after} type="submit">{busy?'Comparing…':'Compare reports'}</button>
  </form>
  {error&&<p role="alert">{error}</p>}
  {result&&<table className="comparison-table"><caption>Reported severity counts</caption><thead><tr><th scope="col">Severity</th><th scope="col">Earlier</th><th scope="col">Later</th><th scope="col">Change</th></tr></thead><tbody>{result.map(row=><tr key={row.severity}><th scope="row">{row.severity}</th><td>{row.before}</td><td>{row.after}</td><td>{row.change>0?'+':''}{row.change}</td></tr>)}</tbody></table>}
 </section>;
}
