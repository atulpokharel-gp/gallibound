import test from 'node:test';
import assert from 'node:assert/strict';
import {createPedestrianImpact,sweptPedestrianContact} from '../public/pedestrian-impact.js';
import {TRAFFIC_TYPES,createTrafficSimulation} from '../public/traffic-sim.js';
const player={x:0,z:0,heading:0};
const v=(type='sedan',extra={})=>({id:type,type,...TRAFFIC_TYPES.find(x=>x.type===type),x:0,z:0,heading:0,...extra});
const contact=(id,vehicleId='sedan',extra={})=>({id,vehicleId,vehicleType:vehicleId,playerId:'foot-player',speedMps:5,x:0,z:0,heading:0,time:0,normalX:0,normalZ:1,...extra});
function advance(impact,n,input={}){
 let s=impact.snapshot();
 for(let i=0;i<n;i++)s=impact.step(1/60,{previousPlayer:s.position,player:s.position,vehicles:[],contacts:[],...input});
 return s;
}
test('all thirteen vehicle dimensions generate actual swept contact and a directional fall',()=>{
 assert.equal(TRAFFIC_TYPES.length,13);
 for(const spec of TRAFFIC_TYPES){
  const a=v(spec.type,{z:-spec.length/2-.42}),b={...a,z:a.z+.25};
  const actual=sweptPedestrianContact(a,b,player,player,.05);
  assert.ok(actual,spec.type);assert.ok(actual.speedMps>2);assert.ok(actual.normalZ>.8);
  const impact=createPedestrianImpact();impact.reset(player,[a]);
  const hit=impact.step(.05,{previousPlayer:player,player,vehicles:[b]});
  assert.equal(hit.impactCount,1,spec.type);assert.equal(hit.phase,'falling',spec.type);assert.equal(hit.controlLocked,true);
  assert.equal(hit.lastImpact.vehicleType,spec.type);assert.ok(hit.lastImpact.direction.z>.8);
  assert.ok(hit.velocity.z>0);assert.ok(Number.isFinite(hit.pitch));
 }
});
test('swept contact catches a transient side sweep and honors actual rotated OBB rather than proximity',()=>{
 const a=v('motorcycle',{x:-1.1,z:0,heading:0}),b={...a,x:1.1};
 const actual=sweptPedestrianContact(a,b,player,player,.1);
 assert.ok(actual&&actual.normalX>.8,'vehicle crosses the circle between endpoints');
 const h=Math.PI/4,w=v('sedan',{heading:h}),distance=w.length/2+.42;
 const before={...w,x:-Math.sin(h)*distance,z:-Math.cos(h)*distance};
 const after={...before,x:before.x+Math.sin(h)*.25,z:before.z+Math.cos(h)*.25};
 const rotated=sweptPedestrianContact(before,after,player,player,.05);
 assert.ok(rotated&&rotated.normalX>.5&&rotated.normalZ>.5);
});
test('no false impact from parked, receding, already-overlapping, teleported, or near-corner vehicles',()=>{
 const p={x:0,z:0};
 const parked=v('sedan',{x:0,z:-2.3}),overlap={...parked,z:-2};
 assert.equal(sweptPedestrianContact(parked,parked,p,p,.05),null);
 assert.equal(sweptPedestrianContact(parked,{...parked,z:-2.55},p,p,.05),null);
 assert.equal(sweptPedestrianContact(overlap,{...overlap,z:-1.95},p,p,.05),null);
 assert.equal(sweptPedestrianContact({...parked,z:-20},{...parked,z:3},p,p,.05),null);
 const spec=v('sedan'),near={...spec,x:spec.width/2+.26,z:spec.length/2+.26};
 assert.equal(sweptPedestrianContact({...near,z:near.z+.15},near,p,p,.05),null,'rounded corner remains safely outside player circle');
 assert.equal(sweptPedestrianContact(parked,{...parked,z:-2.1},p,{x:20,z:0},.05),null,'player teleport');
});
test('only supplied authoritative contacts count; duplicates ignored; two distinct vehicles can hit while fallen',()=>{
 const impact=createPedestrianImpact(),a=v('sedan',{z:-2.52}),b={...a,z:-2.27};
 impact.reset(player,[a]);const empty=impact.step(.05,{previousPlayer:player,player,vehicles:[b],contacts:[]});
 assert.equal(empty.impactCount,0,'no guessed proximity contact');
 const first=impact.step(.05,{previousPlayer:player,player,vehicles:[],contacts:[contact('first')]});
 assert.equal(first.impactCount,1);assert.equal(first.phase,'falling');
 const repeated=impact.step(.05,{previousPlayer:player,player,contacts:[contact('first'),contact('same-vehicle-new-event')]});
 assert.equal(repeated.impactCount,1,'no contact episode spam');
 let down=advance(impact,30);assert.equal(down.phase,'down');assert.equal(down.controlLocked,true);
 const second=impact.step(.05,{previousPlayer:down.position,player:down.position,contacts:[contact('other','bus',{x:down.position.x,z:down.position.z,normalX:1,normalZ:0,heading:Math.PI/2,speedMps:7})]});
 assert.equal(second.impactCount,2);assert.equal(second.lastImpact.vehicleType,'bus');assert.ok(Math.hypot(second.velocity.x,second.velocity.z)<=3.50001);
 assert.ok(second.controlLocked);
 let seenUp=false,s=second;
 for(let i=0;i<330;i++){s=advance(impact,1);if(s.phase==='getting-up')seenUp=true;assert.ok(Math.hypot(s.position.x,s.position.z)<=1.70001);}
 assert.ok(seenUp);assert.equal(s.phase,'upright');assert.equal(s.controlLocked,false);assert.equal(s.pitch,0);
});
test('slow contact stumbles; fall pose is grounded and bounded; collision avoidance prevents clipping through static geometry',()=>{
 const impact=createPedestrianImpact();impact.reset(player);
 const slow=impact.step(.05,{previousPlayer:player,player,contacts:[contact('slow','rickshaw',{speedMps:.45})]});
 assert.equal(slow.phase,'stumble');assert.ok(slow.controlLocked);
 assert.equal(advance(impact,60).phase,'upright');
 impact.reset(player);
 const wall={x:0,z:.45,w:2,d:.20};
 let s=impact.step(.05,{previousPlayer:player,player,contacts:[contact('hard','bus',{speedMps:8})],obstacles:[wall]});
 let maxPitch=s.pitch;
 for(let i=0;i<300;i++){s=advance(impact,1,{obstacles:[wall]});maxPitch=Math.max(maxPitch,s.pitch);assert.ok(s.lift<=.045001);assert.ok(s.position.z<=.071,'cannot cross the wall');}
 assert.ok(maxPitch>1.3&&maxPitch<=1.43);assert.equal(s.phase,'upright');
});
test('malformed, non-player, far-away and stationary contact data are ignored; dt and player position remain finite',()=>{
 const impact=createPedestrianImpact();impact.reset(player);
 for(const c of [contact('npc','sedan',{playerId:'npc-1'}),contact('stationary','sedan',{speedMps:0}),contact('far','sedan',{x:99}),contact('bad','sedan',{speedMps:NaN}),contact('type','unknown')]){
   const s=impact.step(.05,{previousPlayer:player,player,contacts:[c]});
   assert.equal(s.impactCount,0);
 }
 assert.equal(impact.step(NaN,{contacts:[contact('bad-dt')]}).impactCount,0);
 assert.equal(impact.step(Infinity,{contacts:[contact('bad-dt2')]}).impactCount,0);
 const s=impact.step(999,{previousPlayer:player,player,contacts:[contact('ok')]});
 assert.equal(s.impactCount,1);assert.ok(s.progress<.5);assert.ok(Number.isFinite(s.position.x)&&Number.isFinite(s.position.z));
});
test('actual traffic simulation moving poses trigger the swept reaction without fabricated proximities',()=>{
 const t=createTrafficSimulation({count:13,seed:757});
 let state=t.snapshot(),chosen=null;
 for(let i=0;i<360&&!chosen;i++){
  state=t.step(1/30);
  chosen=state.vehicles.find(car=>car.speed>3&&Math.abs(Math.sin(car.heading))<.02&&car.z>-15&&car.z<50);
 }
 assert.ok(chosen,'traffic reaches a moving road pose');
 const f=chosen.length/2+.38,person={x:chosen.x+Math.sin(chosen.heading)*f,z:chosen.z+Math.cos(chosen.heading)*f,heading:0};
 const impact=createPedestrianImpact();impact.reset(person,state.vehicles);
 let result=impact.snapshot();
 for(let i=0;i<15&&!result.impactCount;i++){state=t.step(1/30);result=impact.step(1/30,{previousPlayer:person,player:person,vehicles:state.vehicles});}
 assert.equal(result.impactCount,1);assert.equal(result.lastImpact.vehicleId,chosen.id);assert.ok(result.controlLocked);
});


