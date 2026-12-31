import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildGraph,reachable,gateSide,pickExit,entrySpawn,distanceKm,bearingDeg,sideOfBearing,travelMinutes,OPPOSITE,OUT,STREET,stopStatus,travelStopSite,arrivalPose} from '../public/world-graph.js';
import {createVillage,villageElevation,VILLAGE} from '../public/pipal-danda.js';
import {circuit,gatesFor,along,circuitStop,gateArrival,gatePosts,crossedGate} from '../public/road-network.js';
import {boxPolygon,buildingIndex,nearestRoadName} from '../public/places.js';
import {buildRoutes} from '../public/place-life.js';
import {createTerrain} from '../public/place-terrain.js';
import {pickSpawns,validatePlace,buildColliders,pointInPoly,distToPoly} from '../public/places.js';
const dir=new URL('../../data/geo/places/',import.meta.url);
const index=JSON.parse(readFileSync(new URL('index.json',dir))).places;
const G=buildGraph(index);
const load=id=>validatePlace(JSON.parse(readFileSync(new URL(id+'.json',dir))));

test('geography helpers',()=>{
  const d=distanceKm({lat:27.7,lon:85.3},{lat:28.2,lon:83.98});assert.ok(d>120&&d<150,'Kathmandu–Pokhara '+d);
  assert.equal(sideOfBearing(0),'N');assert.equal(sideOfBearing(90),'E');assert.equal(sideOfBearing(200),'S');assert.equal(sideOfBearing(300),'W');
  assert.equal(sideOfBearing(bearingDeg({lat:28.2,lon:83.98},{lat:27.7,lon:85.3})),'E');
  assert.equal(travelMinutes(0),0);assert.equal(travelMinutes(9999),300);
});
test('every map is connected to every other (street + 31 mapped places)',()=>{
  assert.equal(G.nodes.length,index.length+1);assert.equal(reachable(G).size,G.nodes.length);
  for(const n of G.nodes){const e=G.edges(n.id);assert.ok(e.length>=1,n.id);for(const x of e){assert.ok(G.byId.has(x.to));assert.ok(G.edges(x.to).some(y=>y.to===n.id),'links are two-way');assert.ok(x.km>=0&&x.km<2000);}}
  assert.ok(G.edges('street').some(e=>e.to==='kathmandu-durbar'),'Asan links to Durbar Square');
  assert.ok(G.edges('pokhara-lakeside').some(e=>e.to==='pokhara-mahendrapul'));
});
test('gate detection needs to be at the edge AND moving outward',()=>{
  const half=280;
  assert.equal(gateSide({x:0,z:0},{x:0,z:9},half),null);
  assert.equal(gateSide({x:0,z:275},{x:0,z:9},half),'S');
  assert.equal(gateSide({x:0,z:275},{x:0,z:-9},half),null,'driving away from the edge');
  assert.equal(gateSide({x:0,z:275},{x:0,z:.5},half),null,'too slow');
  assert.equal(gateSide({x:-275,z:3},{x:-5,z:0},half),'W');assert.equal(gateSide({x:10,z:-272},{x:0,z:-4},half),'N');assert.equal(gateSide({x:272,z:0},{x:6,z:1},half),'E');
});
test('exit choice follows geography',()=>{
  const e=pickExit(G,'pokhara-lakeside','E');assert.equal(e?.to,'pokhara-mahendrapul');
  assert.equal(pickExit(G,'pokhara-lakeside','N'),null,'nothing to the north of Pokhara Lakeside');
});
test('arrival spawns are clear, near the entry edge and face inward on every map and side that has a road',()=>{
  let checked=0;
  for(const {id} of index){
    const place=load(id),boxes=buildColliders(place).boxes;
    for(const side of ['N','E','S','W']){
      const s=entrySpawn(place,boxes,side);if(!s)continue;checked++;
      const [ux,uz]=OUT[side];
      assert.ok(Number.isFinite(s.x)&&Number.isFinite(s.z)&&Number.isFinite(s.heading),id+side);
      assert.ok(Math.abs(s.x)<place.half&&Math.abs(s.z)<place.half,id+side+' inside map');
      assert.ok(-(Math.sin(s.heading)*ux+Math.cos(s.heading)*uz)>0.2,id+side+' heads inward');
      assert.ok(s.depth>=8,id+side+' not on the wall: '+s.depth);
    }
  }
  assert.ok(checked>=80,'most places have an entry on most sides: '+checked);
});
test('arrival never lands inside a building',()=>{
  for(const id of ['kathmandu-thamel','varanasi-ghats','darjeeling-chowk','delhi-chandni-chowk']){
    const place=load(id),boxes=buildColliders(place).boxes;
    for(const side of ['N','E','S','W']){const s=entrySpawn(place,boxes,side);if(!s)continue;
      for(const b of place.buildings)if(!b.inf||true){const poly=b.p;if(poly&&pointInPoly(s.x,s.z,poly))assert.fail(id+side+' inside a building');}}
  }
});
test('every graph link has a usable arrival on the matching side of the destination',()=>{
  let missing=[];
  for(const n of G.nodes){if(n.id==='street')continue;for(const e of G.edges(n.id)){if(e.to==='street')continue;const dest=load(e.to),boxes=buildColliders(dest).boxes;
    if(!entrySpawn(dest,boxes,OPPOSITE[e.side]))missing.push(n.id+'→'+e.to);}}
  assert.equal(missing.length,0,'no arrival: '+missing.join(', '));
});
test('drive.js wires travel, vehicle carry-over and gates',()=>{
  const src=readFileSync(new URL('../public/drive.js',import.meta.url),'utf8');
  for(const t of ['async function travelTo','function gateFrame','gateFrame(dt,now);','restore:{...carry','exportVehicleState()','refreshExits()'])assert.ok(src.includes(t),t);
  assert.ok(readFileSync(new URL('../serve.mjs',import.meta.url),'utf8').includes("'/world-graph.js'"));
});

