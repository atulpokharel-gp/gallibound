import test from 'node:test';
import assert from 'node:assert/strict';
import {ROAD,KINDS,HYDRO,slipCurve,slideLoss,hydroplane,planeOnset,loadFactor,sideShare,combine,surfaceGrip,wheelLoads,slipRatio,solveWheel} from '../public/tyre-model.js';
import {DRIVETRAINS,engineTorque,engineBrake,overall,rpmAt,gearTop,upshiftRpm,autoGear,manualGear,dragForce,rollingForce,topSpeed,fuelRate} from '../public/powertrain.js';
import {VEHICLE_PRESETS} from '../public/vehicle-presets.js';

const near=(a,b,eps)=>assert.ok(Math.abs(a-b)<=eps,a+' is not within '+eps+' of '+b);

test('the slip curve rises to its peak at the peak slip and settles at the sliding share',()=>{
 for(const slide of [.6,.7,.8,.95]){
  near(slipCurve(1,slide),1,1e-9);near(slipCurve(400,slide),slide,.01);
  let last=0;for(let x=0;x<=1;x+=.05){const y=slipCurve(x,slide);assert.ok(y>=last-1e-12);last=y;}
  for(let x=1;x<8;x+=.25)assert.ok(slipCurve(x+.25,slide)<=slipCurve(x,slide)+1e-12);
  assert.equal(slipCurve(-2,slide),slipCurve(2,slide));
 }
 assert.equal(slideLoss(.5),1);assert.ok(slideLoss(3)<1&&slideLoss(3)>.8);
});

test('every surface is slipperier wet, and stone and dirt give less than asphalt',()=>{
 for(const kind of Object.keys(KINDS)){
  const dry=surfaceGrip(kind,false),wet=surfaceGrip(kind,true);
  assert.ok(wet.mu<dry.mu&&wet.lat<dry.lat,kind);assert.equal(dry.kind,kind);
 }
 assert.equal(surfaceGrip('asphalt',false).mu,ROAD.dry.mu);assert.equal(surfaceGrip('asphalt',true).mu,ROAD.wet.mu);
 assert.ok(surfaceGrip('paving',true).mu<surfaceGrip('asphalt',true).mu);
 assert.ok(surfaceGrip('dirt',false).mu<surfaceGrip('paving',false).mu);
 assert.ok(surfaceGrip('dirt',false).peak>surfaceGrip('asphalt',false).peak,'loose ground peaks at more slip');
 assert.equal(surfaceGrip('ice',false).kind,'asphalt','an unknown surface is treated as asphalt');
});

test('aquaplaning starts at a speed that falls as the water deepens',()=>{
 assert.equal(planeOnset(0),Infinity);assert.equal(planeOnset(HYDRO.film),Infinity);
 near(planeOnset(.03),15,1e-9);assert.ok(planeOnset(.01)>planeOnset(.03)&&planeOnset(.004)>planeOnset(.01));
 assert.equal(hydroplane(.03,14.9),1);assert.equal(hydroplane(.001,60),1,'a film never lifts the tyre');
 assert.ok(hydroplane(.03,17)<1&&hydroplane(.03,17)>hydroplane(.03,19));
 near(hydroplane(.03,30),HYDRO.floor,1e-9);
 assert.equal(hydroplane(.01,17),1,'shallower water, same speed: still in contact');
 assert.ok(surfaceGrip('asphalt',true,.03,25).mu<surfaceGrip('asphalt',true,.03,10).mu*.3);
});

test('load sensitivity, the friction ellipse and the force circle',()=>{
 assert.equal(loadFactor(3000,3000),1);assert.ok(loadFactor(5000,3000)<1&&loadFactor(1500,3000)>1);
 // Two tyres sharing a load unevenly grip less in total than sharing it evenly.
 assert.ok(4500*loadFactor(4500,3000)+1500*loadFactor(1500,3000)<6000);
 assert.equal(sideShare(0),1);assert.ok(sideShare(1)<sideShare(.5)&&sideShare(1)>.5);
 assert.deepEqual(combine(3,4,10),{fx:3,fy:4,sliding:false});
 const c=combine(30,40,10);near(Math.hypot(c.fx,c.fy),10,1e-9);near(c.fx/c.fy,.75,1e-9);assert.equal(c.sliding,true);
});

