// What a tyre can do on a given surface, as plain numbers. Pure: vehicle-physics.js asks this every fixed step
// for every wheel, and node:test runs the same functions.
//
// Rapier's raycast wheel has no spin of its own and one constant friction number. This adds what was missing:
// a force curve that peaks at a small slip and falls as the tyre slides, surfaces, aquaplaning, load
// sensitivity, and a wheel that can spin up or lock under torque (solveWheel), which gives a real slip ratio.
const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v,smooth=t=>t*t*(3-2*t);

// The two road states the game already had (their numbers are kept), for asphalt. mu: longitudinal peak;
// lat and side: the limit and stiffness handed to Rapier for the sideways force; slide: the share of the
// peak left once the tyre is sliding outright.
export const ROAD={dry:{mu:1.22,lat:2.4,side:.95,slide:.8},wet:{mu:.55,lat:.9,side:.56,slide:.7}};
// Other surfaces, as a share of asphalt in the same weather. peak: slip ratio at the top of the curve (loose
// ground wants more slip); angle: slip angle there, in radians. Stone setts polish and are worst when wet;
// dirt turns to mud but, being loose, loses little more once it slides.
export const KINDS={
 asphalt:{dry:1,wet:1,peak:.12,angle:.14,slide:1},
 paving:{dry:.9,wet:.8,peak:.12,angle:.14,slide:.96},
 dirt:{dry:.68,wet:.58,peak:.2,angle:.2,slide:1.14}
};
// Aquaplaning. Water deeper than `film` lifts the tyre once it is faster than onset(depth): 54 km/h in 30 mm,
// 84 km/h in 10 mm. Over the next `band` of that speed the contact falls to `floor` of itself.
export const HYDRO={film:.002,ref:.03,v:15,power:.4,max:45,band:.3,floor:.15};
export const planeOnset=depth=>depth>HYDRO.film?Math.min(HYDRO.max,HYDRO.v*Math.pow(HYDRO.ref/depth,HYDRO.power)):Infinity;
// 1 = full contact .. HYDRO.floor = riding on the water.
export function hydroplane(depth,speed){
 const v=planeOnset(depth);if(!(speed>v))return 1;
 return 1-(1-HYDRO.floor)*smooth(clamp((speed-v)/(HYDRO.band*v)));
}
// Normalised force against slip, x = slip / slip at the peak: rises to 1 at x = 1, then falls towards `slide`.
// The magic formula with its shape factor chosen for that asymptote and its stiffness for that peak.
export function slipCurve(x,slide=.8){
 x=Math.abs(x);const C=2-2/Math.PI*Math.asin(clamp(slide,.05,1)),B=Math.tan(Math.PI/(2*C));
 return Math.sin(C*Math.atan(B*x));
}
// Only the falling half, for the sideways force: Rapier's constraint already supplies the rise.
export const slideLoss=(x,slide=.8)=>Math.abs(x)<=1?1:slipCurve(x,slide);
// A tyre's friction coefficient drops a little as it is loaded harder, so the loaded outside pair gains less
// than the inside pair loses: the reason weight transfer costs total grip.
export const loadFactor=(load,rest,k=.1)=>rest>0?clamp(1-k*(load/rest-1),.82,1.08):1;
// The friction ellipse: what is left sideways when `used` (0..1) of the grip is spent along the tyre.
export const sideShare=(used,coupling=.8)=>Math.sqrt(Math.max(0,1-Math.pow(coupling*clamp(used),2)));
// Scale a force pair back onto the circle of radius `limit`.
export function combine(fx,fy,limit){
 const f=Math.hypot(fx,fy);if(f<=limit||f===0)return {fx,fy,sliding:false};
 return {fx:fx*limit/f,fy:fy*limit/f,sliding:true};
}
// kind: 'asphalt' | 'paving' | 'dirt'; wet: the road state; depth: metres of standing water under this tyre.
export function surfaceGrip(kind='asphalt',wet=false,depth=0,speed=0){
 const k=KINDS[kind]??KINDS.asphalt,r=wet?ROAD.wet:ROAD.dry,share=wet?k.wet:k.dry,plane=hydroplane(depth,speed);
 return {kind:KINDS[kind]?kind:'asphalt',mu:r.mu*share*plane,lat:r.lat*share*plane,side:r.side*Math.min(1,share*1.05)*plane,
  slide:Math.min(.98,r.slide*k.slide),peak:k.peak,angle:k.angle,plane};
}
// Static and transferred wheel loads for a car braking (ax<0), accelerating (ax>0) or cornering (ay>0: towards
// its right, so the left pair is loaded). Newtons, in the order FL FR RL RR. frontShare: the front axle's part of
// the weight at rest. Used to check that the suspension forces the physics reads behave as they should.
export function wheelLoads({mass,height,wheelbase,track,frontShare=.5,ax=0,ay=0,g=9.81}){
 const W=mass*g,long=mass*ax*height/wheelbase,front=W*frontShare-long,rear=W*(1-frontShare)+long,roll=mass*ay*height/track;
 const split=(axle,part)=>[Math.max(0,axle/2+roll*part),Math.max(0,axle/2-roll*part)];
 return [...split(front,front/(front+rear||1)),...split(rear,rear/(front+rear||1))];
}
export const slipRatio=(omega,v,radius,vMin=1.5)=>(omega*radius-v)/Math.max(Math.abs(v),vMin);
// One wheel over one step. omega: its spin (rad/s, forward positive); v: the speed of the road under it along
// the tyre (m/s); drive: torque from the engine (N m, signed); brake: brake torque (N m, never drives the wheel
// backwards, so it can lock it); load and mu: what the tyre has to work with; slipLimit: hold the slip ratio
// inside this (ABS and traction control do exactly that), Infinity for none.
// Solved implicitly for the new spin, because the force answers the spin far faster than 120 Hz.
export function solveWheel({omega=0,v=0,drive=0,brake=0,load=0,mu=1,peak=.12,slide=.8,inertia=1.4,radius=.35,dt=1/120,vMin=1.5,slipLimit=Infinity}){
 const cap=Math.max(0,mu*load),den=Math.max(Math.abs(v),vMin);
 const force=w=>{const k=(w*radius-v)/den;return Math.sign(k)*cap*slipCurve(k/peak,slide);};
 const free=torque=>{
  let lo=omega+dt*(torque-radius*cap)/inertia,hi=omega+dt*(torque+radius*cap)/inertia;
  for(let i=0;i<22;i++){const m=(lo+hi)/2;if(m-omega-dt*(torque-radius*force(m))/inertia>0)hi=m;else lo=m;}
  return (lo+hi)/2;
 };
 let next,locked=false;
 if(brake>0){
  // Which way the wheel turns, or, if it stands still, which way the other torques would start it.
  const turning=Math.abs(omega)>1e-6?Math.sign(omega):Math.sign(drive-radius*force(0));
  if(Math.abs(omega)<=1e-6&&Math.abs(drive-radius*force(0))<=brake){next=0;locked=true;}
  else{next=free(drive-turning*brake);if(next*turning<=0){next=0;locked=true;}}
 }else next=free(drive);
 let kappa=(next*radius-v)/den,limited=false;
 if(Math.abs(kappa)>slipLimit){kappa=Math.sign(kappa)*slipLimit;next=(v+kappa*den)/radius;limited=true;locked=false;}
 return {omega:next,fx:force(next)||0,kappa,locked:locked&&Math.abs(v)>.05,limited};
}
