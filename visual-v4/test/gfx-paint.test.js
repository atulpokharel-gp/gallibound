import test from 'node:test';
import assert from 'node:assert/strict';
import {stepWear,seedOf,finishOf,offRoad,parsePaint,coatBaker,WEAR,FINISHES,PARTS} from '../public/gfx-paint.js';
import {faceAt,probeBlend,roundDue,cadence,probeWeight,probeLod,PROBE} from '../public/gfx-probe.js';
import {FEATURES,createGfx} from '../public/gfx.js';

const clean={dust:0,mud:0,wet:0};
const run=(w,seconds,input)=>{for(let i=Math.round(seconds*60);i>0;i--)w=stepWear(w,1/60,input);return w;};

test('dust builds with the distance driven on a dry road, not with time',()=>{
 assert.deepEqual(run(clean,120,{speed:0}),clean,'a parked car in dry weather stays as it is');
 const slow=run(clean,60,{speed:5}),fast=run(clean,30,{speed:10});
 assert.ok(Math.abs(slow.dust-fast.dust)<1e-9,'the same metres leave the same dust');
 assert.ok(Math.abs(slow.dust-300*WEAR.dustPerM)<1e-6&&slow.mud===0);
 assert.equal(run(clean,600,{speed:20}).dust,1,'and it stops at fully dusty');
 assert.ok(run(clean,30,{speed:10,unsealed:true}).dust>fast.dust*3,'off the carriageway it gathers faster');
 assert.equal(run(clean,30,{speed:10,wetness:1}).dust,0,'a soaked road raises none');
});

test('mud comes from a wet road or unsealed ground, and only while moving',()=>{
 assert.equal(run(clean,60,{speed:0,wetness:1}).mud,0);
 const road=run(clean,5,{speed:10,wetness:1}).mud,damp=run(clean,5,{speed:10,wetness:.3}).mud,ground=run(clean,5,{speed:10,wetness:1,unsealed:true}).mud;
 assert.ok(road>0&&damp>0&&damp<road&&ground>road*2,`${damp} ${road} ${ground}`);
 assert.ok(run(clean,20,{speed:10,unsealed:true}).mud>0,'dry earth still clings a little');
 assert.equal(run(clean,20,{speed:10}).mud,0,'a dry sealed road throws none');
});

test('rain washes dust down to a film, takes mud more slowly, and a moving car keeps its spray',()=>{
 const dirty={dust:.9,mud:.8,wet:0},after=run(dirty,20,{rain:1,wetness:1});
 assert.ok(after.dust<.2+WEAR.dustWetCap&&after.dust>=WEAR.dustWetCap,'dust: '+after.dust);
 assert.ok(after.mud<dirty.mud&&after.mud>after.dust,'mud clings: '+after.mud);
 assert.equal(run(dirty,200,{rain:1,wetness:1}).dust,WEAR.dustWetCap);
 assert.equal(run(dirty,200,{rain:1,wetness:1}).mud,0);
 assert.ok(run(dirty,20,{rain:.2,wetness:.5}).dust>after.dust,'a drizzle washes less than a downpour');
 assert.ok(run(dirty,30,{rain:1,wetness:1,speed:12}).mud>run(dirty,30,{rain:1,wetness:1}).mud,'driving through it puts mud back');
 assert.deepEqual(run(dirty,60,{rain:0}),dirty,'no rain, no wash');
});

test('beads form within seconds of rain, fade as it clears, and blow off sooner at speed',()=>{
 const wet=run(clean,6,{rain:.6});
 assert.equal(wet.wet,1);
 assert.ok(run(clean,6,{rain:.2}).wet<.5,'a drizzle beads less');
 const parked=run(wet,15,{rain:0}).wet,moving=run(wet,15,{rain:0,speed:20}).wet;
 assert.ok(parked<1&&parked>.5&&moving<parked,`${parked} ${moving}`);
 assert.equal(run(wet,1/WEAR.beadOut+2,{rain:0}).wet,0);
});

test('weathering stays inside 0..1 whatever the step',()=>{
 for(const speed of [0,-30,60])for(const rain of [0,.5,1])for(const dt of [0,.001,.1,30])for(const unsealed of [false,true]){
  const w=stepWear({dust:.5,mud:.5,wet:.5},dt,{speed,rain,wetness:rain,unsealed});
  for(const k of ['dust','mud','wet'])assert.ok(w[k]>=0&&w[k]<=1&&Number.isFinite(w[k]),k+' '+w[k]);
 }
});

test('a vehicle keeps its finish, and traffic is a mix of all three',()=>{
 assert.equal(seedOf('traffic-7'),seedOf('traffic-7'));
 const count={solid:0,metallic:0,pearl:0};
 for(let i=1;i<=400;i++){const s=seedOf('traffic-'+i);assert.ok(s>=0&&s<1);count[finishOf(s)]++;}
 for(const f of FINISHES)assert.ok(count[f]>40,f+' '+count[f]);
 assert.ok(count.metallic>count.pearl,'metallic is the common one');
 assert.equal(finishOf(.339),'solid');assert.equal(finishOf(.34),'metallic');assert.equal(finishOf(.8),'pearl'); // the cuts the shader uses
});

test('off the carriageway is told from the district road list',()=>{
 const roads=[{w:6,p:[[0,0],[100,0]]},{w:4,p:[[50,0],[50,80],[90,80]]}];
 assert.equal(offRoad(20,2,roads),false);
 assert.equal(offRoad(20,4.1,roads),false,'the verge counts as road');
 assert.equal(offRoad(20,6,roads),true);
 assert.equal(offRoad(51,40,roads),false);
 assert.equal(offRoad(70,79,roads),false);
 assert.equal(offRoad(70,40,roads),true);
 assert.equal(offRoad(5,5,null),false,'no list: a sealed street');
 assert.equal(offRoad(5,5,[]),false);
});