test('weight moves to the front under braking, the rear under power and the outside in a corner',()=>{
 const car={mass:1320,height:.55,wheelbase:2.7,track:1.82,frontShare:.54};
 const rest=wheelLoads(car),sum=a=>a.reduce((x,y)=>x+y,0);
 near(sum(rest),1320*9.81,1e-6);near(rest[0]+rest[1],.54*1320*9.81,1e-6);
 const brake=wheelLoads({...car,ax:-9}),go=wheelLoads({...car,ax:4}),turn=wheelLoads({...car,ay:6});
 for(const l of [brake,go,turn])near(sum(l),1320*9.81,1e-6);
 near(brake[0]+brake[1]-rest[0]-rest[1],1320*9*.55/2.7,1e-6);
 assert.ok(go[2]+go[3]>rest[2]+rest[3]&&go[0]<rest[0]);
 assert.ok(turn[0]>rest[0]&&turn[1]<rest[1]&&turn[2]>rest[2]&&turn[3]<rest[3]);
});

test('a wheel rolls freely, spins up under more torque than the tyre can pass on, and locks under the brake',()=>{
 const base={load:3400,mu:1.2,radius:.35,inertia:1.4,dt:1/120};
 // Free rolling: starting from rest on a road moving at 15 m/s, the tyre brings the wheel up to road speed.
 let w={omega:0};for(let i=0;i<240;i++)w=solveWheel({...base,omega:w.omega,v:15});
 near(w.omega*.35,15,.02);near(w.fx,0,2);near(w.kappa,0,.002);
 // Gentle drive: all of the torque reaches the road, at a slip below the peak.
 let d={omega:15/.35};for(let i=0;i<240;i++)d=solveWheel({...base,omega:d.omega,v:15,drive:700});
 near(d.fx,700/.35,3);assert.ok(d.kappa>0&&d.kappa<.12);
 // Far too much: the wheel runs away and the force falls to the sliding share.
 let s={omega:15/.35};for(let i=0;i<240;i++)s=solveWheel({...base,omega:s.omega,v:15,drive:4000});
 assert.ok(s.kappa>1,'wheelspin');near(s.fx,.8*1.2*3400,120);assert.ok(s.fx<1.2*3400);
 // The same with traction control holding the slip at the peak: more force, no runaway.
 let t={omega:15/.35};for(let i=0;i<240;i++)t=solveWheel({...base,omega:t.omega,v:15,drive:4000,slipLimit:.12});
 near(t.kappa,.12,1e-9);assert.equal(t.limited,true);assert.ok(t.fx>s.fx);
 // Hard brake: locked, the tyre drags at the sliding share; with ABS it stays turning and stops harder.
 let b={omega:15/.35};for(let i=0;i<60;i++)b=solveWheel({...base,omega:b.omega,v:15,brake:3000});
 assert.equal(b.omega,0);assert.equal(b.locked,true);near(b.kappa,-1,1e-9);near(b.fx,-1.2*3400*slipCurve(1/.12,.8),1e-6);assert.ok(-b.fx<.9*1.2*3400);
 let a={omega:15/.35};for(let i=0;i<60;i++)a=solveWheel({...base,omega:a.omega,v:15,brake:3000,slipLimit:.12});
 assert.ok(a.omega>0&&!a.locked);assert.ok(a.fx<b.fx,'more retarding force than the locked wheel');
 // A brake never drives a wheel backwards, and a standing wheel held by it stays put against a small torque.
 const held=solveWheel({...base,omega:0,v:0,drive:200,brake:900});assert.equal(held.omega,0);
 const away=solveWheel({...base,omega:0,v:0,drive:2000,brake:900});assert.ok(away.omega>0);
 // In the air there is nothing to push against.
 assert.equal(solveWheel({...base,load:0,omega:10,v:15}).fx,0);
 near(slipRatio(50,15,.35),(17.5-15)/15,1e-12);
});

