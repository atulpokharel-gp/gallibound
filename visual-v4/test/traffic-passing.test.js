import test from 'node:test';
import assert from 'node:assert/strict';
import {PASS,HORN,passDecision,roomRight,offsetToPass,oncomingClear,crossingAhead} from '../public/traffic-passing.js';
import {createPlaceLife,touching} from '../public/place-life.js';

const car={width:1.8},stoppedPlayer={kind:'player',speed:0,width:1.8,lateral:0};
const ask=o=>passDecision({waited:3,blocker:stoppedPlayer,own:car,room:roomRight(8,1.8,true),passLength:12,reentry:true,...o});

test('a stopped obstacle is passed on the right once the driver has waited and the way is clear',()=>{
 const go=ask({});
 assert.equal(go.go,true);assert.equal(go.reason,'pass');assert.equal(go.offset,offsetToPass(1.8,1.8,0));assert.equal(go.offset,1.8+PASS.clearance);
 assert.ok(go.offset>0,'to the right: this country keeps left');assert.equal(go.speed,PASS.speed);
 assert.equal(ask({waited:1}).reason,'waiting');assert.equal(ask({waited:1}).go,false);
 assert.equal(ask({blocker:null}).reason,'clear');
});

test('it does not pull out into oncoming traffic, a wall, a bend or an endless queue',()=>{
 // 2.25 m of pulling out at 1.3 m/s and 12 m alongside at 4 m/s is 4.7 s: an oncoming car at 7 m/s needs to be about 58 m away.
 const secs=12/PASS.speed+2.25/PASS.lateral,far=(7+PASS.speed)*secs+PASS.margin;
 assert.ok(far>54&&far<62,String(far));
 assert.equal(ask({oncoming:{distance:far-1,speed:7}}).reason,'oncoming');
 assert.equal(ask({oncoming:{distance:far+1,speed:7}}).go,true);
 assert.equal(oncomingClear(12,PASS.speed,{distance:45,speed:7}),true,'alongside only');assert.equal(oncomingClear(12,PASS.speed,{distance:45,speed:7},2.25),false);
 assert.equal(ask({oncoming:{distance:20,speed:0}}).reason,'oncoming','something standing in the space counts too');
 assert.equal(ask({room:roomRight(4,1.8,false)}).reason,'no room');
 assert.ok(roomRight(8,1.8,true)>roomRight(8,1.8,false),'a two-way road lends its other lane');
 assert.equal(ask({bend:true}).reason,'bend');
 assert.equal(ask({reentry:false}).reason,'queue');assert.equal(ask({passLength:PASS.maxLength+1}).reason,'queue');
 // A car parked half on the kerb needs less room than one in the middle of the lane.
 assert.ok(offsetToPass(1.8,1.8,-1)<offsetToPass(1.8,1.8,0));
});

test('moving traffic is followed, but a motorcycle filters past slow cars without waiting',()=>{
 const slow={kind:'vehicle',speed:2,width:1.8,lateral:0};
 assert.equal(ask({blocker:slow}).reason,'following');
 const bike=passDecision({waited:0,bike:true,blocker:slow,own:{width:.78},room:roomRight(8,.78,true),passLength:10,reentry:true});
 assert.equal(bike.go,true);assert.equal(bike.reason,'filter');assert.ok(bike.speed>=slow.speed+2);
 assert.ok(bike.offset<ask({}).offset,'a motorcycle needs less of the road');
 assert.equal(passDecision({waited:0,bike:true,blocker:{...slow,speed:5},own:{width:.78},room:9,passLength:10}).reason,'following');
 // It squeezes through a gap no car fits.
 const narrow=roomRight(4.8,1.8,false);
 assert.equal(ask({room:narrow}).go,false);assert.equal(passDecision({waited:1,bike:true,blocker:stoppedPlayer,own:{width:.78},room:roomRight(4.8,.78,false),passLength:10}).go,true);
});

test('people are waited for; the horn is for whoever stands in the road, not for a queue',()=>{
 const walker=ask({blocker:{kind:'walker',speed:0,width:.6,lateral:0},waited:30});
 assert.equal(walker.go,false);assert.equal(walker.reason,'pedestrian');assert.equal(walker.horn,false);
 const boxed=ask({room:0,waited:HORN.patience+.1});assert.equal(boxed.horn,true);
 assert.equal(ask({room:0,waited:HORN.patience-.5}).horn,false,'not at once');
 assert.equal(ask({room:0,waited:9,blocker:{kind:'vehicle',speed:0,width:1.8,lateral:0}}).horn,false);
 assert.equal(ask({waited:9}).horn,false,'and not when it can simply go round');
});

