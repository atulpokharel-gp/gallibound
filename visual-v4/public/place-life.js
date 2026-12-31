// Local ambient traffic. Place routes are independent of the Asan loop and its parked fleet.
import {buildingIndex,boxPolygon} from './places.js';
import {gatesFor,circuitStop} from './road-network.js';
import {TRAFFIC_TYPES} from './traffic-sim.js';
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const delta=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
const fleet=['taxi','motorcycle','hatchback','rickshaw','van','tempo','suv','sedan','bus'].map(t=>TRAFFIC_TYPES.find(v=>v.type===t));

// Join split ways at shared nodes, preferring the straightest onward road. Respect one-way tags.
function corridors(roads){
 const nodes=new Map(),used=new Set(),result=[];
 for(const r of roads){
  for(const points of r.o?[r.p]:[r.p,r.p.slice().reverse()]){
   const key=points[0].join();
   if(!nodes.has(key))nodes.set(key,[]);
   nodes.get(key).push({points,r});
  }
 }
 const heading=(a,b)=>Math.atan2(b[0]-a[0],b[1]-a[1]);
 for(const road of roads){
  if(used.has(road))continue;
  used.add(road);
  const p=road.p.slice();
  while(p.length<160){
   const h=heading(p.at(-2),p.at(-1));
   let next=null,best=1.15;
   for(const entry of nodes.get(p.at(-1).join())??[]){
    if(used.has(entry.r)||!!entry.r.o!==!!road.o||Math.abs(entry.r.w-road.w)>1)continue;
    const turn=Math.abs(delta(heading(entry.points[0],entry.points[1]),h));
    if(turn<best){best=turn;next=entry;}
   }
   if(!next)break;
   used.add(next.r);p.push(...next.points.slice(1));
  }
  result.push({...road,p});
 }
 return result;
}

export function buildRoutes(place,boxes){
 const index=buildingIndex({buildings:boxes?boxes.map(b=>({p:boxPolygon(b)})):place.buildings},12);
 const cars=[],walks=[];
 const corridor=circuitStop(place.id)&&gatesFor(place.id)[1];
 function trace(road,side,walking){
  const half=road.w/2,offset=walking?side*(half+.32):road.o||road.w<4.6?0:side*half*.5;
  const path=side<0&&!walking?road.p.slice().reverse():road.p;
  const points=[];
  for(let i=1;i<path.length;i++){
   const [x,z]=path[i-1],dx=path[i][0]-x,dz=path[i][1]-z,len=Math.hypot(dx,dz);
   if(len<.05)continue;
   // Leave room to pass through a wide one-way gate. Keep its traffic
   // to the left of the signed line, even on a slightly curved carriageway.
   let shift=walking?offset:Math.abs(offset);
   if(corridor&&!walking&&road.o&&road.w>=7.5){
    const alignment=(dx*corridor.dx+dz*corridor.dz)/len;
    const lateral=(x-corridor.x)*corridor.dz-(z-corridor.z)*corridor.dx;
    if(Math.abs(alignment)>.97&&Math.abs(lateral)<2){
     shift=clamp(2.55-lateral*Math.sign(alignment),1.5,road.w/2-1.15);
    }
   }
   const steps=Math.ceil(len/2);
   for(let k=0;k<=steps;k++)points.push({x:x+dx*k/steps+dz*shift/len,z:z+dz*k/steps-dx*shift/len});
  }
  let run=[];
  function flush(){
   if(run.length&&run.at(-1).s>=(walking?8:24)){
    const length=run.at(-1).s;
    (walking?walks:cars).push({points:run,length,width:road.w,path:walking&&!side,oneWay:!!road.o});
   }
   run=[];
  }
  for(let i=1;i<points.length-1;i++){
   const a=points[i-1],b=points[i],c=points[i+1];
   const x=(a.x+2*b.x+c.x)/4,z=(a.z+2*b.z+c.z)/4;
   if(Math.max(Math.abs(x),Math.abs(z))>place.half-4||index.clearance(x,z,2)<(walking?.55:1.38)){flush();continue;}
   const d=run.length?distance(run.at(-1),{x,z}):0;
   if(run.length&&d<.15)continue;
   const h=Math.atan2(c.x-a.x,c.z-a.z);
   if(run.length&&!walking&&Math.abs(delta(h,run.at(-1).h))>1.1)flush();
   run.push({x,z,h,s:run.length?run.at(-1).s+d:0});
  }
  flush();
 }
 for(const road of corridors(place.roads)){
  if(road.w>=3.4&&!['track','pedestrian'].includes(road.h)){
   trace(road,1,false);
   if(!road.o&&road.w>=4.6)trace(road,-1,false);
  }
  for(const side of [-1,1])trace(road,side,true);
 }
 for(const path of place.paths)if(path.h!=='cycleway')trace(path,0,true);
 return {cars,walks,index};
}

