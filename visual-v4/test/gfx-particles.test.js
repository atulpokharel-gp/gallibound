import test from 'node:test';
import assert from 'node:assert/strict';
import {KINDS,BUDGET,budgetFor,seeded,createPool,due,vehicleRates,ambientLevels,streetSites,placeSites,bakeSprites} from '../public/gfx-particles.js';

test('the pool is deterministic for a seed',()=>{
 const run=seed=>{const p=createPool(200,seed);for(let f=0;f<120;f++){if(f%3===0)p.spawn('exhaust',f*.1,1,0,1,.2,0);if(f%5===0)p.spawn('leaf',0,4,f*.1,0,0,0,0);p.step(1/60,{x:.4,z:-.2});}return [p.alive,...p.px.slice(0,p.alive),...p.py.slice(0,p.alive)];};
 assert.deepEqual(run(5),run(5));
 assert.notDeepEqual(run(5),run(6));
});

test('particles live for their kind\'s lifetime and their slots are reused',()=>{
 const p=createPool(64,1);
 for(let i=0;i<10;i++)p.spawn('splash',i,1,0);
 assert.equal(p.alive,10);
 for(let t=0;t<KINDS.splash.life[0]-.02;t+=1/120)p.step(1/120);
 assert.equal(p.alive,10,'none dies before the shortest life');
 for(let t=0;t<.4;t+=1/120)p.step(1/120);
 assert.equal(p.alive,0,'all are gone after the longest life');
 // Thousands spawned through a small pool: it never grows past its budget and never loses a live slot.
 for(let f=0;f<2000;f++){p.spawn('steam',0,0,0);p.spawn('spark',0,1,0,1,1,1,0);p.step(1/30);assert.ok(p.alive<=64);}
 assert.equal(p.spawned,10+4000-p.refused);
 for(let i=0;i<p.alive;i++)assert.ok(p.age[i]<p.life[i]&&Number.isFinite(p.px[i]+p.py[i]+p.pz[i]));
});

test('the budget is hard, and ambient kinds give way before events',()=>{
 const p=createPool(1000,3);p.setBudget(100);
 for(let i=0;i<500;i++)p.spawn('mote',0,0,0);
 assert.equal(p.alive,80,'ambient stops at 80% of the budget');
 for(let i=0;i<500;i++)p.spawn('exhaust',0,0,0);
 assert.equal(p.alive,93);
 for(let i=0;i<500;i++)p.spawn('spark',0,1,0);
 assert.equal(p.alive,100,'events may use the rest, and nothing goes past it');
 assert.equal(p.spawn('spark',0,1,0),-1);
 p.clear();assert.equal(p.alive,0);
 p.setBudget(0);assert.equal(p.spawn('spark',0,1,0),-1,'a zero budget spawns nothing');
 assert.throws(()=>p.spawn('confetti',0,0,0));
 assert.ok(BUDGET.balanced>=4000&&BUDGET.balanced<=6000&&BUDGET.detail>BUDGET.balanced&&BUDGET.cinematic>=BUDGET.detail);
 assert.equal(budgetFor('low'),0);assert.equal(budgetFor('nonsense'),BUDGET.balanced);
});

test('motion: smoke rises and drifts with the wind, drops fall and die on the ground, leaves settle',()=>{
 const p=createPool(16,2);
 const smoke=p.spawn('smoke',0,5,0),drop=p.spawn('splash',0,.5,0,0,1,0,0),leaf=p.spawn('leaf',0,1,0,0,0,0,0);
 assert.deepEqual([smoke,drop,leaf],[0,1,2]);
 for(let i=0;i<60;i++)p.step(1/60,{x:1,z:0});
 assert.ok(p.py[0]>5.1&&p.px[0]>.15,'smoke went up and downwind');
 assert.equal(p.alive,2,'the drop landed and was removed');
 for(let i=0;i<240;i++)p.step(1/60,{x:0,z:0});
 const l=[...p.kind.slice(0,p.alive)].findIndex(k=>k===Object.keys(KINDS).indexOf('leaf'));
 if(l>=0){assert.ok(Math.abs(p.py[l]-.02)<1e-4,'the leaf lies on the ground');assert.equal(p.vx[l],0);}
 assert.equal(p.step(0),p.alive,'a zero step changes nothing');
});

test('nothing pops: opacity starts and ends at zero, sizes stay finite',()=>{
 const p=createPool(8,4),pos=new Float32Array(32),a=new Float32Array(32),c=new Float32Array(32);
 for(const kind of Object.keys(KINDS)){
  p.clear();p.spawn(kind,0,3,0);
  const life=p.life[0];let peak=0;
  p.write(pos,a,c);assert.equal(a[1],0,kind+' starts invisible');
  for(let t=0;t<life-.02;t+=.01){p.step(.01);if(!p.alive)break;p.write(pos,a,c);peak=Math.max(peak,a[1]);assert.ok(a[0]>0&&a[0]<6&&a[1]>=0&&a[1]<=1,kind+' size/opacity in range');}
  if(p.alive){p.write(pos,a,c);assert.ok(a[1]<.12*KINDS[kind].a+.01,kind+' has faded by the end');}
  assert.ok(peak>KINDS[kind].a*.3,kind+' is visible in between');
  assert.equal(c[3],KINDS[kind].glow);
 }
});

