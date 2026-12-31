// Local immutable V4 releases; never starts/restarts the live server unless explicitly launched.
import {readFile,writeFile,mkdir,rename,readdir,lstat,realpath} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
const sourceDefault=path.dirname(fileURLToPath(import.meta.url));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const slash=p=>p.replaceAll('\\','/');
const BUILD=/^[0-9]{8}T[0-9]{6}Z-[0-9a-f]{12}$/;
const prefix='visual-v4-release-';
const inside=(base,child)=>{const relative=path.relative(base,child);return relative!==''&&!relative.startsWith('..'+path.sep)&&relative!=='..'&&!path.isAbsolute(relative);};
function assert(ok,message){if(!ok)throw Error(message);}
function cleanRelative(p){
  assert(typeof p==='string'&&p.length>0&&!p.includes('\\')&&!p.startsWith('/')&&!p.split('/').some(x=>!x||x==='.'||x==='..'||/^(?:\.env(?:\..*)?|recordings|logs?|credentials|secrets)$/i.test(x)),'Unsafe release path');
  return p;
}
function pathsFor(src,requestPath){
  const project=path.dirname(src);
  if(/^\.\.\/data\/geo\/places\/(?:README\.md|[a-z0-9-]{3,48}\.json)$/.test(requestPath)||requestPath==='../asset-staging/PROVENANCE.md'){
    const p=cleanRelative(requestPath.slice(3));
    return {source:path.resolve(project,p),target:'release-deps/'+p};
  }
  if(requestPath==='./vendor/loaders/HDRLoader.js'){
    return {source:path.resolve(src,requestPath),target:requestPath.slice(2)};
  }
  if(requestPath.startsWith('../visual-v2/')){
    assert(requestPath.startsWith('../visual-v2/node_modules/three/'),'Unexpected V2 release dependency');
    const p=cleanRelative(requestPath.slice(3));return {source:path.resolve(project,p),target:'release-deps/'+p};
  }
  if(requestPath.startsWith('../visual-v3/')){
    assert(/^\.\.\/visual-v3\/(?:public\/|vendor\/|ASSET_PROVENANCE\.md$)/.test(requestPath),'Unexpected V3 release dependency');
    const p=cleanRelative(requestPath.slice(3));return {source:path.resolve(project,p),target:'release-deps/'+p};
  }
  assert(requestPath.startsWith('./'),'Unexpected static route path');
  const target=cleanRelative(requestPath.slice(2));
  assert(target.startsWith('public/')||target.startsWith('node_modules/@dimforge/rapier3d-compat/')||/^npc-[a-z-]+\.mjs$/.test(target)||target==='mp-server.mjs'||target==='ASSET_PROVENANCE.md','Unexpected V4 release dependency');
  return {source:path.resolve(src,target),target};
}
function parseRoutes(serve){
  const m=serve.match(/const assets\s*=\s*new Map\(\[([\s\S]*?)\]\);/);
  assert(m,'Static route map format changed; release cannot be validated');
  const routes=m[1].trim().split(/\r?\n/).filter(x=>x.trim()).map(line=>{
    const entry=line.match(/^\s*\['(\/[A-Za-z0-9._\/-]*)',\['([^']+)','([^']+)'\]\],?\s*$/);
    assert(entry,'Unrecognized static route entry; update release procedure');
    return {url:entry[1],requestPath:entry[2],type:entry[3]};
  });
  assert(routes.length>0&&new Set(routes.map(r=>r.url)).size===routes.length,'Missing or duplicate static route');
  assert(routes.some(r=>r.url==='/')&&routes.some(r=>r.url==='/drive.js'),'Missing main game route');
  assert(!routes.some(r=>r.url==='/build-id'),'Reserved build identity route already exists');
  return {routes,mapText:m[0]};
}
function jsImports(text){
  // Ignore vendor JSDoc import examples, not actual module syntax.
  text=text.replace(/\/\*[\s\S]*?\*\//g,' ').replace(/^\s*\/\/.*$/gm,' ');
  const imports=[];
  for(const m of text.matchAll(/\b(?:import|export)\s*(?:[A-Za-z0-9_$*,{}\s]+?\s*from\s*)?['"]([^'"\r\n]+)['"]/g))imports.push(m[1]);
  for(const m of text.matchAll(/\bimport\s*\(\s*['"]([^'"\r\n]+)['"]\s*\)/g))imports.push(m[1]);
  return imports;
}
function browserPath(url,relative){
  if(relative.startsWith('data:')||relative.startsWith('blob:'))return null;
  if(!relative.startsWith('.')&&!relative.startsWith('/'))return 'bare:'+relative;
  const resolved=new URL(relative,'http://127.0.0.1'+url);
  assert(resolved.origin==='http://127.0.0.1','External module import not allowed in local release');
  return resolved.pathname;
}
function checkBrowserGraph(textByRoute,routes){
  const routeSet=new Set(routes.map(r=>r.url));
  for(const [url,{type,text}] of textByRoute){
    let refs=[];
    if(type.includes('javascript')){
      refs=jsImports(text);
      for(const m of text.matchAll(/['"](?:\/(?!\/))([A-Za-z0-9._\/-]+\.(?:m?js|glb|css|png|jpe?g|webp|wasm))['"]/gi))refs.push('/'+m[1]);
    }
    else if(type==='text/html'){
      for(const m of text.matchAll(/\b(?:src|href)\s*=\s*['"](\/(?!\/)[^'"#?]+)['"]/gi))refs.push(m[1]);
    }else if(type==='text/css'){
      for(const m of text.matchAll(/url\(\s*['"]?(\/(?!\/)[^'")]+)['"]?\s*\)/g))refs.push(m[1]);
    }
    for(const spec of refs){
      const ref=browserPath(url,spec);
      if(ref===null)continue;
      if(url==='/vehicle-physics.js'&&ref==='bare:@dimforge/rapier3d-compat'&&text.includes("typeof window === 'undefined' ?")&&text.includes("import('/vendor/rapier.mjs')")&&routeSet.has('/vendor/rapier.mjs'))continue;
      assert(!ref.startsWith('bare:'),'Unmapped bare browser import '+spec+' from '+url);
      assert(routeSet.has(ref),'Missing static route '+ref+' referenced by '+url);
    }
  }
}
async function readSafe(filename,project){
  const resolved=await realpath(filename);
  assert(inside(project,resolved),'Release source escapes project root');
  const st=await lstat(filename);
  assert(st.isFile()&&!st.isSymbolicLink(),'Release source must be a regular file');
  return readFile(filename);
}
function buildId(){return new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z')+'-'+randomUUID().replaceAll('-','').slice(0,12);}
async function enumerate(root,sub=''){
  const output=[];
  for(const entry of await readdir(path.join(root,sub),{withFileTypes:true})){
    const name=sub?sub+'/'+entry.name:entry.name;
    cleanRelative(name);
    if(entry.isSymbolicLink())throw Error('Symbolic link in release: '+name);
    if(entry.isDirectory())output.push(...await enumerate(root,name));
    else if(entry.isFile())output.push(name);
    else throw Error('Unsupported release entry: '+name);
  }
  return output.sort();
}
async function validateDirectory(dir,expectedId,{checkName=true}={}){
  const root=await realpath(dir),manifest=JSON.parse(await readFile(path.join(root,'release-manifest.json'),'utf8'));
  assert(manifest.schema===1&&BUILD.test(manifest.buildId)&&(!expectedId||manifest.buildId===expectedId),'Invalid release build ID');
  if(checkName)assert(path.basename(root)===prefix+manifest.buildId,'Release folder/build ID mismatch');
  assert(Array.isArray(manifest.files)&&Array.isArray(manifest.routes)&&manifest.files.length>0&&manifest.routes.length>0,'Invalid release manifest');
  const paths=manifest.files.map(f=>cleanRelative(f.path));
  assert(new Set(paths).size===paths.length&&!paths.includes('release-manifest.json'),'Duplicate release manifest path');
  const tree=await enumerate(root);
  assert(JSON.stringify(tree)===JSON.stringify([...paths,'release-manifest.json'].sort()),'Release tree does not match manifest');
  for(const f of manifest.files){
    const bytes=await readSafe(path.join(root,f.path),root);
    assert(Number.isSafeInteger(f.bytes)&&f.bytes===bytes.length&&f.sha256===sha(bytes),'Release hash mismatch: '+f.path);
  }
  const routeUrls=new Set();
  for(const r of manifest.routes){
    assert(typeof r.url==='string'&&r.url.startsWith('/')&&!routeUrls.has(r.url)&&paths.includes(cleanRelative(r.path)),'Invalid manifest route: '+r.url);
    routeUrls.add(r.url);
  }
  const served=await readFile(path.join(root,'serve.mjs'),'utf8');
  const copied=served.match(/const assets\s*=\s*new Map\(\[([\s\S]*?)\]\);/);
  assert(copied,'Invalid copied route table');
  for(const r of manifest.routes)assert(copied[0].includes(JSON.stringify([r.url,['./'+r.path,r.type]])),'Manifest route mismatch: '+r.url);
  assert(routeUrls.has('/')&&routeUrls.has('/drive.js')&&routeUrls.has('/build-id'),'Missing key release route');
  const identity=JSON.parse(await readFile(path.join(root,'build-id.json'),'utf8'));
  assert(identity.buildId===manifest.buildId&&served.includes("'x-monsoon-build-id':'"+manifest.buildId+"'"),'Release build identity mismatch');
  return manifest;
}
export async function verifyRelease(dir){return validateDirectory(path.resolve(dir));}
export async function inspectReleaseSource(sourceDir=sourceDefault){
  const src=await realpath(sourceDir),project=await realpath(path.dirname(src));
  assert(path.basename(src)==='visual-v4','Expected V4 source directory');
  const serve=(await readSafe(path.join(src,'serve.mjs'),project)).toString('utf8');
  const {routes}=parseRoutes(serve);
  const textByRoute=new Map();
  for(const r of routes){
    const paths=pathsFor(src,r.requestPath);
    const bytes=await readSafe(paths.source,project);
    if(r.type.startsWith('text/'))textByRoute.set(r.url,{type:r.type,text:bytes.toString('utf8')});
  }
  checkBrowserGraph(textByRoute,routes);
  return {routes:routes.length};
}
export async function createRelease({sourceDir=sourceDefault,id=buildId()}={}){
  assert(BUILD.test(id),'Invalid build ID');
  const src=await realpath(path.resolve(sourceDir)),project=await realpath(path.dirname(src));
  assert(path.basename(src)==='visual-v4','Expected V4 source directory');
  const final=path.resolve(project,prefix+id),candidate=final+'.building';
  assert(inside(project,final)&&inside(project,candidate),'Release path outside project');
  // Candidate is deliberately never reused or recursively removed on failure.
  await mkdir(candidate,{recursive:false});
  const fileRecords=new Map(),sourceHashes=new Map(),textByRoute=new Map(),routeRecords=[];
  async function write(target,bytes){
    cleanRelative(target);
    assert(!fileRecords.has(target),'Duplicate target '+target);
    const dest=path.join(candidate,target);
    assert(inside(candidate,dest),'Unsafe release destination');
    await mkdir(path.dirname(dest),{recursive:true});
    await writeFile(dest,bytes,{flag:'wx'});
    fileRecords.set(target,{path:target,bytes:bytes.length,sha256:sha(bytes)});
  }
  async function copy(source,target){
    if(fileRecords.has(target))return readFile(path.join(candidate,target));
    const bytes=await readSafe(source,project);
    sourceHashes.set(source,sha(bytes));await write(target,bytes);return bytes;
  }
  const serveFile=path.join(src,'serve.mjs');
  const originalBytes=await readSafe(serveFile,project);
  const original=originalBytes.toString('utf8').replace(/^\uFEFF/,'');
  sourceHashes.set(serveFile,sha(originalBytes));
  const {routes,mapText}=parseRoutes(original);
  for(const r of routes){
    const resolved=pathsFor(src,r.requestPath);
    const bytes=await copy(resolved.source,resolved.target);
    routeRecords.push({url:r.url,path:resolved.target,type:r.type});
    if(r.type.startsWith('text/'))textByRoute.set(r.url,{type:r.type,text:bytes.toString('utf8')});
  }
  // Copy only relative server-runtime modules; no test, smoke script, dotenv or source assets.
  const visited=new Set();
  async function serverDeps(text,current){
    for(const spec of jsImports(text)){
      if(spec.startsWith('node:'))continue;
      if(spec==='./public/vehicle-presets.js'&&current===path.join(src,'mp-server.mjs')){
        assert(fileRecords.has('public/vehicle-presets.js'),'Missing shared vehicle presets');
        continue;
      }
      assert(spec.startsWith('./')&&/^\.\/(npc-[a-z-]+|mp-server)\.mjs$/.test(spec),'Unexpected server import '+spec);
      const target=slash(path.relative(src,path.resolve(path.dirname(current),spec)));
      assert(/^(npc-[a-z-]+|mp-server)\.mjs$/.test(target)&&!target.includes('smoke'),'Unexpected backend module');
      if(visited.has(target))continue;
      visited.add(target);
      const bytes=await copy(path.join(src,target),target);
      await serverDeps(bytes.toString('utf8'),path.join(src,target));
    }
  }
  await serverDeps(original,serveFile);
  // All runtime dependency licenses and package metadata actually used by this route graph.
  const packages=[['./node_modules/@dimforge/rapier3d-compat/',''],['../visual-v2/node_modules/three/','']];
  for(const [dep] of packages){
    if(!routes.some(r=>r.requestPath.startsWith(dep)))continue;
    for(const item of ['LICENSE','package.json']){
      const f=pathsFor(src,dep+item);await copy(f.source,f.target);
    }
  }
  for(const filename of ['package.json','package-lock.json'])await copy(path.join(src,filename),filename);
  routeRecords.push({url:'/build-id',path:'build-id.json',type:'application/json'});
  await write('build-id.json',Buffer.from(JSON.stringify({buildId:id})+'\n'));
  checkBrowserGraph(textByRoute,routeRecords);
  const copiedTable='const assets=new Map([\n'+routeRecords.map(r=>JSON.stringify([r.url,['./'+r.path,r.type]])).join(',\n')+'\n]);';
  assert(original.includes('const headers={'),'Cannot inject verified build header');
  assert(original.includes("new URL('./recordings/',import.meta.url)"),'Cannot preserve external recordings path');
  // Only the COPIED server changes. Keep persistent user clips outside this release folder.
  const adjusted=original.replace(mapText,copiedTable).replace('const headers={',"const headers={'x-monsoon-build-id':'"+id+"',").replace("new URL('./recordings/',import.meta.url)","new URL('../visual-v4/recordings/',import.meta.url)");
  await write('serve.mjs',Buffer.from(adjusted,'utf8'));
  // Detect edits during copy before declaring a release. Old unmodified releases are never touched.
  for(const [filename,initial] of sourceHashes)assert(sha(await readSafe(filename,project))===initial,'Source changed during release; retry after editing stops');
  for(const f of fileRecords.values()){
    if(!/\.(?:m?js)$/.test(f.path))continue;
    const check=spawnSync(process.execPath,['--check',path.join(candidate,f.path)],{cwd:candidate,stdio:'ignore',windowsHide:true});
    assert(check.status===0,'JavaScript parse failed: '+f.path);
  }
  const manifest={schema:1,buildId:id,createdAt:new Date().toISOString(),files:[...fileRecords.values()].sort((a,b)=>a.path.localeCompare(b.path)),routes:routeRecords};
  await writeFile(path.join(candidate,'release-manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
  await validateDirectory(candidate,id,{checkName:false});
  // No destination overwrite. Newly created candidate/final must both stay under the same project.
  try{await lstat(final);throw Error('Release already exists');}catch(err){if(err.code!=='ENOENT')throw err;}
  await rename(candidate,final);
  await verifyRelease(final);
  return {dir:final,buildId:id,files:manifest.files.length,routes:manifest.routes.length};
}
export async function launchRelease(dir,{port=8793,env=process.env,stdio='inherit'}={}){
  assert(Number.isInteger(port)&&port>=1&&port<=65535,'Invalid port');
  const root=path.resolve(dir),manifest=await verifyRelease(root);
  const child=spawn(process.execPath,[path.join(root,'serve.mjs')],{cwd:root,env:{...env,MONSOON_PORT:String(port)},stdio,windowsHide:true});
  return {child,manifest,port};
}
async function main(){
  const [command,dir,portStr]=process.argv.slice(2);
  if(command==='inspect'){console.log(JSON.stringify(await inspectReleaseSource()));return;}
  if(command==='snapshot'){const result=await createRelease();console.log(JSON.stringify(result));return;}
  if(command==='verify'&&dir){const m=await verifyRelease(dir);console.log(JSON.stringify({buildId:m.buildId,files:m.files.length,routes:m.routes.length}));return;}
  if(command==='launch'&&dir){
    const {child,manifest,port}=await launchRelease(dir,{port:portStr?Number(portStr):8793});
    console.log('GalliBound release '+manifest.buildId+' at http://127.0.0.1:'+port);
    const stop=()=>child.kill();process.once('SIGINT',stop);process.once('SIGTERM',stop);
    child.once('error',()=>{process.exitCode=1;});child.once('exit',code=>{process.exitCode=code??1;});
    return;
  }
  throw Error('Usage: node local-release.mjs snapshot | verify <release-dir> | launch <release-dir> [port]');
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url)main().catch(err=>{console.error('Release failed: '+err.message);process.exitCode=1;});




