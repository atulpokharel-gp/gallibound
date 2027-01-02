import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPlaceLife,buildRoutes,bazaarWalkers} from '../public/place-life.js';
import {circuitStop} from '../public/road-network.js';
import {createTerrain,drape} from '../public/place-terrain.js';
import {pickSpawns,buildColliders} from '../public/places.js';
import {createVehicleSimulation} from '../public/vehicle-physics.js';
import * as T from '../../visual-v2/node_modules/three/build/three.module.js';
const json=path=>JSON.parse(readFileSync(new URL(path,import.meta.url)));
const catalog=json('../public/assets/elevation.json');
const places=json('../../data/geo/places/index.json').places.map(({id})=>json('../../data/geo/places/'+id+'.json'));
const hill=places.find(p=>p.id==='darjeeling-chowk');

test('Thamel covers one square kilometre with mapped streets and terrain beyond the old boundary',()=>{
 const p=places.find(p=>p.id==='kathmandu-thamel'),t=createTerrain(p,catalog);
 assert.equal(p.half,500);assert.ok(t.half>=p.half+40);
 assert.ok(p.buildings.length>2500&&p.buildings.every(b=>!b.inf));
 for(const axis of [0,1])for(const sign of [-1,1]){
  assert.ok(p.roads.some(r=>r.p.some(q=>sign*q[axis]>475)));
 }
 assert.equal(buildColliders(p).dropped,0);
});

test('Thamel at night has passing scooters, pairs who chat then walk on, and browsing shoppers',()=>{
 const p=places.find(p=>p.id==='kathmandu-thamel'),start=circuitStop(p.id);
 const life=createPlaceLife(p,buildColliders(p).boxes,createTerrain(p,catalog));
 life.reset(start,1320);
 const talked=new Set(),resumed=new Set(),activities=new Set();
 for(let i=0;i<160;i++){
  const frame=life.step(.1,start,1320);
  if(i===0){
   assert.equal(frame.people.length,42);
   assert.ok(frame.vehicles.some(v=>v.type==='motorcycle'));
  }
  for(const a of frame.people){
   activities.add(a.activity);
   assert.ok(Number.isFinite(a.x+a.z+a.heading+a.look));
   if(a.life)continue; // residents with their own lives are covered by lives.test.js
   if(a.activity==='talk'){assert.ok(a.mate);talked.add(a.id);}
   if(talked.has(a.id)&&a.activity==='walk'&&a.speed>.5)resumed.add(a.id);
  }
 }
 assert.ok(activities.has('browse')&&resumed.size>=2);
});

test('a rider interrupts browsing and the walker only steps aside with clearance',()=>{
 const route={length:20,side:1,points:[{x:0,z:0,h:0,s:0},{x:0,z:20,h:0,s:20}]};
 const bike={x:-.8,z:6,width:.7,length:2,speed:4,heading:0};
 for(const clear of [true,false]){
  const a={id:'shopper',route,s:10,dir:1,x:0,z:10,heading:0,speed:0,cruise:1,wait:0,stuck:0,offset:0,browseUntil:5,nextStop:12};
  const step=vehicles=>bazaarWalkers([a],vehicles,{x:20,z:20},{clearance:()=>clear?2:0},.1,1);
  step([bike]);
  assert.equal(a.activity,'yield');assert.equal(a.browseUntil,0);
  assert.equal(a.x>0,clear);
  step([]);assert.equal(a.activity,'walk');
  if(clear)assert.ok(a.z>10);
 }
});

test('every place has moving local traffic and walkers, clear of the player on entry and respawn',()=>{
 for(const p of places){
  const spawns=pickSpawns(p,{count:2}),terrain=createTerrain(p,catalog);
  const life=createPlaceLife(p,null,terrain);
  for(const [i,player] of spawns.entries()){
   const minutes=i?1350:510;
   life.reset(player,minutes);
   let f=life.step(0,player,minutes);
   assert.ok(f.vehicles.length>0&&f.vehicles.length<=(i?8:16),p.id);
   const limit=p.id==='kathmandu-thamel'?(i?42:36):(i?10:28);
   assert.ok(f.people.length>0&&f.people.length<=limit,p.id);
   const all=[...f.vehicles,...f.people];
   assert.equal(new Set(all.map(a=>a.id)).size,all.length);
   for(const a of all)assert.ok(Math.hypot(a.x-player.x,a.z-player.z)>=(a.type?10:4),p.id);
   for(let j=0;j<12;j++)f=life.step(.1,player,minutes);
   assert.ok(f.vehicles.some(v=>v.travel>.05),p.id);
   assert.ok(f.people.some(a=>a.speed>.1),p.id);
   for(const v of f.vehicles){
    assert.ok(Number.isFinite(v.heading)&&v.speed<=v.cruise);
    if(terrain)assert.ok(Math.abs(v.yOffset-terrain.height(v.x,v.z)-.04)<1e-5);
   }
  }
 }
});

