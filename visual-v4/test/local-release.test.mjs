import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,access,readdir} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createServer} from 'node:net';
import {createRelease,verifyRelease,launchRelease,inspectReleaseSource} from '../local-release.mjs';
const fakeServe=`import{createServer}from'node:http';
import{readFile}from'node:fs/promises';
import './npc-voice-server.mjs';
const assets=new Map([
['/',['./public/index.html','text/html']],
['/drive.js',['./public/drive.js','text/javascript']],
['/vendor/three.module.js',['../visual-v2/node_modules/three/build/three.module.js','text/javascript']],
['/vendor/rapier.mjs',['./node_modules/@dimforge/rapier3d-compat/dist/rapier.mjs','text/javascript']],
['/assets/person.glb',['../visual-v3/public/assets/person.glb','model/gltf-binary']]
]);
const headers={'cache-control':'no-store'};
const recordingDir=new URL('./recordings/',import.meta.url);
const port=Number(process.env.MONSOON_PORT||8793);
createServer(async(req,res)=>{const r=assets.get(new URL(req.url,'http://localhost').pathname);if(!r){res.writeHead(404);return res.end();}try{const bytes=await readFile(new URL(r[0],import.meta.url));res.writeHead(200,{...headers,'content-type':r[1]});res.end(bytes);}catch{res.writeHead(404);res.end();}}).listen(port,'127.0.0.1',()=>console.log('ready'));
`;
async function fixture(){
 const root=await mkdtemp(path.join(os.tmpdir(),'monsoon-release-test-')),src=path.join(root,'visual-v4');
 const files={
 'visual-v4/serve.mjs':fakeServe,
 'visual-v4/package.json':'{"type":"module","private":true}',
 'visual-v4/package-lock.json':'{"lockfileVersion":3}',
 'visual-v4/public/index.html':'<script type="module" src="/drive.js"></script>',
 'visual-v4/public/drive.js':"import '/vendor/three.module.js';import '/vendor/rapier.mjs';const model='/assets/person.glb';",
 'visual-v4/npc-voice-server.mjs':"import './npc-task-intents.mjs';",
 'visual-v4/npc-task-intents.mjs':'export const ready=true;',
 'visual-v4/node_modules/@dimforge/rapier3d-compat/dist/rapier.mjs':'export const ready=true;',
 'visual-v4/node_modules/@dimforge/rapier3d-compat/package.json':'{"type":"module"}',
 'visual-v4/node_modules/@dimforge/rapier3d-compat/LICENSE':'Fixture license',
 'visual-v2/node_modules/three/build/three.module.js':'export const ready=true;',
 'visual-v2/node_modules/three/package.json':'{"type":"module"}',
 'visual-v2/node_modules/three/LICENSE':'Fixture license',
 'visual-v3/public/assets/person.glb':'synthetic model bytes',
 'visual-v4/.env':'FAKE_TEST_VALUE=not-a-real-secret',
 'visual-v4/recordings/private.webm':'mock recording excluded',
 'visual-v4/logs/local.log':'mock log excluded',
 'visual-v4/source-assets/raw.glb':'unused model excluded'};
 for(const [f,data] of Object.entries(files)){const abs=path.join(root,f);await mkdir(path.dirname(abs),{recursive:true});await writeFile(abs,data);}
 return {root,src};
}
async function freePort(){
 const net=createServer();await new Promise((r,j)=>{net.once('error',j);net.listen(0,'127.0.0.1',r);});
 const port=net.address().port;await new Promise(r=>net.close(r));return port;
}
test('isolated snapshot excludes local mutable files, internalizes sibling assets, verifies hashes, and serves build identity from an ephemeral no-key port',async()=>{
 const {root,src}=await fixture();
 assert.equal((await inspectReleaseSource(src)).routes,5);
 const result=await createRelease({sourceDir:src,id:'20270101T000000Z-123456789abc'});
 assert.equal(path.dirname(result.dir),root);
 const manifest=await verifyRelease(result.dir);
 assert.equal(manifest.buildId,result.buildId);assert.equal(manifest.routes.length,6);
 for(const excluded of ['.env','recordings','logs','source-assets'])await assert.rejects(access(path.join(result.dir,excluded)));
 assert.ok(manifest.files.some(x=>x.path==='release-deps/visual-v2/node_modules/three/LICENSE'));
 assert.ok(manifest.files.some(x=>x.path==='release-deps/visual-v3/public/assets/person.glb'));
 await writeFile(path.join(root,'visual-v3/public/assets/person.glb'),'changed source only');
 await writeFile(path.join(src,'public/drive.js'),'source changed');
 await verifyRelease(result.dir);
 const port=await freePort();
 const {child}=await launchRelease(result.dir,{port,env:{...process.env,OPENAI_API_KEY:''},stdio:['ignore','pipe','pipe']});
 try{
   await new Promise((r,j)=>{const timer=setTimeout(()=>j(Error('local server startup timeout')),10000);child.stdout.once('data',()=>{clearTimeout(timer);r();});child.once('error',e=>{clearTimeout(timer);j(e);});child.once('exit',c=>{clearTimeout(timer);j(Error('local server exited '+c));});});
   const origin='http://127.0.0.1:'+port;
   for(const route of manifest.routes){
     const response=await fetch(origin+route.url);assert.equal(response.status,200,route.url);
     assert.equal(response.headers.get('x-monsoon-build-id'),manifest.buildId);
     const bytes=Buffer.from(await response.arrayBuffer());
     assert.equal(bytes.length,manifest.files.find(f=>f.path===route.path).bytes);
     if(route.url==='/build-id')assert.equal(JSON.parse(bytes).buildId,manifest.buildId);
     if(route.url==='/assets/person.glb')assert.equal(bytes.toString(),'synthetic model bytes');
   }
 }finally{child.kill();}
 await writeFile(path.join(result.dir,'public','drive.js'),'tampered release');
 await assert.rejects(verifyRelease(result.dir),/hash mismatch/);
});
test('missing browser dependency fails preflight and snapshot remains unpromoted',async()=>{
 const {root,src}=await fixture();
 await writeFile(path.join(src,'public/drive.js'),"import '/absent.js';");
 await assert.rejects(inspectReleaseSource(src),/Missing static route/);
 await assert.rejects(createRelease({sourceDir:src,id:'20270101T000000Z-abcdefabcdef'}),/Missing static route/);
 const siblings=await readdir(root);
 assert.ok(!siblings.includes('visual-v4-release-20270101T000000Z-abcdefabcdef'));
});

