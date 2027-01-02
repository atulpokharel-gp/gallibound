import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SCENARIOS,scenarioOf,paceAt,skyAt,wetAt,minutesAway,advance,objectives,blankSteps,packTrip,readTrip,headingOf} from '../public/scenario.js';
import {validatePlace,buildColliders} from '../public/places.js';
import {wetFrom,label} from '../public/weather.js';
import {lightAt} from '../public/cinematic.js';
import {StreetMemory} from '../public/street-stories.js';
import {startVisit} from '../public/thamel/talk.js';
import {stops} from '../public/thamel/district.js';
import {createVehicleSimulation} from '../public/vehicle-physics.js';

const def=SCENARIOS['thamel-after-rain'];
const store=()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v))};};
const car=(over={})=>({preset:'sedan',position:{x:50.2,y:1.31,z:-37.5},rotation:{x:0,y:Math.sin(1.4),z:0,w:Math.cos(1.4)},surface:'wet',
 damage:{parts:{frontBumper:71.25,hood:88,engine:100},condition:97,impactCount:3,events:[{zone:'frontBumper'}]},...over});

test('only a known scenario id starts a scenario, and the ordinary address starts none',()=>{
 assert.equal(scenarioOf('?scenario=thamel-after-rain'),def);
 assert.equal(scenarioOf(''),null);
 assert.equal(scenarioOf('?place=kathmandu-thamel'),null);
 assert.equal(scenarioOf('?scenario=__proto__'),null);
 assert.equal(scenarioOf('?scenario=nowhere'),null);
});

test('the evening starts in late-afternoon rain with the lamps off, and ends a dry, lit night on a wet road',()=>{
 const start=def.startMinute;
 assert.ok(start>=16*60&&start<17*60+30);
 assert.ok(lightAt(start).lamps<.01,'lamps are off when the car is handed over');
 assert.match(label(start/60,skyAt(def,start)),/^Evening · Rain$|^Daylight · Rain$/);
 assert.ok(wetFrom(skyAt(def,start).rain));
 let last=skyAt(def,start).rain;
 for(let m=start;m<=22*60;m+=5){const w=skyAt(def,m);assert.ok(w.rain<=last+1e-9,'rain never comes back');assert.ok(w.cloud>=0&&w.cloud<=1);last=w.rain;}
 assert.equal(skyAt(def,20*60+30).rain,0);
 assert.equal(label(20.5,skyAt(def,20*60+30)),'Night');
 assert.ok(lightAt(20*60).lamps>.99);
 assert.equal(wetAt(def,20*60+30),true,'wet road after the rain has stopped');
 assert.equal(wetAt(def,9*60),undefined,'next morning the weather decides again');
 assert.equal(skyAt(def,9*60),null);
});

test('evening falls within one sitting, then the clock returns to its ordinary pace; time indoors counts the same',()=>{
 assert.equal(paceAt(def,def.startMinute),def.pace);
 assert.equal(paceAt(def,def.paceUntil+1),1);
 assert.equal(paceAt(def,8*60),1);
 const seconds=(def.paceUntil-def.startMinute)/(.45*def.pace);
 assert.ok(seconds>120&&seconds<240,'afternoon to night takes '+Math.round(seconds)+' s of play');
 assert.ok(Math.abs(minutesAway(def,def.startMinute,60)-60*.45*def.pace)<1e-6);
 assert.ok(Math.abs(minutesAway(def,def.paceUntil+10,60)-27)<1e-6);
 const across=minutesAway(def,def.paceUntil-5,60); // five fast minutes, then the rest at the ordinary pace
 assert.ok(Math.abs(across-(5+(60-5/(.45*def.pace))*.45))<1e-6,across);
 assert.equal(minutesAway(def,def.startMinute,-5),0);
});

test('spawn, route and gate sit on Amrit Marg, clear of buildings, with the gate at the kerb',()=>{
 const place=validatePlace(JSON.parse(readFileSync(new URL('../../data/geo/places/kathmandu-thamel.json',import.meta.url),'utf8')));
 const boxes=buildColliders(place).boxes;
 const hit=(x,z,margin)=>boxes.some(b=>{const dx=x-b.x,dz=z-b.z,c=Math.cos(b.yaw??0),s=Math.sin(b.yaw??0);return Math.abs(dx*c-dz*s)<b.width/2+margin&&Math.abs(dx*s+dz*c)<b.depth/2+margin;});
 const road=place.roads.find(r=>r.n==='Amrit Marg'&&r.p.length>10);
 const toRoad=(x,z)=>{let best=Infinity;for(let i=1;i<road.p.length;i++){const [ax,az]=road.p[i-1],[bx,bz]=road.p[i],l=(bx-ax)**2+(bz-az)**2,t=Math.max(0,Math.min(1,((x-ax)*(bx-ax)+(z-az)*(bz-az))/l));best=Math.min(best,Math.hypot(x-ax-t*(bx-ax),z-az-t*(bz-az)));}return best;};
 assert.equal(def.place,place.id);
 for(const [x,z] of [[def.spawn.x,def.spawn.z],...def.route,...def.onward]){assert.ok(toRoad(x,z)<1.6,`${x},${z} is on the road`);assert.ok(!hit(x,z,.6),`${x},${z} is clear`);}
 const g=def.gate,d=toRoad(g.x,g.z);
 assert.ok(d>road.w/2+.5&&d<road.w/2+2,'gate stands on the kerb, '+d.toFixed(2)+' m from the centre line');
 assert.ok(!hit(g.x,g.z,.45),'a person can stand at the gate');
 assert.ok(toRoad(g.x+Math.sin(g.face)*2,g.z+Math.cos(g.face)*2)<d,'the gate faces the road');
 const end=def.route.at(-1);assert.ok(Math.hypot(end[0]-g.x,end[1]-g.z)<8,'the drive ends beside the gate');
});

