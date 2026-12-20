import {readdir,readFile,stat} from 'node:fs/promises';
import {join,relative,sep} from 'node:path';
import ts from 'typescript';
const MAX_ROUTES=15,MAX_FILES=600,MAX_ENTRIES=3000,MAX_BYTES=64*1024;
const METHODS=new Set(['get','post','put','patch','delete','head','options','all']);
const EXCLUDED=new Set(['node_modules','.git','.next','dist','build','vendor','venv','.venv','__pycache__']);
function isRouteFile(file:string,source:string):boolean{
 if(file.endsWith('.py'))return /(?:^|\n)\s*(?:from\s+flask\s+import|import\s+flask\b)/.test(source)&&/(?:^|\n)\s*@\w+\.(?:route|get|post|put|patch|delete)\s*\(/.test(source);
 const ast=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true);
 const next=/(?:^|[/\\])route\.[cm]?[jt]sx?$/.test(file);
 let match=false;
 function visit(node:ts.Node){
  if(match)return;
  if(next&&(ts.isFunctionDeclaration(node)||ts.isVariableStatement(node))&&node.modifiers?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword)){
   const names=ts.isFunctionDeclaration(node)?[node.name?.text]:node.declarationList.declarations.map(d=>ts.isIdentifier(d.name)?d.name.text:undefined);
   if(names.some(n=>n&&n===n.toUpperCase()&&METHODS.has(n.toLowerCase())))match=true;
  }
  if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)&&METHODS.has(node.expression.name.text)&&node.arguments.length>=2){
   const first=node.arguments[0];
   if(first&&ts.isStringLiteralLike(first)&&first.text.startsWith('/'))match=true;
  }
  if(!match)ts.forEachChild(node,visit);
 }
 visit(ast);return match;
}
/** Candidate discovery only; a route-like call is not proof of a vulnerability or even a registered route. */
export async function pickRouteHandlers(dir:string):Promise<{files:string[];limited:boolean}>{
 const files:string[]=[];let limited=false,visited=0,inspected=0,stop=false;
 async function walk(current:string,depth=0){
  if(depth>30){limited=true;return;}
  const items=await readdir(current,{withFileTypes:true});items.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
  for(const item of items){
   if(stop)return;
   if(++visited>MAX_ENTRIES){limited=true;stop=true;return;}
   if(EXCLUDED.has(item.name)||item.isSymbolicLink())continue;
   const path=join(current,item.name);
   if(item.isDirectory()){await walk(path,depth+1);continue;}
   if(!item.isFile()||!(/\.(?:[cm]?[jt]sx?|py)$/.test(item.name)))continue;
   if(++inspected>MAX_FILES){limited=true;stop=true;return;}
   if((await stat(path)).size>MAX_BYTES){limited=true;continue;}
   const source=await readFile(path,'utf8');
   if(!isRouteFile(path,source))continue;
   if(files.length>=MAX_ROUTES){limited=true;stop=true;return;}
   files.push(relative(dir,path).split(sep).join('/'));
  }
 }
 await walk(dir);return {files,limited};
}
