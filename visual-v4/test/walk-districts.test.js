import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildColliders,validatePlace,pickSpawns} from '../public/places.js';
import {createTerrain} from '../public/place-terrain.js';
import {createVillage,villageElevation} from '../public/pipal-danda.js';
import {applyLandmarks,landmarkBoxes} from '../public/place-landmarks.js';
import {circuit,circuitStop,gatesFor,gatePosts} from '../public/road-network.js';
import {createQuarter,buildQuarter} from '../public/asan-city.js';
import {createWalkWorld,planExit,doorSweepClear,selectEntryVehicle,stepPerson,canStand} from '../public/walk-state.js';

const load=file=>JSON.parse(readFileSync(new URL(file,import.meta.url)));
const elevation=load('../public/assets/elevation.json');
const dims={id:'player-initial',type:'sedan',width:2.18,length:4.15,height:1.45,speed:0};

test('a walkable exit and a return to the same vehicle at every district start',()=>{
 const blocked=[];
 for(const id of circuit){
  const street=id==='street',village=id==='pipal-danda';
  const place=street?createQuarter():village?createVillage():validatePlace(load('../../data/geo/places/'+id+'.json'));
  const terrain=street?null:createTerrain(place,village?villageElevation():elevation);
  const landmarks=street||village?[]:applyLandmarks(place);
  const boxes=street?[]:buildColliders(place).boxes;
  if(street)buildQuarter(place,()=>{},{facades:[1]},boxes);
  boxes.push(...gatesFor(id).flatMap(gatePosts),...landmarks.flatMap(landmarkBoxes));
  const world=createWalkWorld(place,terrain,boxes);
  const start=street?{x:0,z:-18,heading:0}:village?pickSpawns(place,{count:10,colliders:boxes})[0]:circuitStop(id);
  const {x,z,heading}=start,near=world.nearby(start);
  const car={...dims,x,z,heading};
  const snap={position:{x,z,y:world.height(x,z)+.7},rotation:{x:0,z:0,y:Math.sin(heading/2),w:Math.cos(heading/2)},speedMps:0,preset:'sedan'};
  const clear=[1,-1].some(side=>{
   const plan=planExit(snap,near,[],dims,side,world);
   if(!plan.ok||!doorSweepClear(car,side,near,[],world.limits))return false;
   const walker={...plan.exit};
   const entry=selectEntryVehicle(walker,[{...car,plan}],near,[]);
   assert.equal(entry?.vehicle.id,car.id,id);
   assert.ok(Number.isFinite(world.height(walker.x,walker.z)),id);
   const step=[0,Math.PI/2,Math.PI,-Math.PI/2].some(a=>{
    const p={...walker};
    stepPerson(p,Math.sin(a),Math.cos(a),.1,[...near,plan.body],[],1.65,world.limits);
    return p.speed>0;
   });
   return step;
  });
  if(!clear)blocked.push(id);
 }
 assert.deepEqual(blocked,[]);
});

test('hill exits use road height and cannot walk through rotated buildings or off the map',()=>{
 const box={x:142,z:190,width:8,height:5,depth:1,yaw:Math.PI/2};
 const world=createWalkWorld({id:'hill',half:280},{height:()=>23},[box]);
 const snap={position:{x:138,y:24,z:190},speedMps:0,rotation:{x:0,y:0,z:0,w:1}};
 const near=world.nearby(snap.position);
 assert.ok(planExit(snap,near,[],dims,1,world).ok);
 assert.ok(!planExit({...snap,position:{...snap.position,y:27}},near,[],dims,1,world).ok);
 assert.ok(!canStand(142,193,near,[],world.limits));
 assert.ok(!canStand(280,190,near,[],world.limits));
 assert.ok(canStand(145,190,near,[],world.limits));
});

