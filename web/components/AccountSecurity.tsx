'use client';
import {useState} from 'react';
export function AccountSecurity(){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function signOutAll(){
  if(!window.confirm('Sign out every current application session, including this one?'))return;
  setBusy(true);setError('');
  try{
   const result=await fetch('/api/auth/logout-all',{method:'POST',redirect:'follow',cache:'no-store',signal:AbortSignal.timeout(15000)});
   if(!result.ok||!result.redirected)throw new Error('Unable to revoke sessions. Please try again.');
   window.location.assign('/');
  }catch{setError('Unable to revoke sessions. Please try again.');setBusy(false);}
 }
 return <section className="panel workspace-panel"><h2>Account security</h2><p>Sign out existing Auditor sessions across your devices. This does not revoke your GitHub account access or delete reports.</p><button type="button" className="button secondary" disabled={busy} onClick={()=>void signOutAll()}>{busy?'Signing out…':'Sign out all devices'}</button>{error&&<p role="alert" className="error">{error}</p>}</section>;
}