test('the market stop requires a slow vehicle inside its approach zone',()=>{
 const site=travelStopSite(null);
 assert.deepEqual(site,{x:0,z:38,heading:0});
 assert.equal(stopStatus(site,{x:0,z:-18},0).distance,56);
 assert.equal(stopStatus(site,{x:0,z:31.9},0).ready,false);
 assert.equal(stopStatus(site,{x:0,z:32},2).ready,true);
 assert.equal(stopStatus(site,site,2.1).ready,false);
 assert.equal(stopStatus(site,site,-5).ready,false);
 assert.equal(stopStatus(site,site,0).ready,true);
});
test('all 31 district stops are on clear road spawns, away from automatic exits',()=>{
 const grids=JSON.parse(readFileSync(new URL('../public/assets/elevation.json',import.meta.url)));
 assert.equal(index.length,31);
 for(const {id} of index){
  const place=load(id),boxes=buildColliders(place).boxes;
  const spawns=[circuitStop(id),...pickSpawns(place,{count:10,colliders:boxes})];
  const site=travelStopSite(place,spawns);
  assert.equal(stopStatus(site,spawns[0],0).ready,true,id);
  assert.ok(Math.max(Math.abs(site.x),Math.abs(site.z))+6<place.half-12,id);
  const terrain=createTerrain(place,grids),pose=arrivalPose(site,.85,terrain);
  const ground=terrain?.height(site.x,site.z)??0;
  assert.ok(Math.abs(pose.position.y-ground-(terrain?.height ? .93 : .85))<1e-6,id);
  assert.ok(Math.abs(Math.hypot(...Object.values(pose.rotation))-1)<1e-6,id);
  if(terrain)assert.deepEqual(pose.rotation,terrain.rotation(site.x,site.z,site.heading),id);
 }
});

