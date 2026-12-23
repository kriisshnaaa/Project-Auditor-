import type {SiteConfigCoverage} from '@auditor/shared';
export function SiteConfigSummary({pages}:{pages:SiteConfigCoverage[]}){
 if(!pages.length)return <p role="alert">Page coverage is unavailable.</p>;
 const totals=pages.reduce((acc,page)=>({pass:acc.pass+page.pass,review:acc.review+page.review,unknown:acc.unknown+page.unknown,na:acc.na+page.na}),{pass:0,review:0,unknown:0,na:0});
 return <section className="panel report-summary">
  <h2>Owner-reported configuration coverage</h2>
  <p>{pages.length} pages · {totals.pass+totals.review} evaluated controls · {totals.unknown} not checked · {totals.na} not applicable</p>
  <div className="severity-grid">
   {([['Owner confirmed',totals.pass],['Needs review',totals.review],['Not checked',totals.unknown],['Not applicable',totals.na]] as const).map(([label,value])=><div className="severity-tile info" key={label}><span>{label}</span><strong>{value}</strong></div>)}
  </div>
  <div className="config-table"><table><thead><tr><th scope="col">Page</th><th scope="col">Confirmed</th><th scope="col">Review</th><th scope="col">Unknown</th><th scope="col">N/A</th></tr></thead><tbody>
   {pages.map(page=><tr key={page.page}><th scope="row">Page {page.page}</th><td>{page.pass}</td><td>{page.review}</td><td>{page.unknown}</td><td>{page.na}</td></tr>)}
  </tbody></table></div>
  <p className="muted">These outcomes are owner declarations, not independently verified results or a security score.</p>
 </section>;
}