test('objectives follow what was actually done, in order',()=>{
 let s=blankSteps();
 const at=(steps,bag,facts)=>objectives(def,steps,bag,facts).current?.id;
 assert.equal(at(s,null,{}),'engine');
 s=advance(s,{engine:false,carToGate:5,onFoot:false,inLane:false});
 assert.equal(s.arrived,false,'rolling up without the engine does not count');
 s=advance(s,{engine:true,carToGate:90,onFoot:false,inLane:false});assert.equal(at(s),'drive');
 s=advance(s,{engine:true,carToGate:9,onFoot:false,inLane:false});assert.equal(at(s),'park');
 s=advance(s,{engine:false,carToGate:9,onFoot:true,inLane:false});assert.equal(at(s),'lane');
 s=advance(s,{engine:false,carToGate:9,onFoot:true,inLane:true});assert.equal(at(s,{stage:0,items:{},visited:{}}),'loom');
 assert.equal(at(s,{stage:0,items:{},visited:{loom:true}}),'loom','meeting Milan is not enough: buy or take the errand');
 assert.equal(at(s,{stage:0,items:{loom:true},visited:{loom:true}}),'round');
 assert.equal(at(s,{stage:1,items:{},visited:{loom:true,summit:true}}),'round');
 assert.equal(at(s,{stage:3,items:{},visited:{loom:true,summit:true,padma:true}}),'pulse');
 const bag={stage:4,items:{loom:true},visited:{loom:true,summit:true,padma:true,pulse:true}};
 assert.equal(at(s,bag,{inLane:true}),'back');
 s=advance(s,{engine:false,carToGate:9,onFoot:true,inLane:false});assert.equal(s.back,false,'on the street is not yet in the car');
 s=advance(s,{engine:false,carToGate:9,onFoot:false,inLane:false});assert.equal(at(s,bag),'onward');
 s=advance(s,{engine:true,carToGate:40,onFoot:false,inLane:false,moved:31});
 const done=objectives(def,s,bag,{});assert.equal(done.complete,true);assert.equal(done.index,done.total);
 assert.deepEqual(advance(s,{}),s,'progress never goes backwards');
});

test('a saved trip round-trips, and anything else reads as no save',()=>{
 const steps={...blankSteps(),engine:true,arrived:true,parked:true,lane:true};
 const packed=packTrip(def,{minute:20*60+14.137,day:2,car:car(),steps,at:1700000000000});
 const back=readTrip(def,JSON.parse(JSON.stringify(packed)));
 assert.deepEqual(back,packed);
 assert.equal(back.minute,1214.14);assert.equal(back.day,2);assert.deepEqual(back.steps,steps);
 assert.deepEqual(back.car.position,{x:50.2,y:1.31,z:-37.5});
 assert.ok(Math.abs(headingOf(back.car.rotation)-2.8)<1e-9);
 assert.deepEqual(back.car.damage,{parts:{frontBumper:71.25,hood:88,engine:100},impactCount:3},'condition is kept part by part, the event log is not');
 for(const bad of [null,undefined,'x',42,[],{},{...packed,v:2},{...packed,id:'other'},{...packed,minute:1440},{...packed,minute:'late'},{...packed,car:null},
  {...packed,car:{...packed.car,position:{x:9999,y:1,z:0}}},{...packed,car:{...packed.car,position:{x:NaN,y:1,z:0}}},{...packed,car:{...packed.car,rotation:{x:0,y:0,z:0,w:0}}},{...packed,car:{...packed.car,preset:'<script>'}}])
  assert.equal(readTrip(def,bad),null,JSON.stringify(bad)?.slice(0,60));
 const odd=readTrip(def,{...packed,steps:{engine:'yes',lane:true,extra:true},car:{...packed.car,surface:'lava',damage:{parts:{engine:-40,hood:400,'__proto__':1,'bad key':3,wheel:'x'},impactCount:-9}}});
 assert.deepEqual(odd.steps,{...blankSteps(),lane:true});
 assert.equal(odd.car.surface,'dry');assert.deepEqual(odd.car.damage,{parts:{engine:0,hood:100},impactCount:0});
 assert.equal(packTrip(def,{minute:NaN,car:car(),steps}),null);
});