test('due() spawns exactly rate x time, whatever the frame rate',()=>{
 for(const dt of [1/30,1/60,1/144]){const s={};let n=0;for(let t=0;t<10-1e-9;t+=dt)n+=due(s,7.3,dt);assert.ok(Math.abs(n-73)<=1,'dt '+dt+' gave '+n);}
 assert.equal(due({},-5,1),0);
});

test('vehicle rules: exhaust when pulling away but never from an electric car; dust only dry; spray only wet',()=>{
 const idle=vehicleRates({speed:0}),pull=vehicleRates({speed:5,accel:2.5}),cruise=vehicleRates({speed:9,accel:0});
 assert.ok(pull.exhaust>cruise.exhaust*3&&idle.exhaust>0&&idle.exhaust<cruise.exhaust);
 assert.equal(vehicleRates({speed:5,accel:2.5,electric:true}).exhaust,0);
 assert.equal(vehicleRates({speed:0,running:false}).exhaust,0,'a parked car is switched off');
 assert.ok(vehicleRates({speed:5,accel:2.5,heavy:true}).exhaust>pull.exhaust);
 const brake=vehicleRates({speed:12,accel:-7}),slide=vehicleRates({speed:10,slip:.4});
 assert.ok(brake.dust>20&&slide.dust>20&&cruise.dust<1);
 assert.equal(vehicleRates({speed:12,accel:-7,wet:true}).dust,0);
 assert.equal(brake.spray,0);
 const slow=vehicleRates({speed:4,wet:true,rain:.5}),fast=vehicleRates({speed:14,wet:true,rain:.5});
 assert.ok(fast.spray>slow.spray*3&&vehicleRates({speed:1,wet:true}).spray===0,'spray grows with speed');
});

test('ambient rules follow the clock and the weather',()=>{
 const noon=ambientLevels({hour:12}),afternoon=ambientLevels({hour:15}),night=ambientLevels({hour:23}),rain=ambientLevels({hour:15,cloud:.85,rain:.55,wet:true});
 assert.ok(afternoon.motes>noon.motes&&noon.motes>.3,'most dust in the dry afternoon');
 assert.equal(rain.motes,0);assert.equal(rain.haze,0);
 assert.equal(night.motes,0);assert.equal(noon.insects,0);
 assert.equal(night.insects,1);assert.equal(ambientLevels({hour:23,rain:.5}).insects,0,'no moths in the rain');
 assert.ok(noon.leaves>night.leaves&&night.leaves>0);
 assert.ok(ambientLevels({hour:19}).cooking>noon.cooking&&ambientLevels({hour:2}).cooking===0);
 for(let h=0;h<24;h+=.5)for(const v of Object.values(ambientLevels({hour:h,cloud:.4,rain:.1})))assert.ok(v>=0&&v<=1);
});

test('street and district sources sit on what is built',()=>{
 const quarter={trees:[[50,60]],buildings:Array.from({length:200},(_,i)=>({p:[[i,0],[i+4,0],[i+4,4],[i,4]],h:9}))};
 const s=streetSites(quarter);
 assert.ok(s.lamps.length>=10&&s.lamps.every(l=>Math.abs(Math.abs(l.x)-6.04)<1e-9&&Math.abs(l.z)>=8&&Math.abs(l.z-86)>=8),'lamps keep out of the junctions');
 assert.ok(s.trees.some(t=>t.x===50&&t.z===60)&&s.trees.length>3);
 assert.equal(s.sources.filter(x=>x.kind==='steam').length,2);
 const smoke=s.sources.filter(x=>x.kind==='smoke');
 assert.ok(smoke.length>20&&smoke.length<80&&smoke.every(x=>x.y>9&&x.cook),'a share of the roofs, above the roof');
 assert.deepEqual(streetSites(quarter),s,'the same every time');
 const place={buildings:[...quarter.buildings,{p:[[0,0],[9,0],[9,9]],h:40}],landmarks:[{type:'stupa',x:10,z:20,R:30},{type:'pagoda',x:-40,z:5,size:16,yaw:.3}]};
 const ps=placeSites(place,()=>100);
 assert.equal(ps.filter(x=>x.kind==='incense').length,12);
 assert.ok(ps.filter(x=>x.kind==='incense').every(x=>Math.abs(x.y-100.95)<1e-9),'burners stand on the terrain');
 assert.ok(ps.filter(x=>x.kind==='smoke').every(x=>x.y>109&&x.y<112));
 assert.deepEqual(placeSites(null),[]);
});

test('every sprite fades out before the edge of its cell, so no quad shows as a square',()=>{
 const {size,cell,data}=bakeSprites(32);
 assert.equal(size,64);assert.equal(data.length,64*64*4);
 for(let s=0;s<4;s++){
  const ox=(s%2)*cell,oy=(s>>1)*cell,alpha=(i,j)=>data[((oy+j)*size+ox+i)*4+3];
  let edge=0,inside=0;
  for(let k=0;k<cell;k++){edge=Math.max(edge,alpha(k,0),alpha(k,cell-1),alpha(0,k),alpha(cell-1,k));}
  for(let j=cell/4;j<cell*3/4;j++)for(let i=cell/4;i<cell*3/4;i++)inside=Math.max(inside,alpha(i,j));
  assert.ok(edge<=2,'sprite '+s+' edge alpha '+edge);
  assert.ok(inside>200,'sprite '+s+' is solid somewhere in the middle');
 }
 assert.deepEqual(bakeSprites(32).data,data);
 const r=seeded(1),r2=seeded(1);assert.equal(r(),r2());
});
