// Isolated fictional game-physics lab. Rapier compat includes WASM; no remote map or car control.
const RAPIER = (await (typeof window === 'undefined' ?
  import('@dimforge/rapier3d-compat') : import('/vendor/rapier.mjs'))).default;
let initialization;
const fixedHz=120, fixed=1/fixedHz;
const ramp=(x,low,high)=>{
  const t=clamp((x-low)/(high-low),0,1);
  return t*t*(3-2*t);
};
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const num=(v,fallback=0)=>Number.isFinite(v)?v:fallback;
const vec=v=>({x:v.x,y:v.y,z:v.z});
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
function rotate(q,v) { // quaternion times vector times inverse
  const tx=2*(q.y*v.z-q.z*v.y), ty=2*(q.z*v.x-q.x*v.z), tz=2*(q.x*v.y-q.y*v.x);
  return {x:v.x+q.w*tx+q.y*tz-q.z*ty,y:v.y+q.w*ty+q.z*tx-q.x*tz,z:v.z+q.w*tz+q.x*ty-q.y*tx};
}
import {VEHICLE_PRESETS} from './vehicle-presets.js';
import {roadGround} from './road-relief.js';
import {surfaceGrip,solveWheel,loadFactor,sideShare,slideLoss} from './tyre-model.js';
import {DRIVETRAINS,engineTorque,engineBrake,overall,autoGear,manualGear,dragForce,fuelRate,fuelUnit} from './powertrain.js';
export {VEHICLE_PRESETS};
// Metres a traffic body may move in one frame of `dt` seconds and still count as driving (45 m/s and a metre of slack).
export const trafficSweepLimit=dt=>1+45*dt;
const CORNERS=['FL','FR','RL','RR'];
const PARTS=['frontBumper','rearBumper','hood','trunk','leftBody','rightBody','chassis','engine','radiator','transmission','steering','frontBrakes','rearBrakes',...CORNERS.flatMap(c=>['wheel'+c,'tyre'+c,'suspension'+c])];
const healthy=()=>Object.fromEntries(PARTS.map(p=>[p,100]));
const ZONES={
 front:{frontBumper:1.7,hood:1.15,chassis:.52,engine:1.18,radiator:1.45,transmission:.38,steering:.5,frontBrakes:.3,wheelFL:.32,wheelFR:.32,tyreFL:.16,tyreFR:.16,suspensionFL:.45,suspensionFR:.45},
 rear:{rearBumper:1.7,trunk:1.25,chassis:.60,transmission:.8,rearBrakes:.35,wheelRL:.35,wheelRR:.35,tyreRL:.17,tyreRR:.17,suspensionRL:.45,suspensionRR:.45},
 left:{leftBody:1.7,chassis:.66,steering:.45,frontBrakes:.2,rearBrakes:.2,wheelFL:.7,wheelRL:.7,tyreFL:.6,tyreRL:.6,suspensionFL:.75,suspensionRL:.75},
 right:{rightBody:1.7,chassis:.66,steering:.45,frontBrakes:.2,rearBrakes:.2,wheelFR:.7,wheelRR:.7,tyreFR:.6,tyreRR:.6,suspensionFR:.75,suspensionRR:.75},
 underside:{chassis:1.25,transmission:.9,engine:.5,frontBrakes:.35,rearBrakes:.35,...Object.fromEntries(CORNERS.map(c=>['suspension'+c,.55]))}
};
const cosmetic=new Set(['frontBumper','rearBumper','hood','trunk','leftBody','rightBody']);
function zoneFor(point,normal,rotation,collider) {
  if(normal){const n=rotate({x:-rotation.x,y:-rotation.y,z:-rotation.z,w:rotation.w},normal);
    if(Math.abs(n.y)>Math.max(Math.abs(n.x),Math.abs(n.z)))return 'underside';
    if(Math.abs(n.z)>=Math.abs(n.x))return (point?.z??n.z)>=0?'front':'rear';
    return (point?.x??n.x)>=0?'right':'left';}
  if(!point)return 'front';
  return Math.abs(point.z)/collider.halfLength>=Math.abs(point.x)/collider.halfWidth?(point.z>=0?'front':'rear'):(point.x>=0?'right':'left');
}
function checkedObstacles(obstacles) {
  if (!Array.isArray(obstacles)||obstacles.length>4096) throw Error('expected bounded obstacle list');
  return obstacles.map(o=>{
    if(!o||!['x','y','z','width','height','depth'].every(k=>Number.isFinite(o[k]))||
      ['width','height','depth'].some(k=>o[k]<=0||o[k]>2000)||
      ['x','y','z'].some(k=>Math.abs(o[k])>2000)||(o.yaw!==undefined&&!Number.isFinite(o.yaw))) throw Error('invalid obstacle collider');
    return {...o};
  });
}
export async function createVehicleSimulation({spawn={},obstacles=[],groundSize=500,terrain=null,surface='dry',preset='sedan',restore=null,ground=roadGround,fuel:fuelLevel=null}={}) {
  await (initialization??=RAPIER.init());
  if(!Number.isFinite(groundSize)||groundSize<20||groundSize>2000)throw Error('invalid groundSize');
  if(typeof preset!=='string'||!Object.hasOwn(VEHICLE_PRESETS,preset))throw Error('unknown vehicle preset');
  const spec=VEHICLE_PRESETS[preset],mass=spec.massKg,cog=spec.cog,drv=DRIVETRAINS[preset];
  // The engine's share for each wheel, and how far the clutch lets the revs rise to pull away.
  const share=(m=>{const on=m.map(w=>drv.layout==='awd'||(drv.layout==='fwd')===w.front?1:0),n=on.reduce((a,b)=>a+b,0);return on.map(v=>v/n);})(spec.mounts);
  const launchRpm=drv.electric?0:Math.min(1650,Math.max(500,drv.peak*.75-drv.idle)),idleRpm=drv.electric?0:drv.idle;
  const startFuel=()=>drv.tank*clamp(num(fuelLevel,drv.start),0,1);
  const {mounts,rest,dimensions,collider}=spec,radius=dimensions.wheelRadius;
  const safeRestore=restore&&restore.preset===preset&&restore.position&&restore.rotation&&['x','y','z'].every(k=>Number.isFinite(restore.position[k]))&&['x','y','z','w'].every(k=>Number.isFinite(restore.rotation[k]))?restore:null;
  const safeSpawn=safeRestore?{...safeRestore.position,heading:Math.atan2(2*(safeRestore.rotation.w*safeRestore.rotation.y+safeRestore.rotation.x*safeRestore.rotation.z),1-2*(safeRestore.rotation.x**2+safeRestore.rotation.y**2))}:spawn&&typeof spawn==='object'?spawn:{};
  const starting={x:clamp(num(safeSpawn.x),-groundSize/2+2,groundSize/2-2),y:clamp(num(safeSpawn.y,spec.native?1.2:dimensions.restY),.45,50),z:clamp(num(safeSpawn.z),-groundSize/2+2,groundSize/2-2),heading:num(safeSpawn.heading)%(2*Math.PI)};
  if(terrain)starting.y=safeRestore?safeRestore.position.y:starting.y+terrain.height(starting.x,starting.z)+.08;
  const boxes=checkedObstacles(obstacles);
  if(terrain)for(const b of boxes){
    // Extend walls down through sloping ground. Perimeter walls span the entire elevation range.
    const edge=Math.max(b.width,b.depth)>=terrain.half;
    const centre=terrain.height(b.x,b.z),pad=.1*Math.hypot(b.width,b.depth);
    const lo=edge?terrain.min:centre-pad,hi=edge?terrain.max:centre+pad;
    b.y+=(lo+hi)/2;b.height+=hi-lo;
  }
  const initialSurface=surface==='wet'?'wet':surface==='dry'?'dry':safeRestore?.surface==='wet'?'wet':'dry';
  let world,chassis,chassisCollider,car,acc=0,steering=0,ticks=0,disposed=false;let renderPrevious,renderCurrent;let bikeLean=0,bikeTargetLean=0;
  let parts=healthy(),impactCount=0,lastImpact=null,impactEvents=[],activeContacts=new Set(),lastHit=new Map(),wheelGrounds=mounts.map(()=>null),wheelLift=mounts.map(()=>0);
  function isBroken(){return parts.engine<=15||parts.radiator<=12||parts.transmission<=10||parts.chassis<=12||mounts.filter(m=>parts['wheel'+m.corner]<10).length>=Math.max(1,mounts.length-1);}
  function recordImpact(zone,speedLoss,impulseNs,severity,weights){
    const scaled=clamp(severity/spec.durability,0,100);if(scaled<.5)return;
    if(spec.bike){
      // Two actual wheels: a side impact on either side affects the same axle, not phantom wheels.
      const actual={};for(const [part,weight] of Object.entries(weights)){
        const mapped=part.replace(/^(wheel|tyre|suspension)FR$/,(m,prefix)=>prefix+'FL').replace(/^(wheel|tyre|suspension)RR$/,(m,prefix)=>prefix+'RL');
        actual[mapped]=Math.max(actual[mapped]??0,weight);
      }weights=actual;
    }
    const changes={};
    for(const [part,weight] of Object.entries(weights)){
      if(!Object.hasOwn(parts,part))continue;
      if(scaled<12&&!cosmetic.has(part))continue;
      const loss=Math.min(parts[part],scaled*weight);if(loss<=0)continue;
      parts[part]=Math.max(0,parts[part]-loss);changes[part]=loss;
    }
    if(!Object.keys(changes).length)return;
    impactCount++;lastImpact={tick:ticks+1,zone,speedLoss,impulseNs,severity:scaled,parts:changes};
    impactEvents.push(lastImpact);if(impactEvents.length>16)impactEvents.shift();
  }
  function damageFromContacts(before,after){
    const seen=new Set();
    const delta=Math.hypot(before.x-after.x,before.y-after.y,before.z-after.z);
    world.contactPairsWith(chassisCollider,other=>{
      if(driverColliders.has(other.handle))return;
      let strongest=0,point=null,impulse=0,normal=null,found=false;
      world.contactPair(chassisCollider,other,(m,flipped)=>{
        if(m.numSolverContacts()>0)found=true;
        for(let j=0;j<m.numContacts();j++){
          const f=Math.max(0,num(m.contactImpulse(j)));impulse+=f;
          if(f>strongest){strongest=f;point=flipped?m.localContactPoint2(j):m.localContactPoint1(j);normal=vec(m.normal());}
        }
      });
      if(!found)return;seen.add(other.handle);
      const closing=normal?Math.abs(dot(before,normal)):0;
      const speedLoss=Math.min(closing,Math.max(delta,impulse/mass));
      if(speedLoss<.65||impulse/mass<.35)return;
      const edge=!activeContacts.has(other.handle),previous=lastHit.get(other.handle)??-9999;
      if(!edge&&ticks-previous<fixedHz*.5)return;
      if(!edge&&speedLoss<2.2)return;
      const zone=zoneFor(point,normal,chassis.rotation(),collider),severity=100*Math.pow(clamp((speedLoss-.4)/17.5,0,1),1.35);
      recordImpact(zone,speedLoss,impulse,severity,ZONES[zone]);lastHit.set(other.handle,ticks);
    });
    activeContacts=seen;
    // Separate raycast-wheel curb impacts: actual new wheel/obstacle contact and spring-force spike.
    for(let i=0;i<mounts.length;i++){
      const ground=car.wheelGroundObject(i),handle=ground?.handle??null,prev=wheelGrounds[i];wheelGrounds[i]=handle;
      if(handle===null||handle===prev||!ground||ground.translation().y<=0)continue;
      const load=num(car.wheelSuspensionForce(i)),speed=Math.hypot(before.x,before.z);
      const shock=Math.max(0,load-mass*9.81/mounts.length);
      if(speed<2||shock<2500)continue;
      const key='wheel:'+i+':'+handle;
      if(ticks-(lastHit.get(key)??-9999)<fixedHz*.75)continue;
      const c=mounts[i].corner,severity=clamp(shock/1100+speed*.7,0,38);
      const weights={['wheel'+c]:.6,['tyre'+c]:.8,['suspension'+c]:1.25,chassis:.14};
      if(mounts[i].front)weights.steering=.25;
      // A light curb can scuff the matching side; only harder impacts degrade mechanics.
      weights[mounts[i].x>0?'rightBody':'leftBody']=.25;
      recordImpact('wheel'+c,shock*fixed/mass,shock*fixed,severity,weights);lastHit.set(key,ticks);
    }
  }
  let brakePressure=0;
  let road=initialSurface, throttleActual=0, gear=1, rpm=idleRpm, torque=0, regenActive=false, shiftTicks=0, lastSteps=0, droppedTimeSeconds=0;
  // Each wheel's own spin and turned angle (Rapier's wheels only ever roll), the tank, and what the aids did last tick.
  let omega=mounts.map(()=>0),angle=mounts.map(()=>0),kappa=mounts.map(()=>0),wheelState=mounts.map(()=>({kind:'asphalt',locked:false})),fuel=startFuel(),manual=false,pendingShift=0,aid={abs:false,tc:false,hold:false,handbrake:false,absOn:true,tcOn:true};
  let wheelTelem=mounts.map(()=>({loadN:0,slipAngleRad:0,rollingSlipEstimate:0,wheelForwardImpulseNs:0,wheelSideImpulseNs:0}));
  function captureRenderPose(tick=ticks){const q=chassis.rotation(),p=chassis.translation();return {tick,position:vec(p),rotation:{x:q.x,y:q.y,z:q.z,w:q.w},leanAngleRad:spec.bike?bikeLean:0,wheels:mounts.map((m,i)=>({rotation:angle[i],steering:num(car.wheelSteering(i)),suspensionLength:clamp(num(car.wheelSuspensionLength(i),rest),0,rest+.19),contact:car.wheelIsInContact(i)}))};}
  function getRenderPoses(){assertLive();return {previous:renderPrevious,current:renderCurrent,alpha:clamp(acc/fixed,0,1),fixedHz};}
  // Collision group 1 is world/traffic, 2 is the local chassis and 4 is remote drivers.
  // Remote cars must never react to this client's unsynchronised street population.
  const drivers=new Map(),driverColliders=new Set();
  function syncDrivers(players){
    const seen=new Set(),pos=chassis.translation();
    for(const v of players??[]){
      if(!v.solid||!Object.hasOwn(VEHICLE_PRESETS,v.preset)||seen.has(v.id)||
        ![v.x,v.y,v.z,v.qx,v.qy,v.qz,v.qw,v.vx,v.vz].every(Number.isFinite)||
        Math.hypot(v.x-pos.x,v.z-pos.z)>60)continue;
      seen.add(v.id);
      let entry=drivers.get(v.id);
      const q={x:v.qx,y:v.qy,z:v.qz,w:v.qw};
      if(!entry){
        const {massKg,dimensions:d,collider:c}=VEHICLE_PRESETS[v.preset];
        const body=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(v.x,v.y,v.z).setRotation(q).setGravityScale(0)
          .enabledTranslations(true,false,true).lockRotations().setCanSleep(false).setCcdEnabled(true));
        const shape=world.createCollider(RAPIER.ColliderDesc.cuboid(d.width/2,c.halfHeight,d.length/2)
          .setCollisionGroups(0x00040002).setMass(massKg).setFriction(.36).setRestitution(.08),body);
        entry={body,handle:shape.handle,freeUntil:0};
        driverColliders.add(shape.handle);drivers.set(v.id,entry);
      }
      const {body}=entry;
      // Keep the solver's post-impact motion for a few ticks. Replaying the
      // same incoming velocity on every render would multiply the impulse.
      const velocity=body.linvel();
      const incoming=entry.command&&
        entry.command.x*(pos.x-v.x)+entry.command.z*(pos.z-v.z)>1.5*Math.hypot(pos.x-v.x,pos.z-v.z);
      if(incoming&&Math.hypot(velocity.x-entry.command.x,velocity.z-entry.command.z)>1.25){
        entry.freeUntil=ticks+fixedHz*.15;
        entry.command=null;
      }
      if(ticks<entry.freeUntil)continue;
      entry.command={x:v.vx,z:v.vz};
      body.setRotation(q,true);
      body.setTranslation({x:v.x,y:v.y,z:v.z},true);
      body.setLinvel({x:clamp(v.vx,-84,84),y:0,z:clamp(v.vz,-84,84)},true);
    }
    for(const [id,entry] of drivers)if(!seen.has(id)){
      driverColliders.delete(entry.handle);world.removeRigidBody(entry.body);drivers.delete(id);
    }
  }

  // The local solver may have already delivered the impulse. Add only missing
  // outward velocity, and account for damage once, on the server confirmation.
  function applyPlayerImpact({nx,nz,target,dv}){
    assertLive();
    if(![nx,nz,target,dv].every(Number.isFinite)||Math.abs(Math.hypot(nx,nz)-1)>.001||dv<=0||dv>24.001)return;
    const v=chassis.linvel();
    const correction=clamp(target-(nx*v.x+nz*v.z),0,dv);
    chassis.applyImpulse({x:mass*nx*correction,y:0,z:mass*nz*correction},true);
    const q=chassis.rotation(),normal={x:-nx,y:0,z:-nz};
    const local=rotate({x:-q.x,y:-q.y,z:-q.z,w:q.w},normal);
    const zone=zoneFor(local,normal,q,collider);
    recordImpact(zone,dv,dv*mass,100*Math.pow(clamp((dv-.4)/17.5,0,1),1.35),ZONES[zone]);
  }
  const trafficBodies=new Map();
  // reach: how far a body may be swept this frame. Traffic drives on while this world stands still (the player on
  // foot, a long hitch); a body further than that from its vehicle is put there, not dragged through what lies between.
  function prepareTraffic(input,steps,reach=Infinity){
    if(!Array.isArray(input))return [];
    const targets=[];
    const seen=new Set();
    for(const v of input.slice(0,24)){
      if(!v||typeof v.id!=='string'||seen.has(v.id)||!['x','z','heading','length','width','height'].every(k=>Number.isFinite(v[k]))||
         Math.abs(v.x)>groundSize/2||Math.abs(v.z)>groundSize/2||v.length<2||v.length>6||v.width<.5||v.width>2.5||v.height<1||v.height>3)continue;
      seen.add(v.id);
      const q=terrain?.rotation(v.x,v.z,v.heading)??{x:0,y:Math.sin(v.heading/2),z:0,w:Math.cos(v.heading/2)},target={x:v.x,y:v.height/2+.05+(terrain?.height(v.x,v.z)??0),z:v.z};
      let body=trafficBodies.get(v.id);
      if(!body){
        // Traffic initializes at its existing route pose; the centered player spawn is kept clear.
        body=world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(target.x,target.y,target.z).setRotation(q));
        world.createCollider(RAPIER.ColliderDesc.cuboid(v.width/2,v.height/2,v.length/2).setCollisionGroups(0x0001ffff).setFriction(.75).setRestitution(.03),body);
        trafficBodies.set(v.id,body);
      }
      const from=vec(body.translation()),r=body.rotation(),yaw=2*Math.atan2(r.y,r.w);
      const dyaw=Math.atan2(Math.sin(v.heading-yaw),Math.cos(v.heading-yaw));
      if(Math.hypot(target.x-from.x,target.y-from.y,target.z-from.z)>reach){body.setTranslation(target,true);body.setRotation(q,true);continue;}
      targets.push({body,from,target,yaw,dyaw,steps});
    }
    for(const [id,body] of trafficBodies)if(!seen.has(id)){world.removeRigidBody(body);trafficBodies.delete(id);}
    return targets;
  }
  function moveTraffic(targets,step){
    for(const {body,from,target,yaw,dyaw,steps} of targets){
      const a=clamp(step/Math.max(1,steps),0,1),heading=yaw+a*dyaw;
      body.setNextKinematicTranslation({x:from.x+(target.x-from.x)*a,y:from.y+(target.y-from.y)*a,z:from.z+(target.z-from.z)*a});
      body.setNextKinematicRotation(terrain?.rotation(target.x,target.z,heading)??{x:0,y:Math.sin(heading/2),z:0,w:Math.cos(heading/2)});
    }
  }
  function build(){
    trafficBodies.clear();drivers.clear();driverColliders.clear();
    world=new RAPIER.World({x:0,y:-9.81,z:0}); world.timestep=fixed;
    if(terrain)world.createCollider(RAPIER.ColliderDesc.trimesh(terrain.vertices,terrain.indices).setCollisionGroups(0x0001ffff).setFriction(.9));
    else world.createCollider(RAPIER.ColliderDesc.cuboid(groundSize/2,.5,groundSize/2).setTranslation(0,-.5,0).setCollisionGroups(0x0001ffff).setFriction(.9));
    for(const b of boxes)world.createCollider(RAPIER.ColliderDesc.cuboid(b.width/2,b.height/2,b.depth/2)
        .setTranslation(b.x,b.y,b.z).setRotation({x:0,y:Math.sin((b.yaw??0)/2),z:0,w:Math.cos((b.yaw??0)/2)}).setCollisionGroups(0x0001ffff).setFriction(.8).setRestitution(.05));
    const q=safeRestore?{...safeRestore.rotation}:terrain?.rotation(starting.x,starting.z,starting.heading)??{x:0,y:Math.sin(starting.heading/2),z:0,w:Math.cos(starting.heading/2)};
    chassis=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(starting.x,starting.y,starting.z)
      .setRotation(q).setLinearDamping(0).setAngularDamping(.95).setCanSleep(false).setCcdEnabled(true));
    if(spec.stabilized&&!spec.bike&&!terrain)chassis.setEnabledRotations(false,true,false,true); // upright assist for other tall/narrow rigs
        chassisCollider=world.createCollider(RAPIER.ColliderDesc.cuboid(collider.halfWidth,collider.halfHeight,collider.halfLength).setCollisionGroups(0x0002ffff).setMassProperties(mass,cog,spec.inertia,{x:0,y:0,z:0,w:1}).setFriction(.65).setRestitution(.04),chassis);
    car=world.createVehicleController(chassis);
    car.indexUpAxis=1;car.setIndexForwardAxis=2;
    for(const m of mounts)car.addWheel(m,{x:0,y:-1,z:0},{x:-1,y:0,z:0},rest,radius);
    for(let i=0;i<mounts.length;i++){
      car.setWheelSuspensionStiffness(i,spec.spring[mounts[i].front?0:1]);
      car.setWheelSuspensionCompression(i,spec.compression[mounts[i].front?0:1]);
      car.setWheelSuspensionRelaxation(i,spec.relaxation[mounts[i].front?0:1]);
      car.setWheelMaxSuspensionTravel(i,.19);
      car.setWheelMaxSuspensionForce(i,spec.native?12000:Math.max(1800,mass*9.81/mounts.length*4));
      car.setWheelFrictionSlip(i,2.5);
      car.setWheelSideFrictionStiffness(i,.95);
    }
    parts=healthy();impactCount=0;lastImpact=null;impactEvents=[];activeContacts=new Set();lastHit=new Map();wheelGrounds=mounts.map(()=>null);wheelLift=mounts.map(()=>0);
    acc=0;steering=0;ticks=0;brakePressure=0;road=initialSurface;throttleActual=0;gear=1;rpm=idleRpm;torque=0;omega=mounts.map(()=>0);angle=mounts.map(()=>0);kappa=mounts.map(()=>0);wheelState=mounts.map(()=>({kind:'asphalt',locked:false}));fuel=startFuel();manual=false;pendingShift=0;aid={abs:false,tc:false,hold:false,handbrake:false,absOn:true,tcOn:true};regenActive=false;bikeLean=0;bikeTargetLean=0;shiftTicks=0;lastSteps=0;droppedTimeSeconds=0;
    wheelTelem=mounts.map(()=>({loadN:0,slipAngleRad:0,rollingSlipEstimate:0,wheelForwardImpulseNs:0,wheelSideImpulseNs:0}));
    world.step(); // populate broad phase
    renderCurrent=captureRenderPose();renderPrevious=renderCurrent;
  }
  function destroy(){if(world){world.removeVehicleController(car);world.free();world=null;}}
  function assertLive(){if(disposed)throw Error('simulation disposed');}
  function updateBikeBalance(speed,steer,surface){
    if(!spec.bike)return;
    const q=chassis.rotation(),forward=rotate(q,{x:0,y:0,z:1}),right=rotate(q,{x:1,y:0,z:0}),up=rotate(q,{x:0,y:1,z:0});
    bikeLean=Math.atan2(-right.y,up.y);
    const pitch=Math.asin(clamp(forward.y,-1,1));
    // Fictional balancing assist: progressively lean into the requested turn at speed,
    // keep low-speed bikes upright, and limit wet-road lean.
    const lowSpeedBlend=clamp((speed-1.0)/4,0,1),leanCap=surface==='wet'?.40:.58;
    const target=clamp(Math.atan(speed*speed*Math.tan(steer)/(dimensions.wheelbase*9.81)),-leanCap,leanCap)*lowSpeedBlend;
    bikeTargetLean+=clamp(target-bikeTargetLean,-1.8*fixed,1.8*fixed);
    const angular=vec(chassis.angvel());
    const rollTorque=clamp(-1500*(bikeTargetLean-bikeLean)-240*dot(angular,forward),-1000,1000);
    const pitchTorque=clamp(1100*pitch-200*dot(angular,right),-650,650);
    chassis.applyTorqueImpulse({x:(forward.x*rollTorque+right.x*pitchTorque)*fixed,y:(forward.y*rollTorque+right.y*pitchTorque)*fixed,z:(forward.z*rollTorque+right.z*pitchTorque)*fixed},true);
  }
  function getSnapshot(){
    assertLive();
    const p=vec(chassis.translation()),q=chassis.rotation(),v=vec(chassis.linvel());
    const forward=rotate(q,{x:0,y:0,z:1});
    return {position:p,rotation:{x:q.x,y:q.y,z:q.z,w:q.w},velocity:v,
      speedMps:Math.hypot(v.x,v.z),forwardSpeedMps:v.x*forward.x+v.y*forward.y+v.z*forward.z,
      wheels:mounts.map((m,i)=>{
        const length=num(car.wheelSuspensionLength(i),rest);
        const rel=rotate(q,{x:m.x,y:m.y-clamp(length,0,rest+.19),z:m.z});
        return {corner:m.corner,front:m.front,radius,position:{x:p.x+rel.x,y:p.y+rel.y,z:p.z+rel.z},steering:num(car.wheelSteering(i)),
          rotation:angle[i],suspensionLength:length,contact:car.wheelIsInContact(i),...wheelTelem[i],spinRadS:omega[i],surface:wheelState[i].kind,locked:wheelState[i].locked};
      }),fixedHz,ticks,handling:{brakePressure,steering,handbrake:aid.handbrake,abs:aid.abs,tc:aid.tc,hold:aid.hold,aids:{abs:aid.absOn,tc:aid.tcOn},rearSlipRad:mounts.length===2?wheelTelem[1].slipAngleRad:
        (wheelTelem.at(-1).slipAngleRad+wheelTelem.at(-2).slipAngleRad)/2},surface:road,frame:{steps:lastSteps,accumulatorSeconds:acc,droppedTimeSeconds},
      engine:{gear,rpm,estimatedTorqueNm:torque,powertrain:spec.electric?'electric':'combustion',singleSpeed:!!spec.electric,regenActive,redline:drv.redline,idle:idleRpm,gears:drv.electric?1:drv.gears.length,manual,layout:drv.layout,
        fuel:{level:fuel/drv.tank,amount:fuel,capacity:drv.tank,unit:fuelUnit(drv),empty:fuel<=0}},chassis:{massKg:mass,centerOfMassLocal:{...cog},inertiaKgM2:{...spec.inertia},collider:{...collider},stabilized:!!spec.stabilized},preset,dimensions:{...dimensions},motorcycle:spec.bike?{leanAngleRad:bikeLean,targetLeanRad:bikeTargetLean,balanceAssist:true,rearDrive:true}:null,
      damage:{parts:{...parts},condition:Object.values(parts).reduce((a,b)=>a+b,0)/PARTS.length,breakdown:isBroken(),smoke:parts.engine<45||parts.radiator<40,impactCount,lastImpact:lastImpact?{...lastImpact,parts:{...lastImpact.parts}}:null,events:impactEvents.map(e=>({...e,parts:{...e.parts}}))}};
  }
  function step(dtSeconds,input={}){
    assertLive();
    const elapsed=Math.max(0,num(dtSeconds)),dt=clamp(elapsed,0,.1);droppedTimeSeconds=Math.min(Number.MAX_SAFE_INTEGER,droppedTimeSeconds+Math.max(0,elapsed-dt)+Math.max(0,acc+dt-.1));acc=Math.min(acc+dt,.1);lastSteps=0;
    const ctrl=input&&typeof input==='object'?input:{};
    const throttle=clamp(num(ctrl.throttle),-1,1),turn=clamp(num(ctrl.steer),-1,1),brake=ctrl.brake===true;
    if(ctrl.surface==='wet'||ctrl.surface==='dry')road=ctrl.surface;
    if(typeof ctrl.manual==='boolean')manual=ctrl.manual&&!drv.electric;
    if(ctrl.shift===1||ctrl.shift===-1)pendingShift=ctrl.shift;
    if(drivers.size||ctrl.remotePlayers?.length)syncDrivers(ctrl.remotePlayers);
    const trafficTargets=prepareTraffic(ctrl.trafficVehicles,Math.floor((acc+1e-10)/fixed),trafficSweepLimit(dt));
    while(acc+1e-10>=fixed){
      moveTraffic(trafficTargets,lastSteps+1);
      const velocity=vec(chassis.linvel()),speed=Math.hypot(velocity.x,velocity.z);
      let steerLimit=(spec.steerLimit??(preset==='bus'?.38:.52))/(1+speed*.045);
      if(spec.bike)steerLimit=Math.min(steerLimit,Math.atan(dimensions.wheelbase*9.81*(road==='wet'?.50:.84)/Math.max(.1,speed*speed)));
      const target=turn*steerLimit*(.20+.80*parts.steering/100);
      // A short tap nudges the rack. Unwinding and countersteering are quicker.
      const winding=target*steering>=0&&Math.abs(target)>Math.abs(steering);
      const rate=spec.bike?2.8:winding?1.9/(1+speed*.036)*clamp(Math.sqrt(1400/mass),.72,1.12):2.35;
      steering+=clamp(target-steering,-rate*fixed,rate*fixed);
      updateBikeBalance(speed,steering,road);
      const forward=rotate(chassis.rotation(),{x:0,y:0,z:1});
      const signed=velocity.x*forward.x+velocity.y*forward.y+velocity.z*forward.z;
      const opposing=throttle*signed<0&&Math.abs(signed)>.7;
      brakePressure+=clamp(Number(brake||opposing)-brakePressure,-16*fixed,12*fixed);
      // Estimate lateral demand from steering curvature. Bleed off rear grip
      // under heavy cornering, recovering progressively as the driver unwinds.
      const lateral=dot(velocity,rotate(chassis.rotation(),{x:1,y:0,z:0}));
      const slip=Math.atan2(lateral,Math.max(1,Math.abs(signed)));
      const demand=signed*signed*Math.abs(Math.tan(steering))/dimensions.wheelbase;
      const loosen=dimensions.wheelCount===4 && preset!=='bus' ?
        ramp(signed,road==='wet'?6:9,road==='wet'?11:15)*ramp(demand,8,17)*
        ramp(Math.abs(steering)/steerLimit,.46,.93)*(1-ramp(Math.abs(slip),.12,.32)):0;
      const isReverse=throttle<0&&!opposing;
      if(isReverse)gear=-1;
      else if(gear<1&&!opposing&&throttle>0)gear=1;
      // The engine turns with the driven wheels, not with the road: wheelspin raises the revs.
      let spin=0;for(let i=0;i<mounts.length;i++)spin+=omega[i]*share[i];
      const reduction=()=>drv.electric?spec.motorReduction:overall(drv,gear);
      const coupledRpm=()=>Math.abs(spin)*reduction()*60/(2*Math.PI);
      if(drv.electric)shiftTicks=0;
      else if(shiftTicks>0)shiftTicks--;
      else if(gear>0&&!opposing){
        const now=coupledRpm(),want=manual?(pendingShift?manualGear(drv,gear,pendingShift,now):gear):
          throttle>.05||now<drv.idle*1.6?autoGear(drv,gear,now,Math.max(0,throttle)):gear;
        if(want!==gear){gear=want;shiftTicks=throttle>.05?fixedHz/6:fixedHz/20;}
      }
      pendingShift=0;
      const dead=isBroken()||fuel<=0,coupled=coupledRpm();
      rpm=dead?0:drv.electric?clamp(coupled,0,drv.redline):clamp(Math.max(drv.idle,coupled,drv.idle+Math.abs(throttleActual)*launchRpm),drv.idle,drv.redline);
      throttleActual+=clamp((brake||opposing?0:throttle)-throttleActual,-7*fixed,(spec.electric?14:5)*fixed);
      if(brake||opposing)throttleActual=0;
      const powerCondition=Math.min(parts.engine,parts.transmission,parts.radiator*.95+5)/100;
      // The limiter cuts the fuel as the wheels, not the clutch, take the engine to its redline.
      const torqueAvailable=drv.electric?spec.motorTorque*clamp(1-(rpm-6200)/10000,.42,1)*clamp((drv.redline-coupled)/400,0,1):
        engineTorque(drv,Math.min(rpm,drv.redline-1))*clamp((drv.redline-coupled)/200,0,1);
      // A throttle plate passes most of its air early in its travel; a motor's controller is linear.
      torque=dead?0:torqueAvailable*(drv.electric?Math.abs(throttleActual):Math.pow(Math.abs(throttleActual),.7))*powerCondition;
      regenActive=!!spec.electric&&!dead&&speed>.6&&(brake||opposing||!throttle);
      const direction=Math.sign(throttleActual);
      const maxSpeed=spec.maxSpeed??(({bus:22,tempo:19,rickshaw:17,motorcycle:36})[preset]??48);
      const reverseLimit=spec.bike?3.4:Math.min(12,maxSpeed*.35);
      // Forwards the car tops out where drag meets the engine, or at the limiter; only reverse is governed.
      const governor=direction<0?clamp(1-Math.abs(signed)/reverseLimit,0,1):1;
      let wheelTorque=direction*torque*reduction()*drv.efficiency*governor*(shiftTicks>0?.42:1)*(spec.bike&&direction<0?.45:1);
      // A closed throttle in gear: the engine holds the driven wheels back until the clutch lets go near idle.
      if(!dead&&!drv.electric&&!direction&&shiftTicks===0&&coupled>drv.idle*1.15)wheelTorque-=Math.sign(spin)*engineBrake(drv,rpm)*reduction();
      const handbrake=ctrl.handbrake===true,absOn=ctrl.abs!==false,tcOn=ctrl.tc!==false;
      // Hill hold: standing with no throttle the brakes stay on, and on a slope they stay on until the engine
      // is pulling harder than the hill, so the car never rolls back on the way off.
      const way=Math.sign(throttle),pull=Math.abs(wheelTorque)/radius,slopeForce=mass*9.81*forward.y;
      const hold=speed<.35&&!opposing&&(!throttle||(signed*way<.3&&pull<way*slopeForce));
      aid={abs:false,tc:false,hold,handbrake,absOn,tcOn};
      // The brakes only ever answer a speed, a tick late; the tyres' static grip is what stands against the slope itself.
      if(hold&&mounts.every((_,i)=>car.wheelIsInContact(i))){const l=Math.hypot(forward.x,forward.z)||1;chassis.applyImpulse({x:forward.x/l*slopeForce*fixed,y:0,z:forward.z/l*slopeForce*fixed},true);}
      const drag=Math.hypot(velocity.x,velocity.y,velocity.z);
      if(drag>.05){const f=dragForce(drv,drag)*fixed/drag;chassis.applyImpulse({x:-velocity.x*f,y:-velocity.y*f,z:-velocity.z*f},true);}
      const restLoad=mass*9.81/mounts.length,braking=brakePressure>.02;let regenWatts=0;
      const bodyTurn=chassis.rotation(),bodyAt=chassis.translation();
      for(let i=0;i<mounts.length;i++){
        const front=mounts[i].front;
        const grounded=car.wheelIsInContact(i);
        const normal=grounded?Math.max(0,num(car.wheelSuspensionForce(i))):0;
        // Ackermann geometry: inside front wheel steers more than outside.
        const wb=dimensions.wheelbase,turnRadius=wb/Math.max(1e-9,Math.tan(Math.abs(steering)));
        const inside=steering>0?mounts[i].x>0:mounts[i].x<0;
        const steer=front&&Math.abs(steering)>1e-6?Math.sign(steering)*Math.atan(wb/(turnRadius+(mounts[i].x===0?0:inside?-spec.halfTrack:spec.halfTrack))):0;
        const corner=mounts[i].corner,suspHealth=parts['suspension'+corner]/100,tyreHealth=parts['tyre'+corner]/100,wheelHealth=parts['wheel'+corner]/100;
        const gripHealth=(.25+.75*tyreHealth)*(.35+.65*wheelHealth);
        car.setWheelSuspensionStiffness(i,spec.spring[front?0:1]*(.42+.58*suspHealth));
        car.setWheelSuspensionCompression(i,spec.compression[front?0:1]*(.4+.6*suspHealth));
        car.setWheelSuspensionRelaxation(i,spec.relaxation[front?0:1]*(.4+.6*suspHealth));
        // Road relief and standing water (road-relief.js): a pothole lowers the ground under this one wheel,
        // which is the same as raising the point its suspension hangs from; a puddle takes some of its grip.
        const at=rotate(bodyTurn,mounts[i]),wx=bodyAt.x+at.x,wz=bodyAt.z+at.z;
        let puddle=1,depth=0,kind='asphalt';
        if(ground){
          const lift=clamp(num(ground.height(wx,wz)),-.12,.12);
          const rise=lift-wheelLift[i];
          if(rise){wheelLift[i]=lift;car.setWheelChassisConnectionPointCs(i,{x:mounts[i].x,y:mounts[i].y-lift,z:mounts[i].z});}
          // A wheel climbing an edge at speed knocks the body upwards; the wheels here have no mass of their own to do it.
          if(rise>0&&grounded)chassis.applyImpulseAtPoint({x:0,y:Math.min(2.2,rise/fixed*.35)*mass/4*(spec.bike?.4:1),z:0},{x:wx,y:bodyAt.y+at.y,z:wz},true);
          // With the depth known the tyre model works out the aquaplaning; without it the ground's own figure stands.
          depth=typeof ground.water==='function'?Math.max(0,num(ground.water(wx,wz))):0;
          puddle=clamp(num(ground.grip(wx,wz,depth>0?0:speed),1),.2,1);
          if(typeof ground.surface==='function')kind=ground.surface(wx,wz)??'asphalt';
        }
        const g=surfaceGrip(kind,road==='wet',depth,speed),tyreCompound=(spec.traction??1)*puddle,sens=loadFactor(normal,restLoad);
        const slipPenalty=1/(1+Math.abs(wheelTelem[i].slipAngleRad)*.65);
        const mu=g.mu*gripHealth*tyreCompound*sens,cap=normal*mu;
        // The road's speed under this tyre, along the way it points.
        const moving=chassis.velocityAtPoint({x:wx,y:bodyAt.y+at.y,z:wz}),vLong=dot(moving,rotate(bodyTurn,{x:Math.sin(steer),y:0,z:Math.cos(steer)}));
        const brakeHealth=parts[front?'frontBrakes':'rearBrakes']/100;
        const brakeForce=(spec.bike?(front?145:53):(front?105:85))*60*spec.brake*(spec.native?1:Math.max(.4,mass/1320))*(.15+.85*brakeHealth);
        const hand=handbrake&&!front,regen=regenActive?(front?5:7)*60*spec.regen:0;
        regenWatts+=regen*Math.abs(vLong);
        // Rolling resistance, and a bent wheel that drags, so the car pulls towards its damaged corner.
        const rolling=normal*(drv.crr+.2*(1-wheelHealth));
        const stop=(brakePressure*brakeForce+(hand?brakeForce*1.5:0)+regen+rolling)*radius;
        const driven=wheelTorque*share[i]*(braking?1:slipPenalty);
        // ABS and traction control hold the slip at the top of the curve. The handbrake is the driver's own.
        // Traction control asks for less slip the harder the wheel is steered, to leave the tyre something to turn with.
        const limit=hand?Infinity:braking&&absOn&&Math.abs(vLong)>1.2?g.peak:!braking&&tcOn&&direction&&share[i]?g.peak*(1.15-.75*Math.min(1,Math.abs(steering)/steerLimit)):Infinity;
        const w=solveWheel({omega:omega[i],v:vLong,drive:driven,brake:stop,load:normal,mu,peak:g.peak,slide:g.slide,inertia:drv.inertia*(share[i]?1:.6),radius,dt:fixed,slipLimit:limit});
        if(w.limited){if(braking)aid.abs=true;else aid.tc=true;}
        const rearLoss=front?0:loosen;
        // Below a crawl the slip ratio means nothing; Rapier's own brake takes the wheel to rest and holds it.
        const parked=hold||(Math.abs(vLong)<1.2&&(braking||hand));
        let pushed=0;
        if(parked){
          const stopImpulse=Math.min(brakeForce*fixed,cap*fixed*(front?1.22:1.08));
          omega[i]=hand?0:vLong/radius;kappa[i]=0;wheelState[i]={kind:g.kind,locked:false};
          car.setWheelEngineForce(i,0);car.setWheelBrake(i,Math.max(brakePressure,hold||hand?1:0)*stopImpulse);
        }else{
          omega[i]=w.omega;kappa[i]=w.kappa;wheelState[i]={kind:g.kind,locked:w.locked};pushed=w.fx;
          car.setWheelEngineForce(i,pushed);car.setWheelBrake(i,0);
        }
        angle[i]+=omega[i]*fixed;
        // The friction ellipse: grip spent along the tyre is not there across it, and a sliding or locked tyre
        // has less of both. Never set below what the forward force itself needs, or Rapier would trim that too.
        const used=cap>1?Math.abs(pushed)/cap:0,lock=w.locked&&!parked?.55:1;
        const across=g.lat*gripHealth*tyreCompound*sens*(1-.68*rearLoss)*sideShare(used)*slideLoss(wheelTelem[i].slipAngleRad/g.angle,g.slide)*lock;
        car.setWheelFrictionSlip(i,Math.max(across,normal>1?.55*Math.abs(pushed)/normal:0));
        car.setWheelSideFrictionStiffness(i,g.side*gripHealth*tyreCompound*(1-.88*rearLoss)*(lock<1?.5:1));
        car.setWheelSteering(i,steer);
      }
      fuel=clamp(fuel-fuelRate(drv,{torque,rpm,regenWatts})*fixed,0,drv.tank);
      car.updateVehicle(fixed,(RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC|RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC));world.step();
      damageFromContacts(velocity,chassis.linvel());
      if(spec.bike){const q=chassis.rotation();bikeLean=Math.atan2(-rotate(q,{x:1,y:0,z:0}).y,rotate(q,{x:0,y:1,z:0}).y);}
      if(isBroken()){torque=0;rpm=0;regenActive=false;}
      const q=chassis.rotation(),p=chassis.translation();
      wheelTelem=mounts.map((m,i)=>{
        const steer=num(car.wheelSteering(i)),contact=car.wheelIsInContact(i);
        const pos=rotate(q,{x:m.x,y:m.y-num(car.wheelSuspensionLength(i),rest),z:m.z});
        const at=chassis.velocityAtPoint({x:p.x+pos.x,y:p.y+pos.y,z:p.z+pos.z});
        const rolling=dot(at,rotate(q,{x:Math.sin(steer),y:0,z:Math.cos(steer)}));
        const lateral=dot(at,rotate(q,{x:Math.cos(steer),y:0,z:-Math.sin(steer)}));
        return {loadN:contact?Math.max(0,num(car.wheelSuspensionForce(i))):0,
          slipAngleRad:contact?Math.atan2(lateral,Math.max(.6,Math.abs(rolling))):0,
          rollingSlipEstimate:contact?clamp(kappa[i],-3,3):0,
          wheelForwardImpulseNs:num(car.wheelForwardImpulse(i)),wheelSideImpulseNs:num(car.wheelSideImpulse(i))};
      });
      renderPrevious=renderCurrent;renderCurrent=captureRenderPose(ticks+1);acc=Math.max(0,acc-fixed);ticks++;lastSteps++;
    }
    return getSnapshot();
  }
  build();
  if(safeRestore){
    const d=safeRestore.damage??{};
    for(const k of PARTS)parts[k]=clamp(num(d.parts?.[k],100),0,100);
    impactCount=clamp(Math.floor(num(d.impactCount)),0,1e8);if(Number.isFinite(safeRestore.fuel))fuel=clamp(safeRestore.fuel,0,drv.tank);
    const cleanEvent=e=>e&&typeof e==='object'?{tick:Math.max(0,num(e.tick)),zone:String(e.zone??'body').slice(0,24),speedLoss:num(e.speedLoss),impulseNs:num(e.impulseNs),severity:clamp(num(e.severity),0,100),parts:Object.fromEntries(PARTS.filter(k=>Number.isFinite(e.parts?.[k])).map(k=>[k,clamp(e.parts[k],0,100)]))}:null;
    lastImpact=cleanEvent(d.lastImpact);impactEvents=Array.isArray(d.events)?d.events.slice(-16).map(cleanEvent).filter(Boolean):[];
    chassis.setTranslation(starting,true);chassis.setRotation(qRestore(),true);chassis.setLinvel({x:0,y:0,z:0},true);chassis.setAngvel({x:0,y:0,z:0},true);
    if(spec.bike){const q=chassis.rotation();bikeLean=Math.atan2(-rotate(q,{x:1,y:0,z:0}).y,rotate(q,{x:0,y:1,z:0}).y);}
    renderCurrent=captureRenderPose();renderPrevious=renderCurrent;
  }
  function qRestore(){const q=safeRestore?.rotation??{x:0,y:Math.sin(starting.heading/2),z:0,w:Math.cos(starting.heading/2)};const m=Math.hypot(q.x,q.y,q.z,q.w);return m>.001?{x:q.x/m,y:q.y/m,z:q.z/m,w:q.w/m}:{x:0,y:0,z:0,w:1};}
  function exportVehicleState(){const s=getSnapshot();return {preset:s.preset,position:s.position,rotation:s.rotation,surface:s.surface,damage:s.damage,dimensions:s.dimensions,fuel};}
  // amount: litres (kWh) to add; nothing given fills the tank.
  function refuel(amount=Infinity){assertLive();fuel=clamp(fuel+(amount>0?amount:0),0,drv.tank);return getSnapshot();}
  return {step,syncTraffic(vehicles){assertLive();prepareTraffic(vehicles,0,0);},applyPlayerImpact,getSnapshot,getRenderPoses,exportVehicleState,refuel,repair(){assertLive();parts=healthy();impactCount=0;lastImpact=null;impactEvents=[];torque=0;rpm=idleRpm;regenActive=false;return getSnapshot();},reset(){assertLive();destroy();build();return getSnapshot();},dispose(){if(!disposed){destroy();disposed=true;}}};
}











