'use client';
import {useState,type FormEvent} from 'react';

type Challenge={domain:string;token:string;url:string;expiresAt:string};
type Grant={id:string;domain:string;paths:string[];expiresAt:string};
async function api(path:string,method:string,body:unknown){
 const response=await fetch(path,{method,headers:{'content-type':'application/json'},body:JSON.stringify(body),cache:'no-store'});
 const data=await response.json();
 if(!response.ok)throw new Error(typeof data.error==='string'?data.error:'Request failed');
 return data;
}
export function ScopeForm(){
 const [domain,setDomain]=useState(''),[paths,setPaths]=useState('/'),[confirmed,setConfirmed]=useState(false);
 const [challenge,setChallenge]=useState<Challenge|null>(null),[grant,setGrant]=useState<Grant|null>(null);
 const [revokeId,setRevokeId]=useState('');
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 async function action(run:()=>Promise<void>){
  setBusy(true);setMessage('');
  try{await run();}catch(error){setMessage(error instanceof Error?error.message:'Request failed');}finally{setBusy(false);}
 }
 function createProof(event:FormEvent){event.preventDefault();void action(async()=>{
  const data=await api('/api/verify','POST',{domain});setChallenge(data);setGrant(null);setMessage('Publish the token at the exact proof URL.');
 });}
 return <section className="panel workspace-panel scope-panel" id="website-scope">
  <p className="eyebrow">AUTHORIZED TARGETS</p><h2>Website authorization</h2>
  <p>Verify domain control and record written permission for approved paths. This creates an authorization record, not a scan.</p>
  <form className="scope-form" onSubmit={createProof}>
   <label htmlFor="scope-domain">Public hostname</label>
   <div className="input-row"><input id="scope-domain" value={domain} placeholder="staging.example.com" required disabled={busy} onChange={e=>{setDomain(e.target.value);setChallenge(null);}}/>
   <button disabled={busy} type="submit">Create ownership challenge</button></div>
  </form>
  {challenge&&<div className="scope-step">
   <p>Ask the website owner to publish this token as plain text:</p>
   <p><code>{challenge.url}</code></p><pre className="proof-token">{challenge.token}</pre>
   <label htmlFor="scope-paths">Exact approved paths (one per line)</label>
   <textarea id="scope-paths" value={paths} onChange={e=>setPaths(e.target.value)} disabled={busy}/>
   <label className="checkbox-label"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} disabled={busy}/> I have explicit written permission for the listed scope and test window.</label>
   <button type="button" disabled={busy||!confirmed} onClick={()=>void action(async()=>{
    const data=await api('/api/scope','POST',{domain:challenge.domain,paths:paths.split('\n').map(p=>p.trim()).filter(Boolean),confirmed});
    setGrant(data.authorization);setRevokeId(data.authorization.id);setMessage('Authorization recorded.');
   })}>Verify proof and record scope</button>
  </div>}
  {grant&&<div className="scope-step">
   <p>Authorization ID: <code>{grant.id}</code></p><p>Expires: <time dateTime={grant.expiresAt}>{new Date(grant.expiresAt).toLocaleString()}</time></p>
   <p>Approved paths: {grant.paths.join(', ')}</p>
  </div>}
  <form className="scope-form" onSubmit={event=>{event.preventDefault();void action(async()=>{await api('/api/scope','DELETE',{id:revokeId.trim()});setGrant(null);setRevokeId('');setMessage('Authorization revoked.');});}}>
   <label htmlFor="revoke-scope-id">Revoke by authorization ID</label>
   <div className="input-row"><input id="revoke-scope-id" value={revokeId} onChange={event=>setRevokeId(event.target.value)} required disabled={busy}/>
   <button disabled={busy} type="submit">Revoke</button></div>
  </form>
  {message&&<p role="status">{message}</p>}
 </section>;
}
