// Engines, gearboxes, drag and fuel for every vehicle the game can drive. Pure numbers and functions:
// vehicle-physics.js steps them, node:test checks them. Nothing here knows about Rapier.
//
// layout: which wheels the engine turns. torque: peak N m at `peak` rpm; the curve falls away either side
// (fall: how fast). gears x final: overall ratios. cdA: drag area (m2); crr: rolling resistance. tank: litres
// (kWh for an electric car); start: how full a new one is.
const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v;
const petrol=(o)=>({idle:850,fall:.7,efficiency:.89,reverse:3,inertia:1.4,bsfc:255,idleFlow:.2,start:.72,...o});
export const DRIVETRAINS=Object.freeze({
 sedan:petrol({layout:'fwd',torque:230,peak:3800,redline:6500,gears:[3.4,1.95,1.32,.98,.78],final:3.7,cdA:.66,crr:.013,tank:45}),
 hatchback:petrol({layout:'fwd',torque:128,peak:3600,redline:6500,gears:[3.45,1.95,1.3,.97,.8],final:4.1,cdA:.62,crr:.013,tank:35}),
 taxi:petrol({layout:'fwd',torque:150,peak:3500,redline:6200,gears:[3.45,1.95,1.3,.97,.8],final:4,cdA:.64,crr:.013,tank:40}),
 suv:petrol({layout:'awd',torque:330,peak:2400,redline:4800,gears:[3.6,2.1,1.4,1,.78],final:3.7,cdA:.95,crr:.015,tank:70,bsfc:225,fall:.5}),
 van:petrol({layout:'rwd',torque:260,peak:2200,redline:4500,gears:[3.9,2.3,1.45,1,.8],final:3.9,cdA:1.25,crr:.014,tank:70,bsfc:225,fall:.5}),
 bus:petrol({layout:'rwd',torque:300,peak:1800,redline:3600,gears:[5,2.9,1.7,1,.78],final:4.1,cdA:3.2,crr:.012,tank:90,bsfc:215,fall:.45,inertia:4}),
 motorcycle:petrol({layout:'rwd',torque:15,peak:7000,redline:9500,idle:1300,gears:[2.9,1.9,1.4,1.13,.96],final:9.6,cdA:.6,crr:.016,tank:12,inertia:.5,idleFlow:.06,efficiency:.9}),
 tempo:petrol({layout:'rwd',torque:26,peak:3000,redline:5000,gears:[4.5,2.6,1.6,1],final:4.8,cdA:1.3,crr:.016,tank:12,inertia:.7,idleFlow:.08}),
 rickshaw:petrol({layout:'rwd',torque:17,peak:3500,redline:5500,gears:[4.4,2.5,1.55,1],final:4.3,cdA:1.1,crr:.016,tank:8,inertia:.6,idleFlow:.06}),
 sports:petrol({layout:'rwd',torque:360,peak:4800,redline:7500,gears:[3.2,2.1,1.5,1.15,.92,.76],final:3.6,cdA:.6,crr:.012,tank:60,fall:.8}),
 luxury:petrol({layout:'rwd',torque:400,peak:3000,redline:6200,gears:[3.9,2.5,1.7,1.25,1,.8],final:3.3,cdA:.72,crr:.012,tank:80,fall:.45}),
 // Electric: one gear, the motor's own torque (vehicle-presets.js), a battery for a tank.
 'ev-sedan':{layout:'rwd',electric:true,redline:12000,cdA:.58,crr:.011,tank:60,start:.8,inertia:1.6,efficiency:.89,motor:.9,recover:.6},
 'ev-suv':{layout:'awd',electric:true,redline:12000,cdA:.75,crr:.012,tank:75,start:.8,inertia:1.8,efficiency:.89,motor:.9,recover:.6}
});
const AIR=1.2,PETROL=745; // kg/m3 of air, grams in a litre of petrol