test('every vehicle has a drivetrain whose automatic gearbox never hunts',()=>{
 assert.deepEqual(Object.keys(DRIVETRAINS).sort(),Object.keys(VEHICLE_PRESETS).sort());
 for(const [name,d] of Object.entries(DRIVETRAINS)){
  assert.ok(['fwd','rwd','awd'].includes(d.layout),name);
  if(d.electric)continue;
  assert.equal(engineTorque(d,d.redline),0,name+' limiter');near(engineTorque(d,d.peak),d.torque,1e-9);
  assert.ok(engineTorque(d,d.idle)>.5*d.torque&&engineTorque(d,d.idle)<d.torque,name);
  assert.ok(engineBrake(d,d.redline)>engineBrake(d,d.idle)&&engineBrake(d,d.idle)>0);
  for(let g=1;g<d.gears.length;g++)assert.ok(d.gears[g]<d.gears[g-1],name+' ratios fall');
  for(const throttle of [0,.3,.6,1])for(let g=1;g<d.gears.length;g++){
   // Change up at the shift point: the revs in the new gear must not send it straight back down.
   const up=upshiftRpm(d,throttle)+1;assert.equal(autoGear(d,g,up,throttle),g+1);
   const after=up*d.gears[g]/d.gears[g-1];assert.equal(autoGear(d,g+1,after,throttle),g+1,name+' hunts in '+g+' at '+throttle);
  }
  assert.equal(autoGear(d,3,d.idle,0),2,'it changes down as the car slows');assert.equal(autoGear(d,1,d.idle,0),1);
  assert.ok(upshiftRpm(d,1)>upshiftRpm(d,.2)&&upshiftRpm(d,1)<d.redline);
 }
});

test('a manual change is refused only when it would over-rev the engine',()=>{
 const d=DRIVETRAINS.sedan;
 assert.equal(manualGear(d,2,1,3000),3);assert.equal(manualGear(d,3,-1,3000),2);
 assert.equal(manualGear(d,2,-1,6000),2,'second to first at 6000 rpm would pass the limiter');
 assert.equal(manualGear(d,1,-1,2000),1);assert.equal(manualGear(d,d.gears.length,1,2000),d.gears.length);
 near(rpmAt(d,1,10/.35),10/.35*overall(d,1)*60/(2*Math.PI),1e-9);
 near(rpmAt(d,1,gearTop(d,1,.35)/.35),d.redline,1e-6);
});

test('top speed is where the pull meets the drag, and each type has its own',()=>{
 const top=Object.fromEntries(Object.entries(DRIVETRAINS).map(([name,d])=>{
  const p=VEHICLE_PRESETS[name];
  return [name,topSpeed(d,{mass:p.massKg,radius:p.dimensions.wheelRadius,motorTorque:p.motorTorque,motorReduction:p.motorReduction})];
 }));
 for(const [name,t] of Object.entries(top)){
  const d=DRIVETRAINS[name],p=VEHICLE_PRESETS[name];
  assert.ok(t.speed>15&&t.speed<80,name+' '+t.speed);
  if(t.limit==='power'&&!d.electric){
   // Balance of forces at that speed, in that gear.
   const rpm=rpmAt(d,t.gear,t.speed/p.dimensions.wheelRadius);
   near(engineTorque(d,rpm)*overall(d,t.gear)*d.efficiency/p.dimensions.wheelRadius,dragForce(d,t.speed)+rollingForce(d,p.massKg*9.81),2);
  }
 }
 assert.ok(top.rickshaw.speed<top.tempo.speed+3&&top.tempo.speed<top.bus.speed&&top.bus.speed<top.van.speed);
 assert.ok(top.van.speed<top.sedan.speed&&top.sedan.speed<top.sports.speed);
 assert.ok(top.motorcycle.speed<top.hatchback.speed);
 assert.equal(top['ev-sedan'].limit,'revs','a single gear runs out of revs first');
 assert.equal(dragForce(DRIVETRAINS.bus,20)>dragForce(DRIVETRAINS.sedan,20),true);
});

test('fuel burn follows the work the engine does',()=>{
 const d=DRIVETRAINS.sedan,idle=fuelRate(d,{torque:0,rpm:850}),cruise=fuelRate(d,{torque:60,rpm:2500}),flat=fuelRate(d,{torque:220,rpm:5000});
 assert.ok(idle>0&&cruise>idle&&flat>cruise*4);assert.equal(fuelRate(d,{torque:0,rpm:0}),0,'a stopped engine burns nothing');
 // About 0.9 L an hour at idle, and a believable motorway figure: 18 kW at 100 km/h.
 near(idle*3600,.97,.2);const per100=fuelRate(d,{torque:18000/(2800*2*Math.PI/60),rpm:2800})*3600;assert.ok(per100>5&&per100<9,'L/100 km at 100 km/h: '+per100);
 const e=DRIVETRAINS['ev-sedan'];
 assert.ok(fuelRate(e,{torque:300,rpm:6000})>0);assert.ok(fuelRate(e,{regenWatts:20000})<0,'regeneration puts energy back');
});
