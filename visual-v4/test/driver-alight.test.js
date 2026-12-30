import assert from 'node:assert/strict';
import test from 'node:test';
import {planOccupantExit,vehicleEntryPlan,driverProfile,selectEntryVehicle,canStand,WORLD_WALK_LIMITS} from '../public/walk-state.js';
const car={id:'traffic-1',type:'sedan',x:0,z:0,heading:0,width:1.8,length:4.2,height:1.45,speed:0,occupied:true};
test('occupant exits only beside stopped reachable vehicle and avoids player and other people',()=>{
 const player=vehicleEntryPlan(car).exit,exit=planOccupantExit(car,player);
 assert.ok(exit);assert.ok(Math.hypot(exit.x-car.x,exit.z-car.z)<3);
 assert.ok(Math.hypot(exit.x-player.x,exit.z-player.z)>=.68);
 assert.ok(selectEntryVehicle(player,[{...car,occupied:false}],[],[exit]),'alighted driver must not occupy the next player entry');
 assert.ok(canStand(exit.x,exit.z,[vehicleEntryPlan(car).body],[player],WORLD_WALK_LIMITS));
 assert.equal(planOccupantExit({...car,speed:.2},player),null);assert.equal(planOccupantExit(car,{x:7,z:20}),null);
 const barriers=[{x:1.5,z:0,w:1,d:4},{x:-1.5,z:0,w:1,d:4}];assert.equal(planOccupantExit(car,player,barriers),null);
});
test('every original traffic donor has a stable unique fictional profile; local reaction only',()=>{
 const p=Array.from({length:15},(_,i)=>driverProfile({...car,id:'traffic-'+(i+1)}));
 assert.equal(new Set(p.map(x=>x.id)).size,15);assert.equal(new Set(p.map(x=>x.name)).size,15);
 assert.equal(new Set(p.map(x=>x.temperament)).size,4);assert.ok(p.every(x=>x.localOnly===true));
 for(const type of ['bus','motorcycle','tempo','rickshaw'])assert.ok(driverProfile({...car,type}).role.endsWith('_driver'));
 assert.notEqual(driverProfile({...car,id:'curb-taxi'}).name,p[0].name);
});
