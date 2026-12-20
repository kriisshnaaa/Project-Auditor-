import {expect,test,vi} from 'vitest';
import { makeGroqClient } from './client.ts';
import { explainFindings } from './explain.ts';
import type { Finding } from '../types.ts';
const ctx={scanId:'id',repoDir:'/private',owner:'private-owner',repo:'private-repo'};
const row:Finding={id:'id',scanId:'id',scanner:'secrets',ruleId:'generic-api-key',title:'Private title',severity:'critical',evidence:'synthetic-unredacted-value',file:'private-file',confidence:1,explanation:'Static explanation.',fix:'Static fix.'};
const response=(content:string)=>Response.json({choices:[{message:{content}}]});
test('posts only the trusted prompt to the fixed Groq endpoint and accepts structured output',async()=>{
 const request=vi.fn<(url:string,options:RequestInit)=>Promise<Response>>(async()=>response(JSON.stringify({explanation:'Friendly explanation.',fix:'Rotate the credential.'})));
 const complete=makeGroqClient({apiKey:'test-key',request});
 const [result]=await explainFindings([row],ctx,complete);
 const [url,opts]=request.mock.calls[0]!;
 expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
 expect(opts.redirect).toBe('error');
 const body=JSON.parse(String(opts.body));
 expect(body.model).toBe('openai/gpt-oss-20b');
 expect(body.response_format.type).toBe('json_schema');
 for(const value of [row.evidence,row.file,row.title,ctx.repoDir,ctx.owner,ctx.repo])expect(String(opts.body)).not.toContain(value);
 expect(result!.explanation).toContain('Friendly explanation.');
});
test('rejects HTTP, invalid JSON, oversized and incomplete responses rather than replacing static guidance',async()=>{
 for(const result of [new Response('',{status:429}),response('not json'),response('x'.repeat(70_000)),Response.json({choices:[]})]){
  const complete=makeGroqClient({apiKey:'test-key',request:async()=>result});
  expect(await explainFindings([row],ctx,complete)).toEqual([row]);
 }
});
test('selects a separate fixed schema for access-control classification',async()=>{
 const request=vi.fn<(url:string,options:RequestInit)=>Promise<Response>>(async()=>response('{"verdict":"potential-idor","confidence":0.85}'));
 expect(await makeGroqClient({apiKey:'test-key',request,kind:'authz'})('Structural facts')).toEqual({verdict:'potential-idor',confidence:.85});
 const schema=JSON.parse(String(request.mock.calls[0]![1].body)).response_format.json_schema;
 expect(schema.name).toBe('authz');
 expect(schema.schema.required).toEqual(['verdict','confidence']);
});
