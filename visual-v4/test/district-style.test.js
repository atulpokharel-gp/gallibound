import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {districtStyle,streetGrid} from '../public/district-style.js';
import {VILLAGE} from '../public/pipal-danda.js';
import {circuit} from '../public/road-network.js';

test('every destination outside the original street has a distinct district style',()=>{
 const {places}=JSON.parse(readFileSync(new URL('../../data/geo/places/index.json',import.meta.url)));
 const styles=new Set();
 for(const place of [...places,VILLAGE]){
  const {accent,title,labels,kind,density}=districtStyle(place);
  assert.ok(circuit.includes(place.id));
  assert.notEqual(accent,'#425566',place.id);
  assert.equal(title,place.local||place.name.split(',')[0]);
  assert.ok(density>0&&density<=1);
  assert.equal(labels.length,8);
  for(const row of labels)assert.ok(row.length===4&&row.every(Boolean));
  styles.add([kind,accent,labels[0][1],labels[2][1]].join());
 }
 assert.equal(styles.size,circuit.length-1);
});

test('street grid returns the same nearby fittings as a full scan across cell edges',()=>{
 const points=[],grid=streetGrid();
 for(let x=-180;x<=180;x+=6)for(let z=-180;z<=180;z+=8){
  grid.add(x,z,points.length);points.push({id:points.length,x,z});
 }
 for(const [x,z] of [[0,0],[-24,24],[-1,-23.5],[119,182],[500,400]]){
  for(const r of [0,24,30,48,85,87]){
   const expected=points.filter(p=>(p.x-x)**2+(p.z-z)**2<=r*r).map(p=>p.id);
   assert.deepEqual([...grid.near(x,z,r)].sort((a,b)=>a-b),expected);
  }
 }
});
