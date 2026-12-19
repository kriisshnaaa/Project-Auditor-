'use client';
import { useEffect, useState } from 'react';
import type { ScanReport } from '@auditor/shared';
import { fetchReport } from '../lib/scanClient';
import { ReportView } from './ReportView';
export function LiveReport({initial}: {initial: ScanReport}) {
  const [report,setReport] = useState(initial);
  const [error,setError] = useState('');
  const id=report.scan.id;
  const status=report.scan.status;
  useEffect(()=>{
    if(status==='done'||status==='failed') return;
    const controller=new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll(){
      try{
        const next=await fetchReport(id,controller.signal);
        if(controller.signal.aborted) return;
        setReport(next); setError('');
        if(next.scan.status==='done'||next.scan.status==='failed') return;
      } catch {
        if(controller.signal.aborted) return;
        setError('Unable to refresh scan. Retrying…');
      }
      timer=setTimeout(poll,1500);
    }
    timer=setTimeout(poll,1000);
    return ()=>{controller.abort();clearTimeout(timer);};
  },[id,status]);
  return <>{error && <p role="alert" className="error">{error}</p>}<ReportView report={report}/></>;
}