test('a walker on a crossing path stops traffic before stepping into the lane',()=>{
 const lane=Array.from({length:12},(_,i)=>({x:0,z:2+i*.9}));
 // Walking east towards the lane, 1.5 m short of it, level with the fifth probe point.
 const at=crossingAhead({x:-2.4,z:5.6,heading:Math.PI/2,speed:1.2},lane,1.1);assert.ok(at===3||at===4,'the lane is blocked level with the walker: '+at);
 assert.equal(crossingAhead({x:-2.4,z:5.6,heading:-Math.PI/2,speed:1.2},lane,1.1),-1,'walking away');
 assert.equal(crossingAhead({x:-2.4,z:5.6,heading:Math.PI/2,speed:0},lane,1.1),-1,'standing at the kerb');
 assert.equal(crossingAhead({x:-9,z:5.6,heading:Math.PI/2,speed:1.2},lane,1.1),-1,'too far off to arrive in time');
});

// A straight two-way street with the player's car standing in the northbound lane.
function street(width,seconds=60,oneWay=false){
 const p={id:'pass'+width+oneWay,half:150,buildings:[],roads:[{w:width,p:[[0,-130],[0,130]],...(oneWay?{o:1}:{})}],paths:[]};
 const life=createPlaceLife(p),lane=oneWay?0:width/4,player={x:lane,z:0,heading:0,width:1.8,length:4.2};
 life.reset(player,720);
 let f=life.step(0,player,720);
 const queue=f.vehicles.filter(v=>Math.abs(v.x-lane)<.5&&v.z<-6).sort((a,b)=>b.z-a.z),first=queue[0],through=new Set();
 let clear=Infinity,apart=Infinity,out=0,horns=0,passedAt=null;const heard=new Map();
 for(let i=0;i<seconds*20;i++){
  f=life.step(.05,player,720,false,()=>true);
  for(const v of f.vehicles){
   const c=Math.cos(v.heading),s=Math.sin(v.heading),dx=player.x-v.x,dz=player.z-v.z;
   // Gap between the two rectangles along whichever axis separates them (both are close to square-on).
   clear=Math.min(clear,Math.max(Math.abs(dx*c-dz*s)-(v.width+player.width)/2,Math.abs(dx*s+dz*c)-(v.length+player.length)/2));
   if(v.honk&&heard.get(v.id)!==v.honk){heard.set(v.id,v.honk);horns++;}
   if(queue.includes(v)&&v.z>player.z+8)through.add(v.id);
   assert.ok(Math.abs(v.x)<=width/2-v.width/2+.05,v.type+' left the road: '+v.x);
   for(const o of f.vehicles)if(o!==v){const ex=o.x-v.x,ez=o.z-v.z;apart=Math.min(apart,Math.max(Math.abs(ex*c-ez*s)-(v.width+o.width)/2,Math.abs(ex*s+ez*c)-(v.length+o.length)/2));}
  }
  out=Math.max(out,first.offset??0);
  if(passedAt===null&&first.z>player.z+8&&Math.abs(first.offset??0)<.02)passedAt=i*.05;
 }
 return {first,clear,apart,out,horns,passedAt,player,f,through:through.size};
}
test('on a two-way street the queue behind a stopped car goes round it and returns to its lane',()=>{
 for(const width of [8,10]){
  const r=street(width);
  assert.ok(r.passedAt!==null&&r.passedAt<40,width+' m: the first car behind is past and back in lane by '+r.passedAt+' s');
  assert.ok(r.out>(r.first.width+1.8)/2+PASS.clearance-.01,'it moved over by '+r.out+' m');
  assert.ok(r.clear>0,'nothing touched the standing car: '+r.clear);
  assert.ok(r.apart>0,'and no two vehicles overlapped: '+r.apart);
  assert.ok(r.through>=2,'the rest of the queue followed: '+r.through);
 }
});
test('on a lane too narrow to pass, traffic stays behind the car and sounds its horn',()=>{
 const r=street(5,30,true);
 assert.equal(r.passedAt,null);assert.equal(r.out,0);assert.equal(r.first.held,'no room');assert.equal(r.first.speed,0);
 assert.ok(r.first.z<r.player.z-3&&r.clear>.3);
 assert.ok(r.horns>=2&&r.horns<=Math.ceil(30/HORN.gap),'horn every few seconds, not a siren: '+r.horns);
});

test('on the Asan loop a car stopped behind the player sounds its horn after a wait, then every few seconds',async()=>{
 const {createTrafficSimulation,trafficPose}=await import('../public/traffic-sim.js');
 const sim=createTrafficSimulation({count:6}),first=sim.snapshot().vehicles[0];
 // Stand a car in the lane 14 m ahead of the first vehicle.
 const at=trafficPose(first.distance+14),player={x:at.x,z:at.z,heading:at.heading,width:1.8,depth:4.2};
 const times=[];let last;
 for(let i=0;i<600;i++){const v=sim.step(1/30,{player}).vehicles.find(v=>v.id===first.id);if(v.honk!==undefined&&v.honk!==last){last=v.honk;times.push(v.honk);}}
 const v=sim.snapshot().vehicles.find(v=>v.id===first.id);
 assert.equal(v.reason,'player obstacle');assert.equal(v.speed,0);
 assert.ok(times.length>=2&&times.length<=4,'horn blasts in 20 s: '+times.length);
 assert.ok(times[0]>2.2,'not the moment it stops');assert.ok(times[1]-times[0]>=5.5);
 const free=createTrafficSimulation({count:6});let any=false;
 for(let i=0;i<600;i++)any||=free.step(1/30,{}).vehicles.some(v=>v.honk!==undefined);
 assert.equal(any,false,'nobody hoots at a red light or in moving traffic');
});

