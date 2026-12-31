import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPolice,serviceSites,SPEED_LIMIT} from '../public/police.js';
import {createQuarter} from '../public/asan-city.js';
import {createVillage} from '../public/pipal-danda.js';
import {circuit,gatesFor,gatePosts,circuitStop} from '../public/road-network.js';
import {validatePlace,pickSpawns,buildColliders} from '../public/places.js';
import {applyLandmarks,landmarkBoxes,mergeLandmarks} from '../public/place-landmarks.js';
import {districtGraph} from '../public/gps.js';

function run(place=createQuarter()){
 const law=createPolice();
 const player={id:'local',type:'sedan',x:0,z:0,speed:0,width:1.8,length:4.2,heading:0};
 const step=(speed,frames=1,extra={})=>{
  for(let i=0;i<frames;i++){
   player.z+=speed/10;player.speed=Math.abs(speed);
   law.step(.1,{place,player,...extra});
  }
  return law.snapshot();
 };
 step(0);
 return {player,step,law};
}
test('sustained speeding dispatches patrols, triggers an arrest and allows a clean restart',()=>{
 const {step,law}=run();
 assert.equal(step(SPEED_LIMIT/3.6,10).level,0);
 assert.equal(step(12,9).level,0);
 step(0);
 const state=step(11,15);
 assert.equal(state.level,1);assert.equal(state.reason,'Speeding');
 assert.equal(state.units,1);
 assert.equal(step(0,120).outcome,'arrested');
 law.recover();assert.equal(step(0).level,0);assert.equal(law.units.length,0);
 assert.equal(law.snapshot().outcome,null);
});
test('only crossing the stop line against a red signal incurs a penalty',()=>{
 for(const signal of ['green','amber','red']){
  const {player,step,law}=run();
  player.z=56;law.resetTracking();step(0);
  const state=step(4,8,{signal});
  assert.equal(state.level,signal==='red'?1:0);
 }
});
test('one-way direction is measured along the road, not the camera',()=>{
 const map={id:'one',roads:[{o:true,w:7,p:[[0,-110],[0,110]]}]};
 assert.equal(run(map).step(5,14).level,0);
 assert.equal(run(map).step(-5,14).reason,'Wrong way');
});
test('a swept impact at speed raises three stars, proximity and teleporting do not',()=>{
 const {step,player,law}=run();
 const crowd=[{id:'ped',x:0,z:4}];
 assert.equal(step(0,5,{crowd}).level,0);
 assert.equal(step(42,1,{crowd}).level,3);
 assert.equal(step(0,3,{crowd}).level,3);
 assert.equal(law.snapshot().reason,'Pedestrian hit');
 law.recover();step(0);player.z=40;
 assert.equal(step(4,1,{crowd:[{x:0,z:20}]}).level,0);
 assert.equal(step(5,1,{crowd:[{x:1.6,z:43}]}).level,0);
});
test('a sustained high-level chase can defeat a moving player, with recovery restoring health',()=>{
 const {step,law}=run();
 step(6,6,{crowd:[{x:0,z:4}]});
 assert.equal(step(3,170).outcome,'defeated');
 law.recover();assert.equal(law.snapshot().health,100);
});
test('pursuit persists on foot and between maps, then decays out of range',()=>{
 const {step,law,player}=run();
 step(10,16);
 const place={id:'remote',roads:[{p:[[0,0],[0,200]],w:7}]};
 player.x=120;
 assert.equal(step(0,1,{place,foot:true}).level,1);
 assert.equal(step(0,125,{place,foot:true}).level,0);
 assert.equal(law.snapshot().outcome,null);
});
test('both recovery points are distinct and on roads in all 33 districts',()=>{
 const data=name=>JSON.parse(readFileSync(new URL('../../data/geo/places/'+name+'.json',import.meta.url)));
 const landmarks=mergeLandmarks(data('landmarks'));
 for(const id of circuit){
  const street=id==='street',village=id==='pipal-danda';
  const place=street?createQuarter():village?createVillage():validatePlace(data(id));
  const sites=street||village?[]:applyLandmarks(place,landmarks);
  const boxes=street?[]:buildColliders(place).boxes;
  boxes.push(...gatesFor(id).flatMap(gatePosts),...sites.flatMap(landmarkBoxes));
  let spawn=street?[]:pickSpawns(place,{count:10,colliders:boxes});
  const stop=circuitStop(id);
  if(stop)spawn=[stop,...spawn.filter(p=>Math.hypot(p.x-stop.x,p.z-stop.z)>=35).slice(0,9)];
  const [a,b]=serviceSites(place,spawn);
  assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>10,id);
  for(const site of [a,b]){
   assert.ok(Number.isFinite(site.heading),id);
   assert.ok(districtGraph(place).snap(site).d<5,id);
   assert.ok(Math.abs(site.x)<place.half&&Math.abs(site.z)<place.half,id);
  }
 }
});


test('separate pedestrian impacts cap at five stars and standing still never triggers another hit',()=>{
 const {step,law}=run();
 const first={id:'first',x:0,z:4};
 assert.equal(step(6,6,{crowd:[first]}).level,3);
 assert.equal(step(0,12,{crowd:[first]}).level,3);
 const second={id:'second',x:0,z:7};
 assert.equal(step(6,6,{crowd:[first,second]}).level,5);
 law.surrender();assert.equal(law.outcome,'arrested');
 law.recover();assert.equal(law.snapshot().level,0);
});
