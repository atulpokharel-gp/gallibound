import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {readFileSync,readdirSync} from 'node:fs';
import {createServer} from 'node:net';
import {validatePlace} from '../public/places.js';
import {inspectReleaseSource} from '../local-release.mjs';

const root=new URL('../',import.meta.url);
const free=()=>new Promise((res,rej)=>{const s=createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>res(p));});s.on('error',rej);});
let child,origin;
test.before(async()=>{const port=await free();origin='http://127.0.0.1:'+port;
 child=spawn(process.execPath,['serve.mjs'],{cwd:root,env:{...process.env,MONSOON_PORT:String(port)},stdio:['ignore','pipe','pipe']});
 await new Promise((res,rej)=>{const t=setTimeout(()=>rej(Error('server did not start')),8000);child.stdout.on('data',d=>{if(String(d).includes('http://127.0.0.1'))res(clearTimeout(t));});child.on('exit',c=>rej(Error('server exited '+c)));});});
test.after(()=>child?.kill());
const get=async p=>{const r=await fetch(origin+p);return {status:r.status,type:r.headers.get('content-type'),body:Buffer.from(await r.arrayBuffer()),headers:r.headers};};

test('every place JSON, PBR texture and HDRI is served with the right type and passes validation',async()=>{
 const index=JSON.parse((await get('/places/index.json')).body);assert.ok(index.places.length>=15);
 for(const p of index.places){const r=await get('/places/'+p.id+'.json');assert.equal(r.status,200,p.id);assert.match(r.type,/application\/json/);validatePlace(JSON.parse(r.body));}
 for(const m of ['Asphalt033','Bricks105','PaintedPlaster017','Concrete048','Ground111'])for(const k of ['color','normal','rough']){const r=await get(`/assets/pbr/${m}.${k}.jpg`);assert.equal(r.status,200,m+k);assert.equal(r.type,'image/jpeg');assert.equal(r.body[0],0xff);assert.equal(r.body[1],0xd8);}
 const hdr=await get('/assets/sky/kloofendal_48d_partly_cloudy_puresky_1k.hdr');assert.equal(hdr.status,200);assert.match(hdr.body.subarray(0,10).toString(),/#\?RADIANCE/);
 assert.equal((await get('/assets/sky/overcast_soil_puresky_1k.hdr')).status,200);
});

test('attribution and provenance documents are served',async()=>{
 const places=await get('/places-credits');assert.equal(places.status,200);assert.match(places.body.toString(),/OpenStreetMap contributors/);assert.match(places.body.toString(),/ODbL/);
 const pbr=await get('/pbr-credits');assert.equal(pbr.status,200);assert.match(pbr.body.toString(),/CC0/);
 const html=(await get('/')).body.toString();assert.match(html,/id="osm-credit"/);assert.match(html,/openstreetmap\.org\/copyright/);assert.match(html,/id="place"/);
});

test('path traversal, unknown ids and non-GET are refused; CSP is unchanged and still blocks third parties',async()=>{
 for(const p of ['/places/../serve.mjs','/places/%2e%2e/serve.mjs','/places/nonexistent.json','/places/index.json/../../package.json','/assets/pbr/../../serve.mjs','/assets/pbr/Asphalt033.color.jpg%00.txt','/assets/sky/x.hdr'])assert.equal((await get(p)).status,404,p);
 assert.equal((await fetch(origin+'/places/index.json',{method:'POST',body:'x'})).status,404);
 const csp=(await get('/')).headers.get('content-security-policy');assert.match(csp,/connect-src 'self' blob:;/);assert.doesNotMatch(csp,/https?:|\*/);
});

test('every module the places layer imports is served (no 404 at runtime)',async()=>{
 const seen=new Set(),queue=['/atlas.js','/gps.js','/asan-city.js','/road-network.js','/road-gate.js','/pipal-danda.js','/travel-stop.js','/world-graph.js','/place-mode.js','/place-world.js','/places.js','/vendor/loaders/HDRLoader.js'];
 while(queue.length){const p=queue.shift();if(seen.has(p))continue;seen.add(p);const r=await get(p);assert.equal(r.status,200,p);assert.match(r.type,/javascript/);
  for(const m of r.body.toString().matchAll(/(?:from\s+|import\()\s*'(\/[^']+)'/g))queue.push(m[1]);}
 assert.ok(seen.has('/vendor/three.module.js')&&seen.has('/vendor/utils/BufferGeometryUtils.js'));
});

test('drive.js wiring: places hooks present, shared navigation for street and mapped districts, street controls guarded in place mode',()=>{
 const src=readFileSync(new URL('public/drive.js',root),'utf8');
 assert.ok(src.includes("import('/place-mode.js')"));
 assert.ok(src.includes('atlas.update(placeMode,p,heading,travelStop?.site,worldGraph,actors)'));
 assert.ok(src.includes('const actors=placeMode?.active?placeMode.mapActors:'));
 assert.equal((src.match(/groundSize:activeGround/g)||[]).length,3);assert.equal((src.match(/groundSize:500/g)||[]).length,0);
 assert.ok(src.includes('createWalkWorld(placeMode?.place??quarter'));
 assert.ok(src.includes('walking.setTraffic([...frame.vehicles,...law.units].map(toWalkObstacle),[currentVehicle()],frame.people)'));
 assert.match(src,/async function toggleAuto\(\)\{\r?\n if\(placeMode\?\.active\)/);
 assert.match(src,/function cityFrame\([^)]*\)\{cityTime\(clockMinutes\+dt\*\.45\);if\(placeMode\?\.active\)/);
 // Everything a mapped district must not hide when it puts the street away: these layers, whatever else joins them.
 const keep=/createPlaceMode\(\{[^}]*keep:new Set\(\[([^\]]*)\]\)/.exec(src)?.[1].split(',')??[];
 for(const layer of ['car','shadow','sunlight.target','vehicleArt','mpGroup','wxGroup','stopLayer','peopleFx?.group'])assert.ok(keep.includes(layer),layer);
 // Without people effects that last entry is undefined, which no object in the scene is: the rest are still kept.
 const mode=readFileSync(new URL('public/place-mode.js',root),'utf8');assert.ok(mode.includes('for(const o of [...scene.children]){if(!o.isLight&&!keep.has(o)&&o.visible)'));assert.equal((mode.match(/\bkeep\b/g)||[]).length,2);
 assert.ok(src.includes('createTrafficRenderer(streetActors,22,vehicleArt)'));
 const html=readFileSync(new URL('public/index.html',root),'utf8');assert.match(html,/id="place-respawn"/);
});

test('place mode uses local traffic for collisions and rendering and restores the Asan fleet',()=>{
 const src=readFileSync(new URL('public/drive.js',root),'utf8');
 const functions=src.slice(src.indexOf('function parkedVehicles()'),src.indexOf('function stashCurrent('));
 const run=new Function('placeMode','currentArt','hidePlayer',`
  const snap={},trafficFrame={vehicles:[{id:'moving'}]},parkedFleet=new Map([['p',{art:'traffic',vehicle:{id:'parked'}}]]);
  const currentVehicle=pose=>({id:'player',pose}),colorIndex=()=>0,doorFields=()=>({});
  let trafficInfo;
  const trafficView={update:frame=>frame.vehicles.map(v=>v.id)};
  ${functions}
  updateTrafficArt({x:0,z:0},{},hidePlayer);
  return [allObstacles().map(v=>v.id),trafficInfo];
 `);
 const local={active:true,vehicles:[{id:'local'}]};
 assert.deepEqual(run(local,'traffic'),[['local'],['local','player']]);
 assert.deepEqual(run(local,'traffic',true),[['local'],['local']]);
 assert.deepEqual(run(local,'glb'),[['local'],['local']]);
 assert.deepEqual(run({active:false},'traffic'),[['moving','parked'],['moving','parked','player']]);
});

test('the release builder sees the Places catalog in the static route table',async()=>{
 const {routes}=await inspectReleaseSource();
 const source=readFileSync(new URL('serve.mjs',root),'utf8');
 assert.doesNotMatch(source,/assets\.set\(/);
 const index=JSON.parse((await get('/places/index.json')).body);
 for(const {id} of index.places)assert.ok(source.includes("['/places/"+id+".json',"));
 assert.ok(routes>index.places.length);
});

test('all shipped place files are registered by exact name only',()=>{
 const files=readdirSync(new URL('../../data/geo/places/',import.meta.url)).filter(f=>f.endsWith('.json'));assert.ok(files.includes('index.json')&&files.length>=16);
 for(const f of files)assert.match(f,/^[a-z0-9-]{3,48}\.json$/);
});
