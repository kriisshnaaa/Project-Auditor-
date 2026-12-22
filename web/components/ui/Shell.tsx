import type { ReactNode } from 'react';
import { APP_NAME } from '@auditor/shared';

export function Shield({className=''}:{className?:string}) {
  return <span className={'shield-icon '+className} aria-hidden="true"><span/></span>;
}

export function Shell({ children, active, signedIn=false }: { children: ReactNode; active?:'home'|'dashboard'|'sample'; signedIn?:boolean }) {
  return <div className="app-shell">
    <header className="topbar">
      <a className="brand" href="/" aria-label={APP_NAME+' home'}><span className="brand-mark"><Shield/></span><span>Auditor<span className="brand-sub">AI App Security</span></span></a>
      <nav className="topnav" aria-label="Main navigation">
        <a href="/" aria-current={active==='home'?'page':undefined}>Overview</a>
        <a href="/dashboard" aria-current={active==='dashboard'?'page':undefined}>Workspace</a>
        <a href="/sample-report" aria-current={active==='sample'?'page':undefined}>Sample report</a>
      </nav>
      {signedIn?<form action="/api/auth/logout" method="post"><button className="button secondary compact" type="submit">Sign out</button></form>:<a className="button secondary compact" href="/dashboard">Sign in <span aria-hidden="true">↗</span></a>}
    </header>
    <main className="shell">{children}</main>
    <footer className="footer"><span>{APP_NAME}</span><span>Security findings for informed decisions.</span></footer>
  </div>;
}
