// Fictional two-dimensional pedestrian/traffic reaction model.
// It is a bounded game animation and collision response, NOT an injury or automotive model.
const FIXED=1/60,MAX_DT=.1,RADIUS=.28,MAX_VELOCITY=3.5,MAX_DISPLACEMENT=1.7;
const TYPES=Object.freeze({sedan:1,hatchback:.93,taxi:.98,suv:1.12,van:1.13,motorcycle:.76,bus:1.25,tempo:.88,rickshaw:.80,'ev-sedan':1.06,'ev-suv':1.15,sports:1.01,luxury:1.08});
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),finite=(x,d=0)=>Number.isFinite(x)?x:d;
const copyPoint=p=>({x:finite(p?.x),z:finite(p?.z)});
const angleDelta=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
const idOk=id=>typeof id==='string'&&id.length>0&&id.length<=96;
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const unit=(x,z,fallback={x:0,z:1})=>{const m=Math.hypot(x,z);return m>.00001?{x:x/m,z:z/m}:fallback;};
function boundsOf(l){
  if(l&&[l.minX,l.maxX,l.minZ,l.maxZ].every(Number.isFinite)&&l.minX<=l.maxX&&l.minZ<=l.maxZ)
    return {minX:l.minX,maxX:l.maxX,minZ:l.minZ,maxZ:l.maxZ,radius:clamp(finite(l.radius,RADIUS),.15,.5)};
  return {minX:-8.02,maxX:8.02,minZ:-32,maxZ:134,radius:RADIUS};
}
function poseOf(v){
  if(!v||!idOk(v.id)||!Object.hasOwn(TYPES,v.type)||![v.x,v.z,v.heading,v.width,v.length].every(Number.isFinite)||v.width<.45||v.width>3||v.length<1.5||v.length>6.5)return null;
  const previous=v.previous&&[v.previous.x,v.previous.z,v.previous.heading].every(Number.isFinite)?{x:v.previous.x,z:v.previous.z,heading:v.previous.heading}:null;
  return {id:v.id,type:v.type,x:v.x,z:v.z,heading:v.heading,width:v.width,length:v.length,previous};
}
function obstacleOf(v){
  const w=v?.w??v?.width,d=v?.d??v?.depth??v?.length;
  if(!v||![v.x,v.z,w,d].every(Number.isFinite)||w<=0||w>500||d<=0||d>500)return null;
  return {x:v.x,z:v.z,heading:finite(v.heading),width:w,length:d};
}
function circleRect(point,box,radius){
  const dx=point.x-box.x,dz=point.z-box.z,c=Math.cos(box.heading),s=Math.sin(box.heading);
  const x=dx*c-dz*s,z=dx*s+dz*c,hx=box.width/2,hz=box.length/2;
  const ax=clamp(x,-hx,hx),az=clamp(z,-hz,hz),ex=x-ax,ez=z-az,dist=Math.hypot(ex,ez);
  let nx,nz,penetration;
  if(dist>.000001){nx=ex/dist;nz=ez/dist;penetration=radius-dist;}
  else if(hx-Math.abs(x)<hz-Math.abs(z)){nx=Math.sign(x)||1;nz=0;penetration=radius+hx-Math.abs(x);}
  else{nx=0;nz=Math.sign(z)||1;penetration=radius+hz-Math.abs(z);}
  return {hit:penetration>=0,penetration,normal:{x:nx*c+nz*s,z:-nx*s+nz*c}};
}
function interpolate(a,b,t){return{x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t};}
function vehicleAt(a,b,t){return{...b,...interpolate(a,b,t),heading:a.heading+angleDelta(b.heading,a.heading)*t};}
// Sweeps both the moving player circle and an oriented, moving vehicle footprint.
// The rounded-corner distance test avoids inflated-AABB corner false positives.
export function sweptPedestrianContact(previousVehicle,vehicle,previousPlayer,player,dt,radius=RADIUS){
  const a=poseOf(previousVehicle),b=poseOf(vehicle);
  if(!a||!b||a.id!==b.id||a.type!==b.type||!Number.isFinite(dt)||dt<=0||dt>MAX_DT||![previousPlayer?.x,previousPlayer?.z,player?.x,player?.z].every(Number.isFinite))return null;
  radius=clamp(finite(radius,RADIUS),.15,.5);
  const dx=b.x-a.x,dz=b.z-a.z,travel=Math.hypot(dx,dz),rotation=Math.abs(angleDelta(b.heading,a.heading)),pTravel=Math.hypot(player.x-previousPlayer.x,player.z-previousPlayer.z);
  // A stationary or reset/teleported object isn't a moving impact.
  if(travel<.003||travel/dt<.3||travel>dt*30+.25||rotation>.85||pTravel>dt*8+.30)return null;
  if(circleRect(previousPlayer,a,radius).hit)return null; // old overlap is not a new impact
  const rx=(dx-(player.x-previousPlayer.x))/dt,rz=(dz-(player.z-previousPlayer.z))/dt;
  const arc=rotation*Math.hypot(b.width,b.length)/2;
  const samples=clamp(Math.ceil((travel+pTravel+arc)/.045),3,40);
  let contact=null,lastT=0;
  for(let i=1;i<=samples;i++){
    const t=i/samples,q=circleRect(interpolate(previousPlayer,player,t),vehicleAt(a,b,t),radius);
    if(q.hit){
      let lo=lastT,hi=t;
      for(let j=0;j<7;j++){const m=(lo+hi)/2;if(circleRect(interpolate(previousPlayer,player,m),vehicleAt(a,b,m),radius).hit)hi=m;else lo=m;}
      const at=interpolate(previousPlayer,player,hi),hit=circleRect(at,vehicleAt(a,b,hi),radius);
      const closing=rx*hit.normal.x+rz*hit.normal.z;
      if(closing<.2)return null;
      contact={vehicleId:b.id,vehicleType:b.type,speedMps:clamp(closing,.2,18),x:at.x,z:at.z,heading:b.heading,normalX:hit.normal.x,normalZ:hit.normal.z,fraction:hi};
      break;
    }
    lastT=t;
  }
  return contact;
}
function safeMove(position,dx,dz,obstacles,bounds,origin){
  const cap=p=>{
    let x=clamp(p.x,bounds.minX,bounds.maxX),z=clamp(p.z,bounds.minZ,bounds.maxZ);
    const d=Math.hypot(x-origin.x,z-origin.z);
    if(d>MAX_DISPLACEMENT){x=origin.x+(x-origin.x)*MAX_DISPLACEMENT/d;z=origin.z+(z-origin.z)*MAX_DISPLACEMENT/d;}
    return {x,z};
  };
  function clear(from,to){
    for(const box of obstacles){
      const start=circleRect(from,box,bounds.radius).penetration,end=circleRect(to,box,bounds.radius).penetration;
      // Do not enter a new obstacle. If a vehicle is already touching the player,
      // allow a small escape only when it reduces the overlap.
      if(end>0&&(start<=0||end>=start-.00001))return false;
    }
    return true;
  }
  const dest=cap({x:position.x+dx,z:position.z+dz});
  if(clear(position,dest))return dest;
  const xOnly=cap({x:dest.x,z:position.z}),zOnly=cap({x:position.x,z:dest.z});
  if(clear(position,xOnly)&&Math.abs(xOnly.x-position.x)>.00001)return xOnly;
  if(clear(position,zOnly)&&Math.abs(zOnly.z-position.z)>.00001)return zOnly;
  return position;
}
export function createPedestrianImpact(){
  let position={x:0,z:0},heading=0,velocity={x:0,z:0},phase='upright',phaseTime=0,phaseDuration=0,episodeAge=0,episodeOrigin={x:0,z:0};
  let fallTilt=0,severity=0,impactCount=0,lastImpact=null,impacts=[],time=0,acc=0,sequence=0;
  let previousVehicles=new Map(),seen=new Set(),lastVehicleHit=new Map();
  function vehicleMap(vehicles){const map=new Map();if(Array.isArray(vehicles))for(const v of vehicles.slice(0,64)){const p=poseOf(v);if(p&&!map.has(p.id))map.set(p.id,p);}return map;}
  function reset(player,vehicles=[]){
    position=copyPoint(player);heading=finite(player?.heading);velocity={x:0,z:0};phase='upright';phaseTime=0;phaseDuration=0;episodeAge=0;episodeOrigin={...position};
    fallTilt=0;severity=0;impactCount=0;lastImpact=null;impacts=[];time=0;acc=0;sequence=0;
    previousVehicles=vehicleMap(vehicles);seen=new Set();lastVehicleHit=new Map();
    return snapshot();
  }
  function changePhase(next,duration){phase=next;phaseTime=0;phaseDuration=duration;}
  function applyContact(event,currentVehicles){
    if(!event||!idOk(event.id)||!idOk(event.vehicleId)||seen.has(event.id)||event.playerId!=='foot-player')return;
    seen.add(event.id);if(seen.size>128)seen.delete(seen.values().next().value);
    const type=event.vehicleType??currentVehicles.get(event.vehicleId)?.type??previousVehicles.get(event.vehicleId)?.type;
    if(!Object.hasOwn(TYPES,type)||![event.speedMps,event.x,event.z,event.heading].every(Number.isFinite)||event.speedMps<.2||event.speedMps>25)return;
    // Prevent late/stale events far away from the currently controlled game character.
    if(Math.hypot(event.x-position.x,event.z-position.z)>4.5)return;
    if(time-(lastVehicleHit.get(event.vehicleId)??-Infinity)<.8)return;
    lastVehicleHit.set(event.vehicleId,time);
    const direction=Number.isFinite(event.normalX)&&Number.isFinite(event.normalZ)?unit(event.normalX,event.normalZ,{x:Math.sin(event.heading),z:Math.cos(event.heading)}):{x:Math.sin(event.heading),z:Math.cos(event.heading)};
    const value=clamp(event.speedMps*TYPES[type]/8,0,1);
    const impact={id:event.id,vehicleId:event.vehicleId,vehicleType:type,speedMps:event.speedMps,severity:value,direction:{...direction},time};
    lastImpact=impact;impacts.push(impact);impactCount++;
    const fresh=phase==='upright';
    if(fresh){
      episodeOrigin={...position};episodeAge=0;severity=value;fallTilt=.11*(Math.sign(direction.x)||1);
      heading=Math.atan2(direction.x,direction.z);
      changePhase(value<.18?'stumble':'falling',value<.18?.52:.38);
    }else{
      severity=Math.max(severity,value);
      // A different vehicle can interrupt a stumble or early get-up, but never indefinitely renew the fall.
      if(episodeAge<3.2&&(phase==='stumble'||phase==='getting-up')&&value>=.18){heading=Math.atan2(direction.x,direction.z);changePhase('falling',.32);}
      if(phase==='down')phaseDuration=Math.min(2.0,Math.max(phaseDuration,phaseTime+.45+.45*value));
    }
    if(episodeAge<4.2){
      const impulse=(.65+2.2*value)*(fresh?1:.72);
      velocity.x+=direction.x*impulse;velocity.z+=direction.z*impulse;
      const speed=Math.hypot(velocity.x,velocity.z);
      if(speed>MAX_VELOCITY){velocity.x*=MAX_VELOCITY/speed;velocity.z*=MAX_VELOCITY/speed;}
    }
  }
  function pose(){
    const p=phaseDuration>0?clamp(phaseTime/phaseDuration,0,1):0;
    if(phase==='stumble')return {tilt:fallTilt*Math.sin(p*Math.PI)*1.6,pitch:.26*Math.sin(p*Math.PI),lift:0,progress:p};
    if(phase==='falling'){const a=smooth(p);return{tilt:fallTilt*a,pitch:1.43*a,lift:.045*a,progress:p};}
    if(phase==='down')return{tilt:fallTilt,pitch:1.43,lift:.045,progress:p};
    if(phase==='getting-up'){const a=1-smooth(p);return{tilt:fallTilt*a,pitch:1.43*a,lift:.045*a,progress:p};}
    return{tilt:0,pitch:0,lift:0,progress:0};
  }
  function snapshot(){
    const p=pose();
    return{phase,position:{...position},heading,tilt:p.tilt,pitch:p.pitch,lift:p.lift,progress:p.progress,controlLocked:phase!=='upright',velocity:{...velocity},impactCount,lastImpact:lastImpact?{...lastImpact,direction:{...lastImpact.direction}}:null,impacts:impacts.map(i=>({...i,direction:{...i.direction}}))};
  }
  function step(dt,{previousPlayer,player,vehicles=[],contacts,obstacles=[],limits}={}){
    impacts=[];
    if(!Number.isFinite(dt)||dt<=0)return snapshot();
    const elapsed=clamp(dt,0,MAX_DT),bounds=boundsOf(limits),current=vehicleMap(vehicles);
    const before=phase==='upright'&&[previousPlayer?.x,previousPlayer?.z].every(Number.isFinite)?copyPoint(previousPlayer):{...position};
    const candidate=phase==='upright'&&[player?.x,player?.z].every(Number.isFinite)?copyPoint(player):{...position};
    if(phase==='upright'){position=candidate;heading=finite(player?.heading,heading);}
    let events=[];
    if(Array.isArray(contacts)){
      // Empty authoritative list is meaningful: no detection from proximity alone.
      events=contacts.slice(0,64).filter(c=>c&&c.playerId==='foot-player');
    }else{
      for(const v of current.values()){
        const prev=v.previous?{...v,...v.previous,previous:null}:previousVehicles.get(v.id);
        if(!prev)continue;
        const event=sweptPedestrianContact(prev,v,before,candidate,elapsed,bounds.radius);
        if(event)events.push({...event,id:'swept-'+(++sequence),playerId:'foot-player',time:time+event.fraction*elapsed});
      }
    }
    events.sort((a,b)=>finite(a.time)-finite(b.time)||(String(a.id)<String(b.id)?-1:String(a.id)>String(b.id)?1:0));
    for(const event of events)applyContact(event,current);
    previousVehicles=current;
    for(const [id,hitAt] of lastVehicleHit)if(time-hitAt>2)lastVehicleHit.delete(id);
    const blockers=[...(Array.isArray(obstacles)?obstacles.slice(0,256).map(obstacleOf).filter(Boolean):[]),...current.values()];
    acc=Math.min(MAX_DT,acc+elapsed);
    while(acc+1e-10>=FIXED){
      acc=Math.max(0,acc-FIXED);time+=FIXED;
      if(phase==='upright')continue;
      episodeAge+=FIXED;phaseTime+=FIXED;
      if(Math.hypot(velocity.x,velocity.z)>.01){
        const moved=safeMove(position,velocity.x*FIXED,velocity.z*FIXED,blockers,bounds,episodeOrigin);
        if(Math.hypot(moved.x-position.x,moved.z-position.z)<.00001){velocity.x=0;velocity.z=0;}
        position=moved;
        const drag=Math.exp(-5.5*FIXED);velocity.x*=drag;velocity.z*=drag;
      }else velocity={x:0,z:0};
      if(episodeAge>4.2&&phase!=='getting-up'&&phase!=='stumble'){changePhase('getting-up',.70);}
      if(phaseTime>=phaseDuration){
        if(phase==='stumble'||phase==='getting-up'){phase='upright';phaseTime=0;phaseDuration=0;velocity={x:0,z:0};}
        else if(phase==='falling')changePhase('down',.80+.8*severity);
        else if(phase==='down')changePhase('getting-up',.85);
      }
    }
    return snapshot();
  }
  return {reset,step,snapshot};
}



