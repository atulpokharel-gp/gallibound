import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kantiJunction} from '../public/kanti-path.js';
import {buildingIndex,boxPolygon,buildColliders,pickSpawns} from '../public/places.js';
import {circuitStop} from '../public/road-network.js';
import {serviceSites} from '../public/police.js';
import {createPlaceLife} from '../public/place-life.js';

const place=JSON.parse(readFileSync(new URL('../../data/geo/places/kathmandu-thamel.json',import.meta.url)));
const junction=kantiJunction(place);
const boxes=[...buildColliders(place).boxes,...junction.boxes];
const index=buildingIndex({buildings:boxes.map(b=>({p:boxPolygon(b)}))});

test('the Kanti Path start faces south, keeps both roads open and has solid boundary walls',()=>{
 assert.equal(kantiJunction({id:'another-district'}),null);
 const {spawn,point}=junction;
 const lat=place.origin.lat-spawn.z/111320;
 const lon=place.origin.lon+spawn.x/(111320*Math.cos(place.origin.lat*Math.PI/180));
 assert.ok(Math.hypot(lat-27.7136796,lon-85.315419)<.00004);
 assert.ok(Math.cos(spawn.heading)>.95);
 assert.ok(boxes.length<4096);
 const gap=({x,z})=>index.clearance(x,z);
 assert.ok(gap(spawn)>4);
 for(let i=-40;i<40;i++){
  for(const side of [-1,1]){
   assert.ok(gap(point(side*3.5,i))>2.1);
   assert.ok(gap(point(i,side*2.25))>1.5);
  }
 }
 assert.equal(gap(point(11.1,23)),0);
 assert.ok(gap(point(-11.1,-17.5))>1);
 assert.ok(junction.parts.every(p=>[p.x,p.z,p.y,p.yaw].every(Number.isFinite)));
});

test('route traffic includes a moving green bus and the junction stays clear of recovery markers',()=>{
 const stop=circuitStop(place.id),{spawn}=junction;
 const sites=serviceSites(place,[stop,spawn,...pickSpawns(place,{colliders:boxes})]);
 assert.ok(sites.every(p=>!p.scenic));
 const life=createPlaceLife(place,boxes);
 life.reset(spawn,720);
 const frame=life.step(.03,spawn,720);
 const bus=frame.vehicles.find(v=>v.type==='bus'&&v.colorIndex===7&&v.route.width===14);
 assert.ok(bus&&frame.people.length>0);
 const start=bus.z;
 for(let i=0;i<60;i++)life.step(1/60,spawn,720);
 assert.ok(bus.z>start);
});