test('one-way traffic respects direction, stops for the player and does not use footpaths',()=>{
 const p={id:'lane',half:120,buildings:[],roads:[{w:6,p:[[0,-100],[0,100]],o:1}],paths:[{w:2,p:[[18,-80],[18,80]]}]};
 const {cars,walks}=buildRoutes(p);
 assert.equal(cars.length,1);assert.ok(walks.length>1);
 const life=createPlaceLife(p),player={x:0,z:0,heading:0,width:2,length:4};
 life.reset(player,720);
 const car=life.step(0,player,720).vehicles.filter(v=>v.z<0).sort((a,b)=>b.z-a.z)[0];
 const start=car.z;
 for(let i=0;i<120;i++)life.step(.1,player,720,false,()=>true);
 assert.equal(car.x,0);assert.ok(car.z>start&&car.z<-3);assert.equal(car.speed,0);
});

test('elevation grids produce bounded, correctly located triangle surfaces and aligned road overlays',()=>{
 assert.ok(Object.keys(catalog.places).length>=11);
 for(const p of places){
  const t=createTerrain(p,catalog);
  if(!t){assert.ok(!catalog.places[p.id]);continue;}
  assert.equal(t.height(0,0),0);assert.ok(t.max>t.min);
  for(let i=0;i<t.vertices.length;i+=3){
   const [x,y,z]=t.vertices.subarray(i,i+3);
   assert.ok(Math.abs(t.height(x,z)-y)<.001);
   assert.ok(Math.abs(t.height(x+1,z)-y)<.181);
  }
 }
 const t=createTerrain(hill,catalog);
 assert.ok(t.max-t.min>50&&t.scale<1);
 const plane=new T.PlaneGeometry(200,120).rotateX(-Math.PI/2).translate(0,.04,0);
 // Merged Three geometries use plain BufferAttribute rather than Float32BufferAttribute.
 for(const key of ['position','uv']){
  const a=plane.attributes[key];
  plane.setAttribute(key,new T.BufferAttribute(a.array,a.itemSize));
 }
 const g=drape(plane,t);
 const pos=g.attributes.position;
 assert.ok(pos.count>100);
 for(let i=0;i<pos.count;i+=3){
  const centre=new T.Vector3();
  for(let k=0;k<3;k++)centre.add(new T.Vector3().fromBufferAttribute(pos,i+k));
  centre.divideScalar(3);
  assert.ok(Math.abs(centre.y-t.height(centre.x,centre.z)-.04)<.001);
 }
 assert.throws(()=>createTerrain({...hill,origin:{lat:0,lon:0}},catalog),/Invalid terrain/);
});

test('Rapier tyres settle on a hill, drive and reset on the same mesh',async()=>{
 const terrain=createTerrain(hill,catalog),{boxes}=buildColliders(hill);
 const spawn=pickSpawns(hill,{colliders:boxes})[0];
 const sim=await createVehicleSimulation({terrain,spawn,groundSize:1200,obstacles:boxes});
 try{
  for(let i=0;i<2;i++){
   let s;
   for(let j=0;j<100;j++)s=sim.step(1/60,{brake:true});
   const {x,y,z}=s.position;
   assert.equal(s.wheels.filter(w=>w.contact).length,4);
   assert.ok(Math.abs(y-terrain.height(x,z)-.90)<.12);
   for(let j=0;j<80;j++)s=sim.step(1/60,{throttle:1});
   assert.ok(Math.hypot(x-s.position.x,z-s.position.z)>2);
   sim.reset();
  }
 }finally{sim.dispose();}
});
