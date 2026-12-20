import type {Complete} from './explain.ts';
type Request = (url:string,options:RequestInit)=>Promise<Response>;
const MAX_RESPONSE=64_000;
async function readResponse(response:Response):Promise<unknown>{
 if(!response.ok||!response.body||Number(response.headers.get('content-length'))>MAX_RESPONSE){await response.body?.cancel();throw new Error('Explanation provider unavailable');}
 const reader=response.body.getReader();
 const decoder=new TextDecoder();
 let size=0,text='';
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;
   size+=value.byteLength;if(size>MAX_RESPONSE){await reader.cancel();throw new Error('Explanation response exceeds limit');}
   text+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(text+decoder.decode());
 }finally{reader.releaseLock();}
}
// Deliberately not wired to the worker until Task 14 enforces a spending cap.
export function makeGroqClient(options:{apiKey:string;request?:Request}):Complete {
 const request=options.request??fetch;
 return async prompt=>{
  if(!options.apiKey||prompt.length>2000)throw new Error('Explanation request unavailable');
  const response=await request('https://api.groq.com/openai/v1/chat/completions',{
   method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
   headers:{authorization:'Bearer '+options.apiKey,'content-type':'application/json'},
   body:JSON.stringify({model:'openai/gpt-oss-20b',messages:[{role:'user',content:prompt}],reasoning_effort:'low',max_completion_tokens:800,
    response_format:{type:'json_schema',json_schema:{name:'explanation',strict:true,schema:{type:'object',properties:{explanation:{type:'string'},fix:{type:'string'}},required:['explanation','fix'],additionalProperties:false}}}}),
  });
  const data=await readResponse(response) as {choices?:{message?:{content?:unknown}}[]};
  const content=data?.choices?.[0]?.message?.content;
  if(typeof content!=='string')throw new Error('Invalid explanation response');
  return JSON.parse(content);
 };
}