// Full-throttle torque at an engine speed. Zero at the limiter.
export function engineTorque(d,rpm){
 if(rpm>=d.redline)return 0;
 const x=(rpm-d.peak)/d.peak;return d.torque*Math.max(.55,1-d.fall*x*x);
}
// What a closed throttle costs at the crank: pumping and friction, rising with revs.
export const engineBrake=(d,rpm)=>d.electric?0:d.torque*(.045+.075*clamp(rpm/d.redline));
export const overall=(d,gear)=>(gear<0?d.reverse:d.gears[gear-1])*d.final;
export const rpmAt=(d,gear,wheelSpin)=>Math.abs(wheelSpin)*overall(d,gear)*60/(2*Math.PI);
// Road speed at the limiter in a gear.
export const gearTop=(d,gear,radius)=>d.redline*2*Math.PI/60/overall(d,gear)*radius;

// The automatic's shift points. It holds a gear longer the harder the throttle is pressed, and the gap between
// changing up and changing back down is wide enough that it never hunts.
export const upshiftRpm=(d,throttle)=>d.idle+(d.redline*.93-d.idle)*(.4+.6*clamp(throttle));
// gear: the current one (1..n); rpm: the engine speed it would be turning in that gear. Returns the gear to be in.
export function autoGear(d,gear,rpm,throttle){
 const n=d.gears.length,up=upshiftRpm(d,throttle);
 if(gear<n&&rpm>up)return gear+1;
 // Go down only if the lower gear would still sit under the change-up point with room to spare.
 if(gear>1&&rpm*d.gears[gear-2]/d.gears[gear-1]<up*.8&&rpm<Math.max(d.idle*1.9,up*.52))return gear-1;
 return gear;
}
// A driver's own change: refused if it would spin the engine past the limiter.
export function manualGear(d,gear,request,rpm){
 const next=clamp(gear+Math.sign(request),1,d.gears.length);
 if(next<gear&&rpm*d.gears[next-1]/d.gears[gear-1]>d.redline)return gear;
 return next;
}
// Newtons holding the vehicle back at a speed: air, then tyres.
export const dragForce=(d,speed)=>.5*AIR*d.cdA*speed*speed;
export const rollingForce=(d,weight)=>d.crr*weight;
// The speed at which the best gear's pull equals the drag, and which of the two ended the run.
export function topSpeed(d,{mass,radius,motorTorque=0,motorReduction=1}){
 let best={speed:0,gear:1,limit:'power'};
 const gears=d.electric?[1]:d.gears.map((_,i)=>i+1);
 for(const gear of gears){
  const ratio=d.electric?motorReduction:overall(d,gear),revTop=d.redline*2*Math.PI/60/ratio*radius;
  const pull=v=>{const rpm=v/radius*ratio*60/(2*Math.PI);return (d.electric?motorTorque*clamp(1-(rpm-6200)/10000,.42,1):engineTorque(d,rpm))*ratio*d.efficiency/radius-dragForce(d,v)-rollingForce(d,mass*9.81);};
  if(pull(Math.min(revTop,1))<=0)continue;
  let lo=0,hi=revTop,limit='revs';
  if(pull(revTop*.999)<0){limit='power';for(let i=0;i<40;i++){const m=(lo+hi)/2;if(pull(m)>0)lo=m;else hi=m;}}else lo=revTop;
  if(lo>best.speed)best={speed:lo,gear,limit};
 }
 return best;
}
// Fuel burnt in a second: litres for an engine, kWh for a motor (negative while it is recovering).
// torque and rpm at the crank; throttle 0..1; regenWatts: what regenerative braking is taking from the wheels.
export function fuelRate(d,{torque=0,rpm=0,regenWatts=0}={}){
 const watts=Math.abs(torque)*rpm*2*Math.PI/60;
 if(d.electric)return (watts/d.motor+300-regenWatts*d.recover)/3.6e6; // 300 W for the car's own systems
 return rpm>0?(d.idleFlow+d.bsfc*watts/3.6e6)/PETROL:0;
}
export const fuelUnit=d=>d.electric?'kWh':'L';
