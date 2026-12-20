import {expect,test,vi} from 'vitest';
import {mkdtemp,mkdir,writeFile,symlink,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pickRouteHandlers} from './pickRouteHandlers.ts';
import {makeAuthzReviewer} from './authz.ts';
async function withRepo(use:(dir:string)=>Promise<void>){const dir=await mkdtemp(join(tmpdir(),'authz-fixture-'));try{await use(dir);}finally{await rm(dir,{recursive:true,force:true});}}
test('picks Express, Next.js and Flask route candidates but ignores comments, strings and symlinks',async()=>withRepo(async dir=>{
 await mkdir(join(dir,'app','api'),{recursive:true});
 await writeFile(join(dir,'app','api','route.ts'),'export async function GET(request: Request) { return Response.json({ok:true}); }');
 await writeFile(join(dir,'express.js'),"import express from 'express'; const app=express(); app.get('/records/:id', (req,res)=>res.json({}));");
 await writeFile(join(dir,'flask.py'),"from flask import Flask\napp=Flask(__name__)\n@app.route('/records/<int:id>')\ndef get_record(id):\n return {}\n");
 await writeFile(join(dir,'not-route.js'),"// app.get('/x', handler);\nconst example=\"app.get('/x', handler)\";");
 await mkdir(join(dir,'node_modules'));await writeFile(join(dir,'node_modules','ignored.js'),"app.get('/x',handler);");
 await symlink(join(dir,'express.js'),join(dir,'linked.js'));
 expect(await pickRouteHandlers(dir)).toEqual({files:['app/api/route.ts','express.js','flask.py'],limited:false});
}));
test('caps route candidates at fifteen in stable order and reports coverage limit',async()=>withRepo(async dir=>{
 for(let i=0;i<20;i++)await writeFile(join(dir,`route-${String(i).padStart(2,'0')}.js`),"import express from 'express'; const app=express(); app.get('/x', (req,res)=>res.json({}));");
 const result=await pickRouteHandlers(dir);
 expect(result.files).toHaveLength(15);expect(result.files[0]).toBe('route-00.js');expect(result.files[14]).toBe('route-14.js');expect(result.limited).toBe(true);
}));

const route=(secured=false)=>`import express from 'express'; const app=express();
app.get('/private-resource/:id', ${secured?'requireLogin, ':''}async (req,res)=>{
 const item=await db.invoice.findUnique({where:{id:req.params.id${secured?',ownerId:req.user.id':''}}});
 res.json(item);
});`;
test('reports a potential object-authorization issue only when local evidence and validated model classification agree',async()=>withRepo(async dir=>{
 await writeFile(join(dir,'private-route.js'),route());
 const complete=vi.fn(async()=>({verdict:'potential-idor',confidence:.85}));
 const result=await makeAuthzReviewer(complete).run({scanId:'scan',repoDir:dir,owner:'private-owner',repo:'private-repo'});
 expect(result).toHaveLength(1);expect(result[0]).toMatchObject({ruleId:'authz.object-ownership',severity:'high',confidence:.8,file:'private-route.js'});
 expect(complete).toHaveBeenCalledTimes(1);
 const prompt=JSON.stringify(complete.mock.calls);
 for(const data of ['private-resource','private-route','private-owner','private-repo','db.invoice','req.params',dir])expect(prompt).not.toContain(data);
 expect(prompt).toContain('request-path');
}));
test('does not send guarded or owner-scoped routes for classification, and falls back to a qualified static signal',async()=>withRepo(async dir=>{
 await writeFile(join(dir,'guarded.js'),route(true));
 const complete=vi.fn(async()=>({verdict:'potential-idor',confidence:.99}));
 const ctx={scanId:'scan',repoDir:dir,owner:'a',repo:'b'};
 expect(await makeAuthzReviewer(complete).run(ctx)).toEqual([]);expect(complete).not.toHaveBeenCalled();
 await writeFile(join(dir,'candidate.js'),route());
 const invalid=vi.fn(async()=>({verdict:'potential-idor',confidence:9}));
 const result=await makeAuthzReviewer(invalid).run(ctx);
 expect(result).toHaveLength(1);expect(result[0]).toMatchObject({severity:'medium',confidence:.6});expect(result[0]?.explanation).toContain('not verified');
}));

const nextRoute=(guarded=false)=>`export async function GET(req: Request, {params}: {params: Promise<{id:string}>}) {
 const {id}=await params;
 const item=await db.invoice.findUnique({where:{id${guarded?',ownerId:session.user.id':''}}});
 return Response.json(item);
}`;
const flaskRoute=(guarded=false)=>`from flask import Flask, jsonify
app = Flask(__name__)
@app.get('/private-resource/<int:id>')
${guarded?'@login_required\n':''}def read_record(id):
    item = Invoice.query.get(id)
    return jsonify(item.to_dict())
`;
test('detects direct dynamic Next.js GET and Flask single-ID object returns without executing source',async()=>withRepo(async dir=>{
 const next='app/api/invoices/[id]/route.ts';
 await mkdir(join(dir,'app','api','invoices','[id]'),{recursive:true});
 await writeFile(join(dir,next),nextRoute());
 await writeFile(join(dir,'flask.py'),flaskRoute()+'\nraise RuntimeError("must never execute")\n');
 const ctx={scanId:'scan',repoDir:dir,owner:'a',repo:'b'};
 const result=await makeAuthzReviewer().run(ctx);
 expect(result).toEqual([
  expect.objectContaining({file:next,line:1,ruleId:'authz.object-ownership',severity:'medium'}),
  expect.objectContaining({file:'flask.py',line:4,ruleId:'authz.object-ownership',severity:'medium'}),
 ]);
}));
test('does not classify owner-scoped Next.js or decorated Flask routes, and ignores Flask string literals',async()=>withRepo(async dir=>{
 await mkdir(join(dir,'app','api','invoices','[id]'),{recursive:true});
 await writeFile(join(dir,'app','api','invoices','[id]','route.ts'),nextRoute(true));
 await writeFile(join(dir,'guarded.py'),flaskRoute(true));
 await writeFile(join(dir,'string.py'),"example = '''\n"+flaskRoute()+"\n'''");
 expect(await makeAuthzReviewer().run({scanId:'scan',repoDir:dir,owner:'a',repo:'b'})).toEqual([]);
}));
test('reports incomplete access-control coverage instead of silently ignoring invalid Flask syntax',async()=>withRepo(async dir=>{
 await writeFile(join(dir,'broken.py'),flaskRoute()+'\ninvalid = (');
 expect(await makeAuthzReviewer().run({scanId:'scan',repoDir:dir,owner:'a',repo:'b'})).toEqual([expect.objectContaining({ruleId:'authz.parser-incomplete',severity:'info',file:'broken.py'})]);
}));
