'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { parseGithubUrl } from '@auditor/shared';
import { submitRepo } from '../lib/scanClient';
export function ScanForm() {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!parseGithubUrl(url)) { setError('Enter a public GitHub repository URL.'); return; }
    setError(''); setBusy(true);
    try { window.location.assign(`/scan/${await submitRepo(url)}`); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to submit scan'); setBusy(false); }
  }
  return <form className="scan-form" onSubmit={submit}>
    <label htmlFor="repo-url">Public GitHub repository</label>
    <div className="input-row"><input id="repo-url" type="url" placeholder="https://github.com/owner/repo" autoComplete="off" value={url} onChange={e=>setUrl(e.target.value)} required maxLength={200}/><button disabled={!hydrated || busy} type="submit">{busy ? 'Submitting…' : 'Start scan'}</button></div>
    {error && <p role="alert" className="error">{error} {error.includes('Sign in') && <a href="/dashboard">Open sign-in</a>}</p>}
  </form>;
}
