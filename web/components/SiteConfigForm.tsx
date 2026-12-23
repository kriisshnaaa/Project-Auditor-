'use client';
import {useState,type FormEvent} from 'react';
import {SITE_CONFIG_CONTROLS,siteConfigTemplate} from '@auditor/shared';
import {isScanId} from '../lib/scanId';
type Page=ReturnType<typeof siteConfigTemplate>['pages'][number];
type Outcome=Page[keyof Page];
export function SiteConfigForm({sourceId,origin}:{sourceId:string;origin:string}){
 const [pages,setPages]=useState<Page[]>(()=>siteConfigTemplate(origin).pages);
 const [confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 async function submit(event:FormEvent){
  event.preventDefault();if(!confirmed||busy)return;
  setBusy(true);setMessage('');
  try{
   const response=await fetch('/api/site-config-imports',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({sourceId,report:JSON.stringify({version:1,origin,pages}),confirmed})});
   const result=await response.json();
   if(!response.ok)throw Error(typeof result.error==='string'?result.error:'Configuration review could not be saved');
   if(!isScanId(result.id))throw Error('Invalid report response');
   window.location.assign('/scan/'+encodeURIComponent(result.id));
  }catch(error){setMessage(error instanceof Error?error.message:'Configuration review could not be saved');}
  finally{setBusy(false);}
 }
 return <section className="panel workspace-panel report-actions no-print">
  <h2>Page configuration checklist</h2>
  <p>Record configuration evidence checked by the website owner for up to 20 pages. This is a self-reported review, not a live scan. Leave controls unknown when you have not checked them.</p>
  <form className="scope-form" onSubmit={submit}>
   {pages.map((page,index)=><fieldset key={index} className="config-page" disabled={busy}>
    <legend>Page {index+1}</legend>
    {SITE_CONFIG_CONTROLS.map(([key,label])=><label className="config-control" key={key}>{label}
     <select value={page[key]} onChange={e=>{const value=e.target.value as Outcome;setPages(previous=>previous.map((p,i)=>i===index?{...p,[key]:value}:p));}}>
      <option value="unknown">Not checked</option><option value="pass">Owner confirmed</option><option value="review">Needs review</option><option value="na">Not applicable</option>
     </select>
    </label>)}
   </fieldset>)}
   <div className="config-actions"><button type="button" disabled={busy||pages.length>=20} onClick={()=>setPages(previous=>[...previous,...siteConfigTemplate(origin).pages])}>Add page</button><button type="button" disabled={busy||pages.length===1} onClick={()=>setPages(previous=>previous.slice(0,-1))}>Remove last page</button></div>
   <label className="checkbox-label"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} disabled={busy} required/> I have the owner’s permission and have recorded these outcomes accurately.</label>
   <button disabled={busy||!confirmed} type="submit">{busy?'Saving…':'Save configuration report'}</button>
   {message&&<p role="alert">{message}</p>}
  </form>
 </section>;
}