test('the address can leave layers out and set the player vehicle up',()=>{
 const r=parsePaint('-flakes,-beads,-nonsense,finish:pearl,dust:.8,mud:2,wet:x,damage:0.5,mirror,ab:probe');
 assert.deepEqual([...r.off].sort(),['beads','flakes']);
 assert.deepEqual(r.set,{finish:'pearl',dust:.8,mud:1,damage:.5,mirror:true,ab:'probe'});
 assert.equal(parsePaint('ab:everything').set.ab,undefined);
 assert.deepEqual(parsePaint(''),{off:new Set(),set:{}});
 assert.deepEqual(parsePaint(null).set,{});
 assert.equal(parsePaint('finish:chrome').set.finish,undefined);
 for(const p of PARTS)assert.ok(parsePaint('-'+p).off.has(p));
});

test('the weathering masks tile, fill their range, and the ranked ones are spread evenly',()=>{
 const size=32,b=coatBaker(size);
 let steps=0;while(!b.step(.5))assert.ok(++steps<5000,'the sliced bake finishes');
 const whole=coatBaker(size);assert.equal(whole.step(),true);
 assert.deepEqual([...b.bytes],[...whole.bytes],'sliced and whole bakes agree');
 const n=size*size;
 for(const c of [0,2,3]){
  let low=0;for(let i=0;i<n;i++)if(b.bytes[i*4+c]<77)low++;
  assert.ok(Math.abs(low/n-.3)<.02,'channel '+c+': 30% of texels under the 30% mark, got '+low/n);
 }
 let lo=255,hi=0;for(let i=0;i<n;i++){lo=Math.min(lo,b.bytes[i*4+1]);hi=Math.max(hi,b.bytes[i*4+1]);}
 assert.equal(lo,0);assert.equal(hi,255);
});

test('the probe draws all six faces every round, one a step',()=>{
 for(const start of [0,6,600,-6]){
  const faces=[];for(let i=0;i<6;i++){const f=faceAt(start+i);faces.push(f.face);assert.equal(f.last,i===5);}
  assert.deepEqual([...faces].sort(),[0,1,2,3,4,5]);
 }
});

test('a parked vehicle redraws its probe now and then, a moving one every stride',()=>{
 assert.equal(roundDue(0,200),false);
 assert.equal(roundDue(PROBE.stride*.9,PROBE.restMs*.9),false);
 assert.equal(roundDue(PROBE.stride,10),true);
 assert.equal(roundDue(0,PROBE.restMs),true);
});

test('dear faces are drawn less often, between the floor the level sets and a ceiling',()=>{
 assert.equal(cadence(.3,1),1);assert.equal(cadence(.3,2),2);
 assert.equal(cadence(PROBE.budget*2.5,1),3);
 assert.equal(cadence(50,1),PROBE.maxEvery);
 for(const ms of [.5,1,2,3])assert.ok(ms/cadence(ms,1)<=PROBE.budget+1e-9,'within budget at '+ms);
});

test('the newest round eases in over the time a round takes',()=>{
 assert.equal(probeBlend(0,300),0);assert.equal(probeBlend(150,300),.5);assert.equal(probeBlend(300,300),1);assert.equal(probeBlend(9000,300),1);
 assert.equal(probeBlend(10,0),1,'no round timed yet: show the newest');
});

test('the probe fades out with distance and rougher surfaces read blurrier mips',()=>{
 assert.equal(probeWeight(0),1);assert.equal(probeWeight(PROBE.radius*.5),1);assert.equal(probeWeight(PROBE.radius),0);assert.equal(probeWeight(99),0);
 let last=1;for(let d=0;d<=PROBE.radius;d+=.5){const w=probeWeight(d);assert.ok(w<=last+1e-12);last=w;}
 assert.equal(probeLod(0,6),0);assert.equal(probeLod(1,6),6);
 assert.ok(probeLod(.13,6)<1.1,'lacquer reads close to the sharp faces');
 assert.ok(probeLod(.4,6)>2,'the colour coat reads a blur');
});

test('paint and probe are switchboard features that start at Detail',()=>{
 for(const k of ['paint','probe'])assert.equal(FEATURES[k].level,'detail');
 const g=createGfx({query:'-probe'});
 g.setLevel('balanced');assert.equal(g.on('paint'),false);
 g.setLevel('detail');assert.equal(g.on('paint'),true);assert.equal(g.on('probe'),false);
 g.setLevel('cinematic');assert.equal(g.on('paint'),true);
});

test('the probe faces get only the copies of instanced scenery that stand near the car',async()=>{
 const {nearCopies}=await import('../public/gfx-probe.js');
 const centres=new Float32Array([0,0,5, 0,0,300, 40,0,0, 0,0,-59, 61,0,0, 1,0,1]);
 assert.deepEqual(nearCopies(centres,6,0,0,0),[5,0,2,3],'within reach, nearest first; the far tree and the one just past the reach are left');
 assert.deepEqual(nearCopies(centres,6,0,0,0,60,2),[5,0],'no more than the stand-in can hold');
 assert.deepEqual(nearCopies(centres,2,0,0,0),[0],'only as many copies as the mesh is drawing');
 assert.ok(PROBE.around<=PROBE.far&&PROBE.keep>=PROBE.many);
});
