'use client';
import {useState} from 'react';
import type {Scan} from '@auditor/shared';
import {isScanId} from '../lib/scanId';
import {mutateReportClient} from '../lib/scanClient';
import {PrintReport} from './PrintReport';

export function ReportControls({scan}:{scan:Scan}){
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const terminal=scan.status==='done'||scan.status==='failed';
 if(!isScanId(scan.id))return null;
 async function change(action:'cancel'|'delete'){
  if(action==='delete'&&!window.confirm('Permanently delete this report and all its findings?'))return;
  setBusy(true);setError('');
  try{
   await mutateReportClient(scan.id,action==='delete'?null:{action:'cancel'});
   if(action==='delete')window.location.assign('/dashboard');
   else window.location.reload();
  }catch(cause){
   setError(cause instanceof Error?cause.message:'Action unavailable');setBusy(false);
  }
 }
 return <div className="report-toolbar no-print">
  {error&&<p className="error" role="alert">{error}</p>}
  {terminal?<><PrintReport/><button className="button secondary" type="button" disabled={busy} onClick={()=>void change('delete')}>{busy?'Deleting…':'Delete report'}</button></>:scan.kind!=='site'&&<button className="button secondary" type="button" disabled={busy||scan.cancelRequested} onClick={()=>void change('cancel')}>{scan.cancelRequested?'Cancellation requested':busy?'Requesting…':'Cancel scan'}</button>}
 </div>;
}
