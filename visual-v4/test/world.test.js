import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildGraph,reachable,gateSide,pickExit,entrySpawn,distanceKm,bearingDeg,sideOfBearing,travelMinutes,OPPOSITE,OUT,STREET} from '../public/world-graph.js';
import {validatePlace,buildColliders,pointInPoly,distToPoly} from '../public/places.js';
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
test('every map is connected to every other (street + 22 places)',()=>{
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
