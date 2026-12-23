'use client';
import {useState} from 'react';
import type {Scan} from '@auditor/shared';
function label(scan:Scan){
 return scan.status==='done'?'Complete':scan.status==='failed'&&scan.error==='Cancelled by owner'?'Cancelled':scan.status==='running'&&scan.cancelRequested?'Cancelling':scan.status;
}
export function RecentReports({scans}:{scans:Scan[]}){
 const [kind,setKind]=useState('all'),[status,setStatus]=useState('all');
 const visible=scans.filter(scan=>(kind==='all'||(scan.kind??'repo')===kind)&&(status==='all'||scan.status===status));
 return <section className="panel workspace-panel"><h2>Recent audits</h2>
  {!scans.length?<div className="empty-state"><span className="empty-symbol" aria-hidden="true">▤</span><h3>No audits yet</h3><p>Start a repository audit or verified website review to see a report here.</p></div>:<>
   <div className="history-filters"><label>Report type<select value={kind} onChange={event=>setKind(event.target.value)}><option value="all">All types</option><option value="repo">Repository</option><option value="site">Website</option></select></label>
   <label>Status<select value={status} onChange={event=>setStatus(event.target.value)}><option value="all">All statuses</option><option value="queued">Queued</option><option value="running">Running</option><option value="done">Completed</option><option value="failed">Failed or cancelled</option></select></label></div>
   <p className="muted" role="status">Showing {visible.length} of {scans.length} recent reports (up to 50).</p>
   {visible.length?<ul className="scan-history">{visible.map(scan=><li key={scan.id}><a href={'/scan/'+scan.id}>{scan.repoUrl.replace('https://github.com/','')}</a><span className={'status '+scan.status}>{label(scan)}</span><time dateTime={scan.createdAt}>{scan.createdAt.slice(0,10)}</time></li>)}</ul>:<p>No reports match these filters.</p>}
  </>}
 </section>;
}
