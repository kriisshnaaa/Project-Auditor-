'use client';
import {useState} from 'react';
import {FINDING_REVIEW_STATUSES,type Finding,type FindingReviewStatus,type Severity} from '@auditor/shared';
import {FindingCard} from './FindingCard';
import {mutateReportClient} from '../lib/scanClient';
import {isScanId} from '../lib/scanId';

const severityOrder:Severity[]=['critical','high','medium','low','info'];
const reviewLabels:Record<FindingReviewStatus,string>={open:'Open',resolved:'Marked resolved (not verified)','false-positive':'False positive (user review)','accepted-risk':'Risk accepted'};
function FindingReview({scanId,finding,status,onSaved}:{scanId:string;finding:Finding;status:FindingReviewStatus;onSaved:(value:FindingReviewStatus)=>void}){
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 async function save(value:FindingReviewStatus){
  if(value===status)return;
  setBusy(true);setError('');
  try{await mutateReportClient(scanId,{action:'review',findingId:finding.id,reviewStatus:value});onSaved(value);}
  catch(cause){setError(cause instanceof Error?cause.message:'Update unavailable');}
  finally{setBusy(false);}
 }
 return <div className="finding-review">
  <span>Review: <strong>{reviewLabels[status]}</strong></span>
  <label className="no-print">Change review status <select aria-label={'Review status for '+finding.title} value={status} disabled={busy} onChange={event=>void save(event.target.value as FindingReviewStatus)}>{FINDING_REVIEW_STATUSES.map(value=><option key={value} value={value}>{reviewLabels[value]}</option>)}</select></label>
  {busy&&<span role="status" className="no-print">Saving…</span>}{error&&<span role="alert" className="error no-print">{error}</span>}
 </div>;
}
export function FindingList({findings,scanId,terminal,configuration}:{findings:Finding[];scanId:string;terminal:boolean;configuration:boolean}){
 const [search,setSearch]=useState('');
 const [severity,setSeverity]=useState('all');
 const [review,setReview]=useState('all');
 const [overrides,setOverrides]=useState<Record<string,FindingReviewStatus>>({});
 const current=(finding:Finding)=>overrides[finding.id]??finding.reviewStatus??'open';
 const query=search.trim().toLowerCase();
 const visible=findings.filter(finding=>(severity==='all'||finding.severity===severity)&&(review==='all'||current(finding)===review)&&(!query||finding.title.toLowerCase().includes(query)));
 const editable=terminal&&isScanId(scanId);
 const decisions=FINDING_REVIEW_STATUSES.map(status=>({status,count:findings.filter(finding=>current(finding)===status).length}));
 if(!findings.length)return null;
 return <>
  {editable&&<section className="panel report-summary" aria-label="Owner review summary"><h2>Review progress</h2><p className="muted">Owner review decisions, not confirmation of remediation.</p><div className="severity-grid">{decisions.map(({status,count})=><div key={status} className="severity-tile"><span>{reviewLabels[status]}</span><strong>{count}</strong></div>)}</div></section>}
  <section className="panel finding-filters no-print" aria-label="Filter findings">
   <label>Search findings<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search by title"/></label>
   <label>Severity<select value={severity} onChange={e=>setSeverity(e.target.value)}><option value="all">All severities</option>{severityOrder.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
   <label>Review status<select value={review} onChange={e=>setReview(e.target.value)}><option value="all">All statuses</option>{FINDING_REVIEW_STATUSES.map(value=><option key={value} value={value}>{reviewLabels[value]}</option>)}</select></label>
   <button type="button" className="button secondary" onClick={()=>{setSearch('');setSeverity('all');setReview('all');}}>Reset filters</button>
  </section>
  <p className="muted" role="status">Showing {visible.length} of {findings.length} findings. Review labels are owner decisions, not verification of a fix.</p>
  {!visible.length&&<div className="empty">No findings match these filters.</div>}
  {severityOrder.map(s=>{
   const group=visible.filter(f=>f.severity===s);
   return group.length>0&&<section key={s} className="finding-group"><h2>{configuration?'Controls marked for review':s+' findings'} <span>{group.length}</span></h2>{group.map(f=><FindingCard key={f.id} finding={f}>
    {editable&&<FindingReview scanId={scanId} finding={f} status={current(f)} onSaved={value=>setOverrides(previous=>({...previous,[f.id]:value}))}/>}
   </FindingCard>)}</section>;
  })}
 </>;
}
