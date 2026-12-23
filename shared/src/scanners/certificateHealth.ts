import type {HeaderFinding} from './homepageHeaders.ts';
/** Maintenance reminder from the certificate already presented by the verified connection. */
export function certificateExpiryNotice(validTo:string|undefined,now=Date.now()):HeaderFinding|null{
 if(!validTo)return null;
 const expiry=Date.parse(validTo);
 if(!Number.isFinite(expiry)||expiry-now>30*86400000)return null;
 return {ruleId:'live.certificate-expiring',title:'TLS certificate expires within 30 days or needs renewal',severity:'low',confidence:1,fix:'Renew the HTTPS certificate and verify that automatic renewal and deployment are working.'};
}
