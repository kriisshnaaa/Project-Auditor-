import {randomUUID} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import {join} from 'node:path';
import ts from 'typescript';
import type {Complete} from '../llm/explain.ts';
import type {Finding,Scanner} from '../types.ts';
import {pickRouteHandlers} from './pickRouteHandlers.ts';
function field(node:ts.Node|undefined,name:string):ts.Expression|undefined{
 if(!node||!ts.isObjectLiteralExpression(node)||node.properties.length!==1)return;
 const p=node.properties[0];
 if(p&&ts.isPropertyAssignment(p)&&(ts.isIdentifier(p.name)||ts.isStringLiteral(p.name))&&p.name.text===name)return p.initializer;
}
function member(node:ts.Node|undefined,name:string):node is ts.PropertyAccessExpression{return !!node&&ts.isPropertyAccessExpression(node)&&node.name.text===name;}
function candidate(call:ts.CallExpression):boolean{
 if(!member(call.expression,'get')||call.arguments.length!==2)return false;
 const [path,handler]=call.arguments;
 if(!path||!ts.isStringLiteralLike(path)||!/(?:^|\/):id(?:\/|$)/.test(path.text)||!handler||!(ts.isArrowFunction(handler)||ts.isFunctionExpression(handler))||!ts.isBlock(handler.body))return false;
 const [req,res]=handler.parameters;
 if(!req||!res||!ts.isIdentifier(req.name)||!ts.isIdentifier(res.name)||handler.body.statements.length!==2)return false;
 const [declaration,send]=handler.body.statements;
 if(!declaration||!ts.isVariableStatement(declaration)||declaration.declarationList.declarations.length!==1||!send||!ts.isExpressionStatement(send))return false;
 const d=declaration.declarationList.declarations[0];
 if(!d||!ts.isIdentifier(d.name)||!d.initializer)return false;
 const lookup=ts.isAwaitExpression(d.initializer)?d.initializer.expression:d.initializer;
 if(!ts.isCallExpression(lookup)||!member(lookup.expression,'findUnique')||!ts.isPropertyAccessExpression(lookup.expression.expression)||lookup.arguments.length!==1)return false;
 const id=field(field(lookup.arguments[0],'where'),'id');
 if(!member(id,'id')||!member(id.expression,'params')||!ts.isIdentifier(id.expression.expression)||id.expression.expression.text!==req.name.text)return false;
 const output=send.expression;
 return ts.isCallExpression(output)&&member(output.expression,'json')&&ts.isIdentifier(output.expression.expression)&&output.expression.expression.text===res.name.text&&output.arguments.length===1&&!!output.arguments[0]&&ts.isIdentifier(output.arguments[0])&&output.arguments[0].text===d.name.text;
}
function validDecision(value:unknown):value is {verdict:'potential-idor'|'uncertain'|'no-signal';confidence:number}{
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 const v=value as Record<string,unknown>;
 return Object.keys(v).length===2&&['potential-idor','uncertain','no-signal'].includes(String(v.verdict))&&typeof v.confidence==='number'&&Number.isFinite(v.confidence)&&v.confidence>=0&&v.confidence<=1;
}
export function makeAuthzReviewer(complete?:Complete):Scanner{return {id:'llm-authz',async run(ctx){
 const {files,limited}=await pickRouteHandlers(ctx.repoDir);
 const findings:Finding[]=[];
 let reviewed=0;
 for(const file of files){
  if(!/\.[cm]?[jt]sx?$/.test(file))continue;
  const path=join(ctx.repoDir,file);if((await stat(path)).size>64*1024)continue;
  const ast=ts.createSourceFile(file,await readFile(path,'utf8'),ts.ScriptTarget.Latest,true);
  if(!ast.statements.some(s=>ts.isImportDeclaration(s)&&ts.isStringLiteral(s.moduleSpecifier)&&s.moduleSpecifier.text==='express'))continue;
  for(const s of ast.statements){
   if(reviewed>=15)break;
   if(!ts.isExpressionStatement(s)||!ts.isCallExpression(s.expression)||!candidate(s.expression))continue;
   reviewed++;
   let confirmed=false;
   if(complete)try{
    // Fixed structural facts only; no source, identifiers, paths, route strings, or user data.
    const decision=await complete('Classify a potential object authorization issue using only these observed local facts: GET handler, ID from request-path, single-ID ORM lookup, response sends selected object, no guard or additional middleware visible in this handler. Global controls unknown. Return JSON with verdict (potential-idor, uncertain, or no-signal) and confidence 0 to 1. Do not infer exploitability.');
    confirmed=validDecision(decision)&&decision.verdict==='potential-idor'&&decision.confidence>=.7;
   }catch{/* Keep qualified local evidence on provider failure. */}
   findings.push({id:randomUUID(),scanId:ctx.scanId,scanner:'llm-authz',ruleId:'authz.object-ownership',severity:confirmed?'high':'medium',confidence:confirmed?0.8:0.6,title:'Potential missing object-level authorization',file,line:ast.getLineAndCharacterOfPosition(s.getStart(ast)).line+1,
    explanation:'A simple handler selects and returns an object using a request path ID without a visible ownership constraint in that handler. '+(confirmed?'A model agreed with this limited signal. ':'Local structural signal only. ')+'Authentication and authorization elsewhere are not verified; this is not proof of exploitability.',
    fix:'Verify the caller identity and enforce object ownership or an authorized role before returning the resource. Test that one user cannot access another user’s resource.'});
  }
 }
 if(limited||reviewed>=15)findings.push({id:randomUUID(),scanId:ctx.scanId,scanner:'llm-authz',ruleId:'authz.coverage-limit',severity:'info',confidence:1,title:'Access-control review capped',explanation:'The route discovery or review limit was reached.'});
 return findings;
}};}
