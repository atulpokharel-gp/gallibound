import test from 'node:test';
import assert from 'node:assert/strict';
import {createVehicleSimulation} from '../public/vehicle-physics.js';
import {createHub} from '../mp-server.mjs';

const peer={id:2,preset:'sedan',x:0,y:.9,z:12,vx:0,vz:0,qx:0,qy:0,qz:0,qw:1,solid:true};
test('remote body blocks sustained throttle without duplicate damage and disappears on leave',async()=>{
 const car=await createVehicleSimulation();
 try{
  for(let i=0;i<280;i++)car.step(1/60,{throttle:1,remotePlayers:[peer]});
  const stopped=car.getSnapshot();
  assert.ok(stopped.position.z>6&&stopped.position.z<9,'final z '+stopped.position.z);
  assert.equal(stopped.damage.impactCount,0,'damage requires server confirmation');
  for(let i=0;i<180;i++)car.step(1/60,{throttle:1,remotePlayers:[]});
  assert.ok(car.getSnapshot().position.z>14);
  car.reset();
  // The sedan pulls away on its two front tyres now, so it is given a little longer to pass the spot.
  for(let i=0;i<180;i++)car.step(1/60,{throttle:1,remotePlayers:[{...peer,solid:false}]});
  assert.ok(car.getSnapshot().position.z>14);
 }finally{car.dispose();}
});

test('two running Rapier cars exchange one validated impact, damage, and knockback',async()=>{
 let time=1000;
 const hub=createHub({now:()=>time,clockStart:510});
 async function driver(z,name){
  const sim=await createVehicleSimulation({spawn:{x:0,y:.9,z}});
  const c={sim,peers:[],impacts:[],hits:[],send(m){
   if(m.t==='snap')this.peers=m.players;
   if(m.t==='impact'){this.impacts.push(m);sim.applyPlayerImpact(m);}
   if(m.t==='hit')this.hits.push(m);
  }};
  hub.join(c,'darjeeling-chowk',name);return c;
 }
 const a=await driver(0,'One'),b=await driver(16,'Two');
 try{
  for(let i=0;i<115;i++){
   for(const c of [a,b]){
    for(let j=0;j<3;j++)c.sim.step(1/60,{throttle:c===a&&i>=45&&!c.impacts.length?1:0,remotePlayers:c.peers});
    const {position,rotation:q,speedMps,preset}=c.sim.getSnapshot();
    assert.ok(hub.state(c,{...position,qx:q.x,qy:q.y,qz:q.z,qw:q.w,speed:speedMps,preset}));
   }
   hub.tick();time+=50;
  }
  const one=a.sim.getSnapshot(),two=b.sim.getSnapshot();
  assert.equal(a.hits.length,1);assert.equal(b.hits.length,1);
  assert.equal(a.impacts.length,1);assert.equal(b.impacts.length,1);
  assert.equal(one.damage.impactCount,1);assert.equal(two.damage.impactCount,1);
  assert.equal(one.damage.lastImpact.zone,'front');assert.equal(two.damage.lastImpact.zone,'rear');
  assert.ok(two.position.z>17&&two.position.z-one.position.z>3.5);
 }finally{a.sim.dispose();b.sim.dispose();}
});
