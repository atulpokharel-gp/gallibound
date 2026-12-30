import assert from 'node:assert/strict';
import test from 'node:test';
import {vehicleEntryPlan,selectEntryVehicle,planExit} from '../public/walk-state.js';
const types={sedan:[1.8,4.2,1.45],hatchback:[1.65,3.65,1.5],taxi:[1.75,4.05,1.5],suv:[1.9,4.45,1.78],van:[1.9,4.65,2.15],motorcycle:[.78,2.15,1.65],bus:[2.05,5.5,2.65],tempo:[1.35,3.25,1.9],rickshaw:[1.15,2.7,1.75],'ev-sedan':[1.86,4.65,1.48],'ev-suv':[1.98,4.8,1.75],sports:[1.94,4.4,1.26],luxury:[1.96,4.95,1.53]};
const object=(type,x=0,z=0,heading=0,speed=0,id=type)=>{const [width,length,height]=types[type];return {id,type,x,z,heading,speed,width,length,height};};
test('all thirteen vehicle types have size-aware seat geometry and eligible stationary player approach',()=>{
 for(const type of Object.keys(types))for(const heading of [0,Math.PI/2,Math.PI,Math.PI*1.5]){
  const v=object(type,0,10,heading),p=vehicleEntryPlan(v);assert.ok(p?.ok,type);
  assert.equal(p.body.w,v.width);assert.equal(p.body.d,v.length);
  assert.equal(selectEntryVehicle(p.exit,[v])?.vehicle.id,v.id,type);
  assert.equal(selectEntryVehicle({...p.exit,z:p.exit.z+6},[v]),null,type);
 }
});
test('nearest stopped eligible door wins; moving and blocked targets are excluded',()=>{
 const a=object('sedan',0,0,0,0,'a'),b=object('motorcycle',2.2,0,0,0,'b');
 const player=vehicleEntryPlan(a).exit;
 assert.equal(selectEntryVehicle(player,[b,a]).vehicle.id,'a');
 assert.equal(selectEntryVehicle(player,[{...a,speed:.16}]),null);
 const c=object('sedan');assert.equal(selectEntryVehicle(player,[c],[{x:player.x,z:player.z,w:.4,d:.4}]),null);
 assert.equal(selectEntryVehicle(player,[c],[],[player]),null);
});
test('parked exact plan can be selected without moving player or mutating vehicle record',()=>{
 const v=object('bus',-2,24,Math.PI);
 const plan=vehicleEntryPlan(v),stored={...v,plan,condition:54};const player={...plan.exit},before=structuredClone(stored);
 assert.equal(selectEntryVehicle(player,[stored]).vehicle.condition,54);assert.deepEqual(stored,before);assert.deepEqual(player,plan.exit);
});

test('enclosed donor can enter from either actual clear side even if the primary door is blocked',()=>{for(const type of ['sedan','bus','ev-sedan','ev-suv','sports','luxury']){const v=object(type),p=vehicleEntryPlan(v),opposite={...p.exit,x:-p.exit.x},obstacle={x:p.exit.x,z:p.exit.z,w:.6,d:.6};const selected=selectEntryVehicle(opposite,[v],[obstacle]);assert.equal(selected?.vehicle.id,v.id,type);assert.ok(selected.plan.exit.x<0);assert.equal(selectEntryVehicle(p.exit,[v],[obstacle]),null);}});
