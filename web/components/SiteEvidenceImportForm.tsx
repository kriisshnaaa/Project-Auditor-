'use client';
import {useState,type FormEvent} from 'react';
import {SITE_EVIDENCE_CONTROLS,siteEvidenceTemplate} from '@auditor/shared';
import {isScanId} from '../lib/scanId';

export function SiteEvidenceImportForm({sourceId,origin}:{sourceId:string;origin:string}){
 const [file,setFile]=useState<File|null>(null),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const template=JSON.stringify(siteEvidenceTemplate(origin),null,2);
 async function submit(event:FormEvent){
  event.preventDefault();
  if(!file||!confirmed||busy)return;
  if(file.size>1024*1024){setMessage('Choose a snapshot no larger than 1 MiB.');return;}
  setBusy(true);setMessage('');
  try{
   const report=await file.text();
   const parsed:unknown=JSON.parse(report);
   if(!parsed||typeof parsed!=='object'||!('version' in parsed)||parsed.version!==2)throw Error('Use the version 2 measurement template.');
   const response=await fetch('/api/site-config-imports',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({sourceId,report,confirmed})});
   const result=await response.json();
   if(!response.ok)throw Error(typeof result.error==='string'?result.error:'Snapshot import failed');
   if(!isScanId(result.id))throw Error('Invalid report response');
   window.location.assign('/scan/'+encodeURIComponent(result.id));
  }catch(error){setMessage(error instanceof Error?error.message:'Snapshot import failed');}
  finally{setBusy(false);}
 }
 return <section className="panel workspace-panel report-actions no-print">
  <h2>Import owner measurement snapshot</h2>
  <p>Analyze aggregate configuration measurements supplied by the website owner for up to 20 numbered pages. This does not request, crawl or test any live page. Do not include page URLs, raw headers, cookie values, code or credentials.</p>
  <a className="button secondary" download="website-measurement-template.json" href={'data:application/json;charset=utf-8,'+encodeURIComponent(template)}>Download measurement template</a>
  <details><summary>Measurement field guide</summary><p>Duplicate the page object for additional pages. Use null for unavailable evidence; do not guess.</p>
   <dl>{SITE_EVIDENCE_CONTROLS.map(([key,label,kind])=><div key={key}><dt><code>{key}</code></dt><dd>{label}: {kind==='flag'?'true / false (owner-reported)':kind==='expiry'?'integer days remaining, as measured by the owner':kind==='zero'?'nonnegative count (zero if measured and none observed)':'object with total and covered nonnegative counts; covered cannot exceed total'}</dd></div>)}</dl>
  </details>
  <form className="scope-form" onSubmit={submit}>
   <label htmlFor="measurement-file">Measurement JSON file</label>
   <input id="measurement-file" type="file" accept=".json,application/json" required disabled={busy} onChange={e=>{setFile(e.target.files?.[0]??null);setConfirmed(false);}}/>
   <label className="checkbox-label"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} disabled={busy} required/> I have permission to retain this owner-supplied snapshot.</label>
   <button disabled={busy||!file||!confirmed} type="submit">{busy?'Analyzing…':'Analyze snapshot'}</button>
   {message&&<p role="alert">{message}</p>}
  </form>
 </section>;
}
