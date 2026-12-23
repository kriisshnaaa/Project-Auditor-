'use client';
import {useState,type FormEvent} from 'react';
import {isScanId} from '../lib/scanId';

export function DastImportForm({sourceId}:{sourceId:string}){
 const [file,setFile]=useState<File|null>(null),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 async function submit(event:FormEvent){
  event.preventDefault();
  if(!file||!confirmed||busy)return;
  if(file.size>1024*1024){setMessage('Choose a report no larger than 1 MiB.');return;}
  setBusy(true);setMessage('');
  try{
   const response=await fetch('/api/dast-imports',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({sourceId,report:await file.text(),confirmed})});
   const result=await response.json();
   if(!response.ok)throw new Error(typeof result.error==='string'?result.error:'Report import failed');
   if(!isScanId(result.id))throw new Error('Invalid report response');
   window.location.assign('/scan/'+encodeURIComponent(result.id));
  }catch(error){setMessage(error instanceof Error?error.message:'Report import failed');}
  finally{setBusy(false);}
 }
 return <section className="panel workspace-panel report-actions">
  <h2>Import ZAP report</h2><p>Upload a traditional JSON report you are authorized to retain for this website (maximum 1 MiB). This imports supported alert summaries without performing a scan.</p>
  <form className="scope-form" onSubmit={submit}>
   <label htmlFor="dast-file">ZAP JSON file</label>
   <input id="dast-file" type="file" accept=".json,application/json" required disabled={busy} onChange={e=>setFile(e.target.files?.[0]??null)}/>
   <label className="checkbox-label"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} disabled={busy} required/> I have permission to import this report.</label>
   <button disabled={busy||!file||!confirmed} type="submit">{busy?'Importing…':'Import report'}</button>
   {message&&<p role="alert">{message}</p>}
  </form>
 </section>;
}
