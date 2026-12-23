'use client';
import {useState,type FormEvent} from 'react';
import {isScanId} from '../lib/scanId';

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
  setConfirmed(false);setChallenge(null);setGrant(null);
  const input=domain.trim();
  const url=new URL(input.includes('://')?input:'https://'+input);
  if(url.protocol!=='https:'||url.username||url.password||url.port||url.pathname!=='/'||url.search||url.hash)throw new Error('Enter an HTTPS homepage URL or exact hostname.');
  const data=await api('/api/verify','POST',{domain:url.hostname});setChallenge(data);setGrant(null);setMessage('Publish the token at the exact proof URL.');
 });}
 return <section className="panel workspace-panel scope-panel" id="website-scope">
  <p className="eyebrow">AUTHORIZED TARGETS</p><h2>Website authorization</h2>
  <p>Verify domain control, then review security headers on the HTTPS homepage. No crawling or active attacks; website login credentials are not needed.</p>
  <form className="scope-form" onSubmit={createProof}>
   <label htmlFor="scope-domain">Website HTTPS URL or hostname</label>
   <div className="input-row"><input id="scope-domain" value={domain} placeholder="https://your-domain.com" required disabled={busy} onChange={e=>{setDomain(e.target.value);setChallenge(null);setGrant(null);setConfirmed(false);}}/>
   <button disabled={busy} type="submit">Create ownership challenge</button></div>
  </form>
  {challenge&&<div className="scope-step">
   <p>Ask the website owner to publish this token as plain text:</p>
   <p><code>{challenge.url}</code></p><pre className="proof-token">{challenge.token}</pre>
   <label htmlFor="scope-paths">Exact approved paths (one per line)</label>
   <textarea id="scope-paths" value={paths} onChange={e=>{setPaths(e.target.value);setConfirmed(false);setGrant(null);}} disabled={busy}/>
   <label className="checkbox-label"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} disabled={busy}/> I have explicit written permission for the listed scope and test window.</label>
   <button type="button" disabled={busy||!confirmed} onClick={()=>void action(async()=>{
    const data=await api('/api/scope','POST',{domain:challenge.domain,paths:paths.split('\n').map(p=>p.trim()).filter(Boolean),confirmed});
    setGrant(data.authorization);setRevokeId(data.authorization.id);setMessage('Authorization recorded. You can review the homepage if / is approved.');
   })}>Verify proof and record scope</button>
  </div>}
  {grant&&<div className="scope-step">
   <p>Authorization ID: <code>{grant.id}</code></p><p>Expires: <time dateTime={grant.expiresAt}>{new Date(grant.expiresAt).toLocaleString()}</time></p>
   <p>Approved paths: {grant.paths.join(', ')}</p>
   <button type="button" disabled={busy||!grant.paths.includes('/')} onClick={()=>void action(async()=>{
    const data=await api('/api/site-reviews','POST',{authorizationId:grant.id});
    if(!isScanId(data.id))throw new Error('Invalid report response');
    window.location.assign('/scan/'+encodeURIComponent(data.id));
   })}>{busy?'Please wait…':'Review homepage security headers'}</button>
  </div>}
  <form className="scope-form" onSubmit={event=>{event.preventDefault();void action(async()=>{await api('/api/scope','DELETE',{id:revokeId.trim()});setGrant(null);setRevokeId('');setMessage('Authorization revoked.');});}}>
   <label htmlFor="revoke-scope-id">Revoke by authorization ID</label>
   <div className="input-row"><input id="revoke-scope-id" value={revokeId} onChange={event=>setRevokeId(event.target.value)} required disabled={busy}/>
   <button disabled={busy} type="submit">Revoke</button></div>
  </form>
  <div className="scope-step">
   <h3>Revoke all website access</h3><p>Invalidate every saved website proof and authorization in your account. Existing reports will remain.</p>
   <button className="button secondary" type="button" disabled={busy} onClick={()=>{if(window.confirm('Revoke all website authorizations and ownership proofs?'))void action(async()=>{await api('/api/scope/revoke-all','POST',{});setChallenge(null);setGrant(null);setRevokeId('');setConfirmed(false);setMessage('All website proofs and authorizations revoked. Previous reports are retained.');});}}>Revoke all website access</button>
  </div>
  {message&&<p role="status">{message}</p>}
 </section>;
}