test('authoritative fixed-tick traffic contact drives the real player fall and recovery; stopped vehicle never repeats it',()=>{
 const t=createTrafficSimulation({count:2,seed:757});
 for(let i=0;i<130;i++)t.step(1/30);
 const before=t.snapshot(),car=before.vehicles[0];assert.ok(car.speed>5&&Math.abs(car.heading)<.01);
 // A late foot movement of 0.035m per 1/30s is the ordinary game walking speed.
 const previous={x:car.x,z:car.z+car.length/2+.28+.08,heading:Math.PI},next={...previous,z:previous.z-.035};
 const impact=createPedestrianImpact();impact.reset(previous,before.vehicles);
 const first=t.step(1/30,{footPlayer:{x:next.x,z:next.z,previousX:previous.x,previousZ:previous.z,radius:.28,fallen:false}});
 assert.equal(first.contacts.length,1);assert.equal(first.contacts[0].vehicleId,car.id);
 assert.ok(first.contacts[0].carSpeedMps>0&&first.contacts[0].carSpeedMps<car.speed);
 assert.equal(first.vehicles[0].speed,0);
 let state=impact.step(1/30,{previousPlayer:previous,player:next,vehicles:first.vehicles,contacts:first.contacts});
 assert.equal(state.phase,'falling');assert.equal(state.impactCount,1);assert.equal(state.lastImpact.id,first.contacts[0].id);
 let down=false,getup=false;
 for(let i=0;i<180;i++){
   const pos=state.position;
   const frame=t.step(1/30,{footPlayer:{...pos,previousX:pos.x,previousZ:pos.z,radius:.28,fallen:state.controlLocked}});
   state=impact.step(1/30,{previousPlayer:pos,player:pos,vehicles:frame.vehicles,contacts:frame.contacts});
   assert.equal(state.impactCount,1);
   if(state.phase==='down')down=true;if(state.phase==='getting-up')getup=true;
 }
 assert.ok(down&&getup);assert.equal(state.phase,'upright');assert.equal(state.controlLocked,false);
});
test('two different simultaneous authoritative impacts remain distinct and cannot launch the character repeatedly',()=>{
 const impact=createPedestrianImpact();impact.reset(player);
 let state=impact.step(.05,{previousPlayer:player,player,contacts:[
   contact('vehicle-a','sedan',{speedMps:8}),
   contact('vehicle-b','bus',{speedMps:7,normalX:1,normalZ:0,heading:Math.PI/2})
 ]});
 assert.equal(state.impactCount,2);assert.equal(state.impacts.length,2);assert.ok(state.controlLocked);
 assert.ok(Math.hypot(state.velocity.x,state.velocity.z)<=3.50001);
 for(let i=0;i<330;i++){
   state=advance(impact,1);
   assert.ok(Math.hypot(state.position.x,state.position.z)<=1.70001);
 }
 assert.equal(state.phase,'upright');
});

