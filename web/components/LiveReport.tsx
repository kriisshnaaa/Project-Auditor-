'use client';
import { useEffect, useState } from 'react';
import type { ScanReport } from '@auditor/shared';
import { fetchReport,ReportRequestError } from '../lib/scanClient';
import { ReportView } from './ReportView';
export function LiveReport({initial}: {initial: ScanReport}) {
  const [report,setReport] = useState(initial);
  const [error,setError] = useState('');
  const [unavailable,setUnavailable] = useState(false);
  const [paused,setPaused] = useState(false);
  const id=report.scan.id;
  const status=report.scan.status;
  useEffect(()=>{
    if(status==='done'||status==='failed'||unavailable||paused) return;
    const controller=new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let failures=0;
    async function poll(){
      try{
        const next=await fetchReport(id,controller.signal);
        if(controller.signal.aborted) return;
        setReport(next); setError(''); failures=0;
        if(next.scan.status==='done'||next.scan.status==='failed') return;
      } catch(cause) {
        if(controller.signal.aborted) return;
        if(cause instanceof ReportRequestError&&!cause.retryable){
          setUnavailable(true);setError(cause.message);return;
        }
        if(++failures>=3){setPaused(true);setError('Automatic refresh paused after repeated failures.');return;}
        setError('Unable to refresh scan. Retrying…');
      }
      timer=setTimeout(poll,failures?5000:1500);
    }
    timer=setTimeout(poll,1000);
    return ()=>{controller.abort();clearTimeout(timer);};
  },[id,status,unavailable,paused]);
  if(unavailable)return <section className="panel workspace-panel"><h1>Report unavailable</h1><p role="alert">{error}</p><a className="button secondary" href="/dashboard">Return to workspace</a></section>;
  return <>{error&&<p role="alert" className="error">{error}</p>}{paused&&<button type="button" onClick={()=>{setPaused(false);setError('');}}>Retry refresh</button>}<ReportView report={report}/></>;
}
