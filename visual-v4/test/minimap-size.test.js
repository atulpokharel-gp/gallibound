import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../public/'+name,import.meta.url),'utf8');
test('desktop map is 20 percent larger with bounded narrow viewport and equal backing aspect ratio',()=>{const css=read('drive.css'),html=read('index.html');assert.match(css,/#map-toggle canvas\{display:block;width:min\(192px,34vw,42vh\);height:auto\}/);assert.match(css,/#map-toggle canvas\{width:min\(120px,34vw,42vh\);height:auto\}/);assert.match(html,/<canvas id="map" width="360" height="280"/);assert.equal(192/160,1.2);assert.equal(360/280,180/140);});

import {createQuarter,buildQuarter} from '../public/asan-city.js';
import {streetGraph,nextGate} from '../public/gps.js';
import {circuit,gatesFor} from '../public/road-network.js';

test('the radar and full map use the same road network and a separate menu shortcut',()=>{
 const html=read('index.html'),code=read('drive.js');
 assert.match(html,/id="map-toggle"[^>]*aria-controls="atlas"/);
 assert.match(html,/id="atlas-drawing"/);
 assert.match(code,/mapToggle.onclick=\(\)=>openMap\(\)/);
 assert.match(code,/KeyM/);
});

test('Asan is a connected driving district with clear junctions, loops and real solid lots',()=>{
 const quarter=createQuarter(),boxes=[];
 buildQuarter(quarter,()=>{},{facades:[1]},boxes);
 assert.ok(boxes.length>100);
 const graph=streetGraph(quarter.roads),start={x:0,z:-18};
 for(const road of quarter.roads){
  for(const [x,z] of road.p)assert.ok(graph.destination({x,z})(start),road.n);
  for(let i=1;i<road.p.length;i++){
   const [x,z]=road.p[i-1],[X,Z]=road.p[i];
   for(let t=0;t<=1;t+=.05){
    const px=x+t*(X-x),pz=z+t*(Z-z);
    assert.ok(!boxes.some(b=>Math.abs(px-b.x)<b.width/2+1.5&&Math.abs(pz-b.z)<b.depth/2+1.5),road.n);
   }
  }
 }
 const path=graph.destination({x:60,z:42})(start);
 assert.ok(path.points.length>3&&Math.abs(path.length-120)<.1);
});
test('GPS inserts crossing nodes, projects positions and avoids disconnected shortcuts',()=>{
 const graph=streetGraph([{p:[[0,-40],[0,40]]},{p:[[-50,0],[50,0]]},{p:[[80,0],[90,0]]}]);
 const route=graph.destination({x:20,z:2});
 assert.equal(route({x:1,z:10}).length,30);
 assert.ok(Math.abs(route({x:14,z:1}).length-6)<1e-9);
 assert.equal(route({x:85,z:0}),null);
});
test('a gate itinerary reaches each destination in either direction and mapped gates share a road',()=>{
 for(const id of circuit){
  for(const to of circuit){
   let current=id,hops=0;
   while(current!==to&&hops++<=circuit.length)current=nextGate(current,to).to;
   assert.equal(current,to);assert.ok(hops<=Math.floor(circuit.length/2));
  }
  if(id==='street'||id==='pipal-danda')continue;
  const place=JSON.parse(readFileSync(new URL('../../data/geo/places/'+id+'.json',import.meta.url)));
  const [a,b]=gatesFor(id),graph=streetGraph(place.roads);
  assert.ok(graph.destination(a)(b),id);
 }
});

import {TRAFFIC_ROAD} from '../public/traffic-sim.js';
test('Asan traffic turns beyond both gate thresholds',()=>{
 const [north,south]=gatesFor('street');
 assert.ok(TRAFFIC_ROAD.turnNorth-north.z>=4);
 assert.ok(south.z-TRAFFIC_ROAD.turnSouth>=4);
});
