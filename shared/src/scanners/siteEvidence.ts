import type {Finding} from '../types.ts';

type Outcome='pass'|'review'|'unknown'|'na';
type CountPair={total:number;covered:number};
type ControlKind='flag'|'expiry'|'zero'|'pair';
type Control=readonly [key:string,label:string,kind:ControlKind,fix:string];
export const SITE_EVIDENCE_CONTROLS=[
 ['httpsEnforced','HTTPS enforcement','flag','Review HTTPS enforcement in your deployment configuration.'],
 ['certificateDaysRemaining','Certificate renewal','expiry','Check certificate validity and your renewal schedule.'],
 ['tlsPolicyReviewed','TLS policy review','flag','Review the deployment TLS policy against your organization’s requirements.'],
 ['responsePolicyReviewed','Response policy review','flag','Review response security policies against the application’s documented requirements.'],
 ['sessionCookies','Session cookie policy coverage','pair','Review session cookie settings against the application’s documented policy.'],
 ['insecureResources','Mixed transport resources','zero','Migrate owner-identified insecure resources to appropriate HTTPS sources.'],
 ['sensitiveForms','Sensitive form transport coverage','pair','Review transport settings for owner-identified sensitive forms.'],
 ['resourceIntegrity','Resource integrity coverage','pair','Review integrity controls for resources where they are applicable.'],
 ['dependencyReview','Dependency maintenance coverage','pair','Review remaining dependencies in the owner’s software inventory.'],
 ['crossOriginPolicyReviewed','Cross-origin policy review','flag','Review the application’s cross-origin policy against intended access.'],
 ['scriptReview','Script review coverage','pair','Complete the owner’s review of scripts in the application.'],
 ['linkReview','Link review coverage','pair','Complete the owner’s link maintenance review.'],
] as const satisfies readonly Control[];
const exact=(value:unknown,keys:readonly string[]):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const keys=SITE_EVIDENCE_CONTROLS.map(control=>control[0]);
const bounded=(value:unknown,min:number,max:number):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=min&&value<=max;
export function siteEvidenceTemplate(origin:string){
 return {version:2,origin,pages:[Object.fromEntries(keys.map(key=>[key,null]))]};
}
function outcome(kind:ControlKind,value:unknown):Outcome{
 if(value===null)return 'unknown';
 if(kind==='flag'){
  if(typeof value!=='boolean')throw Error('Expected a boolean');
  return value?'pass':'review';
 }
 if(kind==='expiry'){
  if(!bounded(value,-36500,36500))throw Error('Invalid certificate measurement');
  return value>30?'pass':'review';
 }
 if(kind==='zero'){
  if(!bounded(value,0,100000))throw Error('Invalid aggregate count');
  return value===0?'pass':'review';
 }
 if(!exact(value,['total','covered'])||!bounded(value.total,0,100000)||!bounded(value.covered,0,value.total))throw Error('Invalid paired measurement');
 const {total,covered}=value as CountPair;
 return total===0?'na':covered===total?'pass':'review';
}

/** Process only owner-supplied aggregate measurements. No network operations or raw page content. */
export function normalizeSiteEvidence(input:unknown,{scanId,domain}:{scanId:string;domain:string}):Finding[]{
 if(!exact(input,['version','origin','pages'])||input.version!==2||input.origin!=='https://'+domain||!Array.isArray(input.pages)||input.pages.length<1||input.pages.length>20)throw Error('Invalid measurement evidence');
 const rows:Finding[]=[];
 const add=(fields:Omit<Finding,'id'|'scanId'|'scanner'|'confidence'>)=>rows.push({id:crypto.randomUUID(),scanId,scanner:'site-evidence',confidence:1,...fields});
 add({ruleId:'site-evidence.imported',severity:'info',title:'Owner measurement snapshot analyzed'});
 input.pages.forEach((page:unknown,index:number)=>{
  if(!exact(page,keys))throw Error('Invalid page measurement fields');
  const coverage={page:index+1,pass:0,review:0,unknown:0,na:0};
  const file='Page '+coverage.page;
  for(const [key,label,kind,fix] of SITE_EVIDENCE_CONTROLS){
   const result=outcome(kind,page[key]);
   coverage[result]++;
   if(result==='review')add({ruleId:'site-evidence.'+key,title:label+' — review recommended',severity:'info',file,fix});
  }
  add({ruleId:'site-evidence.page',title:'Measurement coverage',severity:'info',file,evidence:JSON.stringify(coverage)});
 });
 return rows;
}
