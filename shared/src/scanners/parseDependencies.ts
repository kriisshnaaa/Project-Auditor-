import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
export type Dependency = { ecosystem: 'npm' | 'PyPI'; name: string; version?: string };
type Json = Record<string, unknown>;
const object = (v: unknown): Json => v && typeof v === 'object' && !Array.isArray(v) ? v as Json : {};
const validName = (name: string) => /^(?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]{0,213}$/i.test(name);
const exact = (v: unknown): string | undefined => typeof v === 'string' && /^\d[0-9a-z.+!_-]{0,79}$/i.test(v) ? v : undefined;
export async function parseDependencies(dir: string, options: { publicOnly?: boolean; onExcluded?: (count:number)=>void } = {}): Promise<Dependency[]> {
 const exclude=new Set<string>();
 const publicScoped=new Set<string>();
 const customScopes=new Set<string>();
 let customNpm=false, customPython=false;
 const dependencies = new Map<string,Dependency>();
 function add(ecosystem:Dependency['ecosystem'],name:string,version?:string) {
  if (!validName(name)) return;
  if (ecosystem==='PyPI') name=name.toLowerCase().replace(/[-_.]+/g,'-');
  const d:Dependency={ecosystem,name,...(version?{version}:{})};
  dependencies.set( ecosystem+':'+name+':'+(version??''),d);
 }
 function npm(name:string,data:Json) {
  // Unknown/custom registries and unresolved links must not be sent to a public advisory endpoint.
  const publicRegistry=typeof data.resolved==='string' && data.resolved.startsWith('https://registry.npmjs.org/');
  const safeOrigin=publicRegistry || (data.resolved===undefined && !name.startsWith('@'));
  if(publicRegistry) publicScoped.add(name);
  if((!safeOrigin && data.resolved!==undefined) || data.link) exclude.add('npm:'+name);
  add('npm',name,safeOrigin && !data.link ? exact(data.version) : undefined);
 }
 function oldLock(items:Json,depth=0) {
  if(depth>30) throw new Error('Dependency tree depth limit exceeded');
  for(const [name,raw] of Object.entries(items)) {
   const d=object(raw); npm(name,d); oldLock(object(d.dependencies),depth+1);
  }
 }
 async function walk(path:string,depth=0) {
  if(depth>30) throw new Error('Manifest search depth limit exceeded');
  for(const entry of (await readdir(path,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))) {
   const full=join(path,entry.name);
   if(entry.isDirectory() && !['node_modules','.git','.venv','venv'].includes(entry.name)) await walk(full,depth+1);
   if(!entry.isFile() || !['package-lock.json','requirements.txt','package.json','.npmrc'].includes(entry.name)) continue;
   if((await stat(full)).size>5_000_000) throw new Error('Manifest size limit exceeded');
   const raw=await readFile(full,'utf8');
   if(entry.name==='.npmrc'){
    for(const line of raw.split(/\r?\n/)){
     const match=/^\s*(?:(@[\w.-]+):)?registry\s*=\s*(.*?)\s*$/i.exec(line);
     if(match && !/^https:\/\/registry\.npmjs\.org\/?$/.test(match[2]??'')){
      if(match[1]) customScopes.add(match[1].toLowerCase()); else customNpm=true;
     }
    }
   } else if(entry.name==='package-lock.json') {
    const lock=object(JSON.parse(raw));
    if(lock.lockfileVersion===2||lock.lockfileVersion===3) {
     for(const [key,value] of Object.entries(object(lock.packages))) {
      const name=key.split('node_modules/').at(-1);
      if(key.includes('node_modules/') && name) npm(name,object(value));
     }
    } else if(lock.lockfileVersion===1) oldLock(object(lock.dependencies));
    else throw new Error('Unsupported npm lockfile format');
   } else if(entry.name==='package.json') {
    const manifest=object(JSON.parse(raw));
    if(typeof manifest.name==='string')exclude.add('npm:'+manifest.name);
    for(const field of ['dependencies','devDependencies','optionalDependencies','peerDependencies']) for(const [name,spec] of Object.entries(object(manifest[field]))) {
     if(typeof spec!=='string'||!/^[0-9a-zA-Z*~^<>=.| +_-]+$/.test(spec.trim()))exclude.add('npm:'+name);
     add('npm',name);
    }
   } else {
    const customIndex=/^\s*(?:--(?:extra-)?index-url|--find-links|--no-index|-i(?:\s|=)|-f(?:\s|=))/m.test(raw);
    if(customIndex)customPython=true;
    for(const line of raw.split(/\r?\n/)) {
     const value=line.trim().split(/\s+#/)[0] ?? '';
     if(/^(?:[a-z][a-z0-9+.-]*:\/\/|git\+)/i.test(value))continue;
     const m=/^([a-z0-9][a-z0-9._-]*)(?:\[[^\]]+\])?\s*(.*)$/i.exec(value);
     if(!m?.[1]) continue;
     const pin=/^==\s*([^\s;]+)\s*(?:;.*)?$/.exec(m[2] ?? '');
     if(/^\s*@/.test(m[2]??''))exclude.add('PyPI:'+m[1].toLowerCase().replace(/[-_.]+/g,'-'));
     add('PyPI',m[1],pin&&!customIndex?exact(pin[1]):undefined);
    }
   }
  }
 }
 await walk(dir);
 const all=[...dependencies.values()];
 const resolved=new Set(all.filter(d=>d.version).map(d=>d.ecosystem+':'+d.name));
 const normalized=all.filter(d=>d.version||!resolved.has(d.ecosystem+':'+d.name));
 if(!options.publicOnly)return normalized;
 const eligible=normalized.filter(d=>!exclude.has(d.ecosystem+':'+d.name) && (d.ecosystem==='PyPI'? !customPython : !customNpm && (!d.name.startsWith('@') || (publicScoped.has(d.name) && !customScopes.has((d.name.split('/')[0]??'').toLowerCase())))));
 options.onExcluded?.(normalized.length-eligible.length);
 return eligible;
}
