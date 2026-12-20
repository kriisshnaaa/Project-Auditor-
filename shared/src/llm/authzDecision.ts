export type CompletionKind='explanation'|'authz';
export function isAuthzDecision(value:unknown):value is {verdict:'potential-idor'|'uncertain'|'no-signal';confidence:number}{
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 const v=value as Record<string,unknown>;
 return Object.keys(v).length===2&&typeof v.verdict==='string'&&['potential-idor','uncertain','no-signal'].includes(v.verdict)&&typeof v.confidence==='number'&&Number.isFinite(v.confidence)&&v.confidence>=0&&v.confidence<=1;
}