test('all maps form a two-way signed circuit without redirecting geographic edge exits',()=>{
 const graph=buildGraph([...index,VILLAGE]);
 assert.deepEqual(new Set(circuit),new Set(graph.byId.keys()));
 assert.equal(circuit.length,graph.nodes.length);
 for(const {id} of index)for(const side of Object.keys(OUT)){
  assert.equal(pickExit(graph,id,side)?.to,pickExit(G,id,side)?.to,id);
 }
 for(const direction of [0,1]){
  let id='street';
  const visited=new Set();
  while(!visited.has(id)){
   visited.add(id);
   const gates=gatesFor(id);
   assert.equal(gates.length,2);
   const {to}=gates[direction];
   assert.equal(gatesFor(to)[1-direction].to,id);
   assert.ok(graph.edges(id).some(e=>e.gate&&e.to===to));
   id=to;
  }
  assert.equal(id,'street');
  assert.equal(visited.size,graph.nodes.length);
 }
});

test('all nine Far-Western districts have local elevation grids and gate signs',()=>{
 const grids=JSON.parse(readFileSync(new URL('../public/assets/elevation.json',import.meta.url)));
 const west=index.filter(p=>p.region==='Sudurpashchim');
 const districts=west.map(p=>p.name.split(', ')[1]).sort();
 assert.deepEqual(districts,['Achham','Baitadi','Bajhang','Bajura','Dadeldhura','Darchula','Doti','Kailali','Kanchanpur']);
 for(const p of west){
  assert.ok(p.local&&p.country==='Nepal');
  assert.ok(createTerrain(load(p.id),grids));
 }
 assert.equal(gatesFor('street')[1].to,'dhangadhi-chauraha');
});

test('only outward travel through each rotated opening triggers the matching arch',()=>{
 for(const id of circuit)for(const gate of gatesFor(id)){
  const point=(x,offset)=>along(gate,offset,x);
  assert.equal(crossedGate(gate,point(0,-.01),point(0,0)),true,id);
  assert.equal(crossedGate(gate,point(0,0),point(0,1)),false);
  assert.equal(crossedGate(gate,point(-2,-4),point(2,5)),true);
  assert.equal(crossedGate(gate,point(0,1),point(0,-1)),false);
  assert.equal(crossedGate(gate,point(0,-1),point(0,-1)),false);
  assert.equal(crossedGate(gate,point(6,-1),point(6,1)),false);
  assert.equal(crossedGate(gate,point(8,-1),point(2,5)),false);
  const spawn=gateArrival(id,gate.to);
  assert.ok(Math.cos(spawn.heading-gate.heading)<-.99);
  assert.ok(Math.abs(Math.hypot(spawn.x-gate.x,spawn.z-gate.z)-18)<1e-6);
 }
});

test('the full signed corridor in every mapped district follows a clear road',()=>{
 for(const {id} of index){
  const place=load(id),gates=gatesFor(id),[a,b]=gates;
  const boxes=buildColliders(place).boxes.concat(gates.flatMap(gatePosts));
  const clearance=buildingIndex({buildings:boxes.map(box=>({p:boxPolygon(box)}))});
  const length=Math.hypot(a.x-b.x,a.z-b.z);
  assert.ok(length>48,id);
  for(let i=0;i<=Math.ceil(length);i++){
   const {x,z}=along(a,-Math.min(i,length));
   assert.ok(clearance.clearance(x,z)>2.2,id+' blocked at '+i);
   assert.notEqual(nearestRoadName(place,x,z),'off road',id);
  }
 }
});

test('Pipal Danda has a clear climbing approach, local road users and a central travel stop',()=>{
 const place=createVillage(),terrain=createTerrain(place,villageElevation());
 const boxes=buildColliders(place).boxes.concat(gatesFor(place.id).flatMap(gatePosts));
 const entry=gateArrival(place.id,'street'),spawns=pickSpawns(place,{colliders:boxes});
 assert.ok(terrain.height(0,0)-terrain.height(entry.x,entry.z)>10);
 assert.equal(terrain.height(0,gatesFor(place.id)[1].z),terrain.height(entry.x,entry.z));
 assert.ok(Math.hypot(spawns[0].x,spawns[0].z)<15);
 for(let z=gatesFor(place.id)[1].z;z<=20;z++){
  for(const box of boxes)assert.ok(Math.abs(box.x)-box.width/2>3||Math.abs(box.z-z)-box.depth/2>3);
 }
 const routes=buildRoutes(place,boxes);
 assert.ok(routes.cars.length&&routes.walks.length);
});