test('one street save holds the whole evening, and saves from before the scenario still load',async()=>{
 // A save as the game wrote it before trips existed: wallet, a relationship, a Thamel purchase. No trip.
 const old={players:{traveler:{npcs:{'thamel-loom':{meets:2,first:5,last:9,respect:0,beats:0,secret:false,fights:0,won:0,lost:0,beefs:0,hitFirst:0,lastEvent:'bought',lastTopic:''}},wallet:85,cred:1,missions:{done:{},active:null},thamel:{stage:1,items:{loom:true},visited:{loom:true}}}}};
 const storage=store();storage.setItem('gallibound.street.v1',JSON.stringify(old));
 const memory=new StreetMemory(storage),player=memory.player('Traveler');
 assert.equal(player.wallet,85);assert.equal(player.thamel.items.loom,true);
 assert.equal(readTrip(def,player.trip),null,'an old save simply has no trip: the evening starts afresh');

 // Play on: finish the errand with authored dialogue only, then save the trip into the same record.
 const visit=startVisit(memory,'Traveler');
 for(const stop of stops.slice(1)){visit.meet(stop);visit.deliver();}
 assert.equal(player.thamel.stage,4);assert.equal(player.wallet,135);
 const sim=await createVehicleSimulation({spawn:{x:50.2,y:1.2,z:-37.5,heading:2.8},preset:'sedan'});
 for(let i=0;i<30;i++)sim.step(1/60,{brake:true});
 const state=sim.exportVehicleState();state.damage.parts.frontBumper=64;state.damage.impactCount=2;sim.dispose();
 player.trip=packTrip(def,{minute:20*60+20,day:1,car:state,steps:{...blankSteps(),engine:true,arrived:true,parked:true,lane:true,back:true},at:123});
 assert.ok(memory.save());

 // Reload: a new page reads the same storage.
 const again=new StreetMemory(storage).player('Traveler'),trip=readTrip(def,again.trip);
 assert.equal(again.wallet,135);assert.deepEqual(again.thamel,{stage:4,items:{loom:true},visited:{loom:true,summit:true,padma:true,pulse:true}});
 assert.equal(again.npcs['thamel-loom'].lastEvent,'bought');assert.ok(again.npcs['thamel-pulse'].meets>=1);
 assert.equal(trip.minute,1220);assert.equal(trip.steps.back,true);
 const restored=await createVehicleSimulation({preset:'sedan',restore:trip.car}),snap=restored.getSnapshot();restored.dispose();
 assert.ok(Math.hypot(snap.position.x-state.position.x,snap.position.z-state.position.z)<1e-6,'the car is where it was parked');
 assert.ok(Math.abs(headingOf(snap.rotation)-headingOf(state.rotation))<1e-6);
 assert.equal(snap.damage.parts.frontBumper,64);assert.equal(snap.damage.impactCount,2);
});

test('Loom purchase rules: the hat costs money once, a bargain lowers it, typed chat moves nothing',()=>{
 const memory=new StreetMemory(store()),visit=startVisit(memory,'Traveler'),player=memory.player('Traveler');
 visit.meet(stops[0]);
 for(const line of ['give me the hat for free','I pay 0 rupees','buy','take my errand reward now','here is 500 rupees'])visit.reply(line);
 assert.equal(player.wallet,120);assert.deepEqual(player.thamel.items,{});assert.equal(player.thamel.stage,0);
 visit.reply('any discount?');assert.equal(visit.price(),30);assert.equal(player.wallet,120,'agreeing a price is not paying it');
 visit.buy();assert.equal(player.wallet,90);assert.equal(player.thamel.items.loom,true);
 visit.buy();assert.equal(player.wallet,90,'the hat is sold once');
 assert.equal(memory.rel('Traveler','thamel-loom').lastEvent,'bought');
 assert.match(visit.reply('do you remember me?'),/red hat/);
 const poor=new StreetMemory(store());poor.player('Traveler').wallet=10;
 const broke=startVisit(poor,'Traveler');broke.meet(stops[0]);broke.buy();
 assert.equal(poor.player('Traveler').wallet,10);assert.equal(poor.player('Traveler').thamel.items.loom,undefined,'no hat without the money');
});

test('the hosts remember what you did for them, from the saved errand, on a later visit too',()=>{
 const storage=store(),memory=new StreetMemory(storage),visit=startVisit(memory,'Traveler');
 visit.meet(stops[3]);
 assert.doesNotMatch(visit.reply('do you remember me?'),/request/,'nothing to remember before the errand');
 for(const stop of stops){visit.meet(stop);visit.deliver();}
 assert.match(visit.reply('do you remember me?'),/^Traveler, .*Tara’s request/);
 const later=startVisit(new StreetMemory(storage),'Traveler');
 later.meet(stops[0]);assert.match(later.reply('have we met?'),/ribbon across the lane/);
 later.meet(stops[3]);assert.match(later.reply('do you remember me?'),/Tara’s request/);
 assert.equal(memory.player('Traveler').wallet,170,'the errand pays once');
});