function pose(route,s,dir=1){
 const p=route.points;
 let lo=0,hi=p.length-1;
 while(hi-lo>1){const m=(hi+lo)>>1;if(p[m].s<s)lo=m;else hi=m;}
 const a=p[lo],b=p[hi],t=clamp((s-a.s)/(b.s-a.s),0,1);
 return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,heading:a.h+delta(b.h,a.h)*t+(dir<0?Math.PI:0)};
}

function inside(p,body,margin){
 const x=p.x-body.x,z=p.z-body.z,h=body.heading??0,s=Math.sin(h),c=Math.cos(h);
 return Math.abs(x*c-z*s)<(body.width??1.9)/2+margin&&Math.abs(x*s+z*c)<(body.length??4.5)/2+margin;
}

export function createPlaceLife(place,boxes,terrain){
 const {cars,walks,index}=buildRoutes(place,boxes);
 let vehicles=[],people=[],serial=0,seed=731,time=0,refresh=0;
 for(const c of place.id)seed=(seed*31+c.charCodeAt(0))>>>0;
 const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
 function populate(player,initial,night,inView){
  function fill(routes,list,count,walking){
   if(list.length>=count)return;
   const candidates=[];
   for(const route of routes){
    for(let s=4+random()*4;s<route.length-4;s+=walking?12:19){
     const p=pose(route,s),d=distance(p,player);
     if(player.parked&&inside(p,player.parked,walking?1:4))continue;
     if(d<(initial?(walking?4:10):(walking?16:23))||d>160)continue;
     if(initial&&!walking&&d<16&&((p.x-player.x)*Math.sin(player.heading)+(p.z-player.z)*Math.cos(player.heading))<0)continue;
     if(!initial&&d<(walking?42:77)&&inView(p))continue;
     if(!walking&&route.length-s<15)continue;
     candidates.push({route,s,p,rank:d+random()*(walking?18:27)-(route.path?8:0)-(walking?0:Math.min(30,(route.length-s)/4))});
    }
   }
   candidates.sort((a,b)=>a.rank-b.rank);
   for(const {route,s,p} of candidates){
    if(list.length>=count)break;
    if(list.some(a=>distance(a,p)<(walking?4:12)))continue;
    if(walking?vehicles.some(v=>inside(p,v,1)):people.some(a=>distance(a,p)<4))continue;
    const choices=fleet.filter(v=>v.width+.35<=(route.oneWay||route.width<4.6?route.width:route.width/2)&&(v.type!=='bus'||route.width>=7));
    const spec=walking?{cruise:.9+random()*.65}:choices[Math.floor(random()*choices.length)];
    if(!spec)continue;
    const dir=walking&&random()<.5?-1:1;
    list.push({...spec,...pose(route,s,dir),id:'place-'+(++serial),route,s,dir,travel:0,speed:0,wait:0,colorIndex:serial%13,occupied:true});
   }
  }
  fill(cars,vehicles,night?8:16,false);
  fill(walks,people,night?10:28,true);
 }
 function reset(player,minutes){
  vehicles=[];people=[];refresh=1;
  populate(player,true,minutes<330||minutes>=1260);
 }
 function step(dt,player,minutes,wet=false,inView=()=>false){
  dt=clamp(dt,0,.1);time+=dt;refresh-=dt;
  if(refresh<=0){
   refresh=1;
   const night=minutes<330||minutes>=1260;
   vehicles=vehicles.filter(v=>distance(v,player)<165&&(v.wait<4||distance(v,player)<14||(distance(v,player)<75&&inView(v))));
   people=people.filter(a=>distance(a,player)<150);
   if(night){
    vehicles=vehicles.filter((v,i)=>i<8||distance(v,player)<75);
    people=people.filter((a,i)=>i<10||distance(a,player)<42);
   }
   populate(player,false,night,inView);
  }
  for(const a of people){
   a.wait=Math.max(0,a.wait-dt);
   const next=a.s+dt*a.cruise*a.dir;
   if(next<0||next>a.route.length){a.dir*=-1;a.wait=.6+random()*1.4;}
   const p=pose(a.route,a.s+a.dir*.65,a.dir);
   const blocked=inside(p,player,.65)||(player.parked&&inside(p,player.parked,.65))||vehicles.some(v=>inside(p,v,.55))||
    people.some(b=>a!==b&&distance(p,b)<.58);
   if(blocked&&a.wait===0){a.dir*=-1;a.wait=.45;}
   a.speed=a.wait>0?0:a.cruise;
   a.s=clamp(a.s+dt*a.speed*a.dir,0,a.route.length);
   Object.assign(a,pose(a.route,a.s,a.dir));
  }
  for(const v of vehicles){
   let end=v.route.length-v.s-v.length/2;
   if(end<1.35&&!v.noTurn&&!v.route.oneWay&&v.route.width>=4.6&&!v.route.turn){
    // A short semicircle to the matching opposite lane, only if there is room.
    const r=v.route.width*.25,sideX=Math.cos(v.heading),sideZ=-Math.sin(v.heading);
    const tx=v.x-2*r*sideX,tz=v.z-2*r*sideZ;
    let best=null,closest=2.25;
    for(const other of cars){
     if(other.oneWay||other===v.route)continue;
     for(const p of other.points){
      const d=(p.x-tx)**2+(p.z-tz)**2;
      if(d<closest&&other.length-p.s>14&&Math.cos(p.h-v.heading)<-.93){best={other,p};closest=d;}
     }
    }
    if(best&&index.clearance((tx+v.x)/2,(tz+v.z)/2,r+3)>r+v.width/2+.25){
     const points=[];
     for(let i=0;i<=10;i++){
      const a=Math.PI*i/10,h=v.heading-a;
      points.push({x:v.x+r*(Math.cos(h)-sideX),z:v.z+r*(-Math.sin(h)-sideZ),h,s:r*a});
     }
     for(const p of best.other.points)if(p.s>best.p.s+.5)points.push({...p,s:r*Math.PI+p.s-best.p.s});
     v.route={points,length:points.at(-1).s,width:best.other.width,turn:true};
     v.s=0;end=v.route.length-v.length/2;
    }else v.noTurn=true;
   }
   if(v.route.turn&&v.s>8)v.route.turn=false;
   let gap=end;
   const bend=Math.abs(delta(pose(v.route,v.s+6).heading,v.heading));
   const limit=Math.min(v.route.turn?1.55:v.cruise,1.7+v.route.width*.76,7/(1+bend*3))*(wet?.72:1);
   const nearby=vehicles.filter(o=>o!==v&&Math.abs(o.x-v.x)<20&&Math.abs(o.z-v.z)<20);
   const walkers=people.filter(o=>Math.abs(o.x-v.x)<19&&Math.abs(o.z-v.z)<19);
   // Probe the upcoming lane rather than the straight heading on winding roads.
   for(let d=v.length*.5;d<Math.min(end+v.length*.5,16);d+=.9){
    const p=pose(v.route,v.s+d),width=v.width/2+.22;
    if(inside(p,player,width)||(player.parked&&inside(p,player.parked,width))||nearby.some(o=>inside(p,o,width))||
       walkers.some(a=>distance(a,p)<width+.4)){
     gap=d-v.length*.5;break;
    }
   }
   const target=Math.min(limit,Math.sqrt(Math.max(0,gap-.8)*(wet?5:8)));
   v.braking=v.speed>target+.2;
   v.speed=clamp(target,v.speed-5*dt,v.speed+2.1*dt);
   const advance=Math.min(v.speed*dt,Math.max(0,gap-.55));
   if(advance===0)v.speed=0;
   v.s+=advance;v.travel+=advance;
   Object.assign(v,pose(v.route,v.s));
   v.wait=v.speed<.1?v.wait+dt:0;
   if(terrain){
    v.rotation=terrain.rotation(v.x,v.z,v.heading);v.restY=0;
    v.yOffset=terrain.height(v.x,v.z)+.04;v.groundY=v.yOffset;v.groundRotation=v.rotation;
   }
  }
  return {vehicles,people,time};
 }
 return {reset,step};
}
