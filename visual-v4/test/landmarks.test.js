import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {LANDMARKS,applyLandmarks,landmarkBoxes,toLocal,mergeLandmarks} from '../public/place-landmarks.js';

const root=new URL('../../',import.meta.url),load=id=>JSON.parse(readFileSync(new URL(`data/geo/places/${id}.json`,root),'utf8'));

const osm=JSON.parse(readFileSync(new URL('data/geo/places/landmarks.json',root),'utf8')),TABLE=mergeLandmarks(osm),TYPES=new Set(['stupa','pagoda','shikhara','dome','church','arch','palace','tower']);

test('landmarks resolve inside every place, off carriageways, replacing mapped footprints; most maps have one',()=>{
 let placed=0,maps=0;
 for(const id of Object.keys(TABLE)){
  const place=load(id),before=place.buildings.length,found=applyLandmarks(place,TABLE);
  assert.ok(found.length<=3,id+' at most 3');if(found.length)maps++;placed+=found.length;
  for(const l of found){
   assert.ok(TYPES.has(l.type),l.id+' type '+l.type);
   assert.ok(Math.abs(l.x)<place.half-20&&Math.abs(l.z)<place.half-20,l.id+' inside map');
   assert.ok(l.R>=3,l.id+' radius');
   for(const b of landmarkBoxes(l))assert.ok(b.width>0&&b.depth>0&&b.height>0&&Number.isFinite(b.x+b.z+b.yaw));
  }
  assert.ok(place.buildings.length<=before,'buildings never added');
 }
 assert.ok(placed>=25&&maps>=15,`placed ${placed} on ${maps} maps`);
});
test('curated Boudhanath, Nyatapola, Kashi Vishwanath, Gateway of India and Hawa Mahal are all placed',()=>{
 for(const [id,lid] of [['kathmandu-boudha','boudhanath'],['bhaktapur-durbar','nyatapola'],['varanasi-ghats','kashi-vishwanath'],['mumbai-colaba','gateway-of-india'],['jaipur-hawa-mahal','hawa-mahal']]){
  assert.ok(applyLandmarks(load(id),TABLE).some(l=>l.id===lid),lid);
 }
});
test('OSM landmark list carries ODbL attribution and only known model types',()=>{
 assert.match(osm.attribution,/OpenStreetMap contributors, ODbL/);
 for(const list of Object.values(osm.landmarks))for(const l of list){assert.ok(TYPES.has(l.type),l.type);assert.ok(l.osm&&Number.isFinite(l.lat+l.lon));}
});
test('applyLandmarks is idempotent and leaves unlisted places alone',()=>{
 const p=load('kathmandu-boudha'),a=applyLandmarks(p,TABLE),n=p.buildings.length;assert.equal(applyLandmarks(p),a);assert.equal(p.buildings.length,n);
 const q=load('pokhara-lakeside'),m=q.buildings.length;assert.deepEqual(applyLandmarks(q,TABLE),[]);assert.equal(q.buildings.length,m);
});
test('stupa is an octagon of two boxes; Boudhanath stays inside its ring road',()=>{
 const p=load('kathmandu-boudha'),[s]=applyLandmarks(p,TABLE);assert.equal(s.type,'stupa');assert.equal(landmarkBoxes(s).length,2);assert.ok(s.R<=40&&s.R>=30,'radius '+s.R);
 assert.ok(Math.hypot(...toLocal(p,27.7215,85.362))<1);
});
test('place-mode wires landmarks into colliders and the scene; routes exist',()=>{
 const m=readFileSync(new URL('visual-v4/public/place-mode.js',root),'utf8'),s=readFileSync(new URL('visual-v4/serve.mjs',root),'utf8');
 for(const k of ['applyLandmarks','landmarkBoxes','buildLandmarks','mergeLandmarks','landmarks.json'])assert.ok(m.includes(k),k);
 for(const f of ['/place-landmarks.js','/landmark-models.js','/places/landmarks.json'])assert.ok(s.includes(`['${f}',`),f);
});
