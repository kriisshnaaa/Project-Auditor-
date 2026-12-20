import type {ScanQueries} from '@auditor/shared/db';
import type {Complete,ScanContext} from '@auditor/shared';
import {makeGroqClient,makeBudgetedComplete,type CompletionKind} from '@auditor/shared/llm';
type Store=Pick<ScanQueries,'reserveLlmTokens'|'getLlmCached'|'putLlmCached'>;
function cap(value:string|undefined,max:number):number|undefined{
 if(value===undefined)return max;
 if(!/^\d+$/.test(value))return;
 const n=Number(value);return Number.isSafeInteger(n)&&n<=max?n:undefined;
}
export function makeWorkerComplete(store:Store,env:NodeJS.ProcessEnv,request?:typeof fetch,kind:CompletionKind='explanation'):((ctx:ScanContext)=>Complete)|undefined{
 if(env.AUDITOR_AI_ENABLED!=='1'||!env.GROQ_API_KEY?.trim())return;
 const scanCap=cap(env.AUDITOR_AI_SCAN_TOKEN_CAP,12_000),dailyCap=cap(env.AUDITOR_AI_DAILY_TOKEN_CAP,50_000);
 if(scanCap===undefined||dailyCap===undefined)return;
 const complete=makeGroqClient({apiKey:env.GROQ_API_KEY,request,kind});
 return ctx=>makeBudgetedComplete({scanId:ctx.scanId,store,complete,scanCap,dailyCap,kind});
}
