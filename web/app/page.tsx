import { APP_NAME } from '@auditor/shared';
import { Shell } from '../components/ui/Shell';
import { Radar } from '../components/ui/Radar';

export default function Home() {
  return <Shell active="home">
    <section className="hero">
      <div className="hero-copy">
        <p className="eyebrow"><span className="signal-dot"/> SECURITY INTELLIGENCE</p>
        <h1>Find weaknesses.<br/><span>Build with confidence.</span></h1>
        <p className="hero-description">{APP_NAME} helps you uncover exposed credentials, vulnerable dependencies and risky code in public GitHub repositories.</p>
        <div className="hero-actions"><a className="button primary" href="#scan">Start an audit <span aria-hidden="true">→</span></a><a className="button secondary" href="/sample-report">Explore a report <span aria-hidden="true">↗</span></a></div>
        <div className="hero-trust"><span><i/> Read-only analysis</span><span><i/> Private reports</span></div>
      </div>
      <Radar/>
    </section>
    <section className="section-block" id="scan">
      <div className="section-heading"><h2>Choose your target</h2><p>Start with a repository or review a verified website.</p></div>
      <div className="target-grid">
        <article className="panel target-card">
          <div className="target-top"><span className="feature-icon code-icon" aria-hidden="true">&lt;/&gt;</span><span className="pill available"><i/> Repository audit</span></div>
          <h3>GitHub repository</h3><p>Inspect source code and dependencies without running the project.</p>
          <a className="button primary full" href="/dashboard">Open workspace to start <span aria-hidden="true">→</span></a>
        </article>
        <article className="panel target-card">
          <div className="target-top"><span className="feature-icon globe-icon" aria-hidden="true"><i/></span><span className="pill">Authorization</span></div>
          <h3>Website</h3><p>Verify a domain you control and review security headers on its HTTPS homepage.</p>
          <div className="website-note"><span className="small-check" aria-hidden="true">✓</span><span>Ownership verification and homepage header review</span></div>
          <a className="button secondary full" href="/dashboard#website-scope">Review website <span aria-hidden="true">→</span></a>
        </article>
      </div>
    </section>
    <section className="section-block coverage-section">
      <div className="section-heading"><h2>What repository audits cover</h2></div>
      <div className="coverage-grid">
        <article className="panel coverage-card"><span className="coverage-symbol" aria-hidden="true">◇</span><h3>Exposed secrets</h3><p>Potential credentials and sensitive tokens, with redacted evidence.</p></article>
        <article className="panel coverage-card"><span className="coverage-symbol" aria-hidden="true">▦</span><h3>Dependency risks</h3><p>Known vulnerabilities and suspicious package signals.</p></article>
        <article className="panel coverage-card"><span className="coverage-symbol" aria-hidden="true">⌘</span><h3>Risky code patterns</h3><p>Static security rules and potential access-control mistakes.</p></article>
      </div>
    </section>
  </Shell>;
}