// Do two oriented rectangles overlap? (separating axes)
function overlap(a,b){
 const axes=[a.heading,a.heading+Math.PI/2,b.heading,b.heading+Math.PI/2];
 return axes.every(h=>{const ux=Math.sin(h),uz=Math.cos(h),r=o=>Math.abs(Math.sin(o.heading-h))*o.width/2+Math.abs(Math.cos(o.heading-h))*o.length/2;
  return Math.abs((b.x-a.x)*ux+(b.z-a.z)*uz)<r(a)+r(b);});
}
test('a car left askew at the kerb while its driver is away is never touched by passing traffic',()=>{
 for(const width of [8,10,14])for(const heading of [0,.45,-.6]){
  const p={id:'askew'+width+heading,half:150,buildings:[],roads:[{w:width,p:[[0,-130],[0,130]]}],paths:[]};
  const life=createPlaceLife(p),parked={x:width/4+.3,z:0,heading,width:1.8,length:4.2},player={x:width/2+6,z:3,heading:0,width:.6,length:.6,parked};
  life.reset(player,720);
  const queue=life.step(0,player,720).vehicles.filter(v=>v.x>0&&v.z<-6),through=new Set();
  for(let i=0;i<1800;i++){
   const f=life.step(.05,player,720,false,()=>true);
   for(const v of f.vehicles){
    assert.ok(!overlap(v,parked),v.type+' struck the parked car on a '+width+' m road (car at '+heading+' rad) after '+(i*.05).toFixed(1)+' s');
    if(queue.includes(v)&&v.z>8)through.add(v.id);
   }
  }
  // Askew, it takes up so much of a narrow street that a bus at the head of the queue may have to wait for a gap that never comes.
  if(!heading||width>=10)assert.ok(through.size>=1,'traffic still gets past on a '+width+' m road (car at '+heading+' rad): '+through.size);
 }
});

test('touching: two bodies within a margin of each other, whatever way they face',()=>{
 const car={x:0,z:0,heading:0,width:1.8,length:4.5},bike=(x,z,heading=0)=>({x,z,heading,width:.8,length:2.1});
 assert.equal(touching(car,bike(1.25,0)),true);assert.equal(touching(car,bike(1.35,0)),false);
 assert.equal(touching(car,bike(1.35,0),.12),true,'inside the margin');
 assert.equal(touching(car,bike(0,3.25)),true);assert.equal(touching(car,bike(0,3.35)),false);
 assert.equal(touching(car,bike(1.9,0,Math.PI/2)),true,'turned across, its length reaches');
 assert.equal(touching(car,bike(1.6,3.2,Math.PI/4)),false,'off the corner');
});

// A narrow street that bends, as mapped streets do, with the player's car left in the northbound lane: whoever
// goes round it needs the other lane. Before: a driver judged oncoming traffic on a straight line from where it
// stood, pulled out into it round the bend, and the two stood nose to nose for good; a motorcycle meeting someone
// out passing went round them on the kerb side, sideways into the parked car.
test('round a car left on a narrow bending street: nobody touches it, nobody is left nose to nose, both ways keep moving',()=>{
 for(const [width,seated] of [[5,false],[5,true],[5.5,false],[5.5,true],[6,false],[7,true]]){
  const pts=[];for(let z=-130;z<=130;z+=10)pts.push([12*Math.sin(z/40),z]);
  const p={id:'narrow'+width+seated+12,half:150,buildings:[],roads:[{w:width,p:pts}],paths:[]};
  const life=createPlaceLife(p),parked={x:width/4+.2,z:0,heading:Math.atan2(.3,1),width:1.82,length:4.5};
  const player=seated?parked:{x:width/2+6,z:3,heading:0,width:.6,length:.6,parked};
  life.reset(player,720);
  const north=new Set(),south=new Set(),from=new Map(),where=width+' m, driver '+(seated?'in the seat':'away');let f;
  for(let i=0;i<4000;i++){
   f=life.step(.05,player,720,false,()=>true);
   for(const v of f.vehicles){
    if(!from.has(v.id))from.set(v.id,v.z);
    assert.ok(!overlap(v,parked),v.type+' struck the standing car after '+(i*.05).toFixed(1)+' s ('+where+')');
    if(from.get(v.id)<-6&&Math.cos(v.heading)>0&&v.z>8)north.add(v.id);
    if(from.get(v.id)>6&&Math.cos(v.heading)<0&&v.z<-8)south.add(v.id);
   }
  }
  const stuck=f.vehicles.filter(v=>Math.abs(v.z)<25&&v.wait>60).map(v=>v.type+' at '+v.z.toFixed(0)+' ('+v.held+')');
  assert.deepEqual(stuck,[],'standing for over a minute ('+where+')');
  assert.ok(north.size>=4&&south.size>=4,'through in 200 s: '+north.size+' north, '+south.size+' south ('+where+')');
 }
});
