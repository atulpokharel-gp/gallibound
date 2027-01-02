// Local ambient traffic. Place routes are independent of the Asan loop and its parked fleet.
import {buildingIndex,boxPolygon} from './places.js';
import {gatesFor,circuitStop} from './road-network.js';
import {assignResidents,residentProfile} from './residents.js';
import {TRAFFIC_TYPES} from './traffic-sim.js';
import {PASS,HORN,passDecision,roomRight,offsetToPass,crossingAhead} from './traffic-passing.js';
import {stallKeepers,planBlock,shopFronts} from './street-block.js';
import {LIVES_PLACES,buildTown,createLives} from './lives.js';
import {buildNav} from './lives-nav.js';
import {createTalk,hub,bind} from './lives-talk.js';
import {nearestRoadName} from './places.js';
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
  const footOffset=place.id==='kathmandu-thamel'&&road.w===14?1.64:.32;
  const half=road.w/2,offset=walking?side*(half+footOffset):road.o||road.w<4.6?0:side*half*.5;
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
    (walking?walks:cars).push({points:run,length,width:road.w,path:walking&&!side,side,oneWay:!!road.o});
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

// A lane pose moved `o` metres to the right of its line (this country keeps left, so that is the passing side).
const shifted=(p,o)=>o?{x:p.x-Math.cos(p.heading)*o,z:p.z+Math.sin(p.heading)*o,heading:p.heading}:p;

// Out of its lane to the right: passing, or left there part way.
const out=v=>!!v.pass||(v.offset??0)>.5;
const facing=(a,b)=>Math.cos(a.heading-b.heading)<-.3;
function inside(p,body,margin){
 const x=p.x-body.x,z=p.z-body.z,h=body.heading??0,s=Math.sin(h),c=Math.cos(h);
 return Math.abs(x*c-z*s)<(body.width??1.9)/2+margin&&Math.abs(x*s+z*c)<(body.length??4.5)/2+margin;
}

// Do two bodies {x,z,heading,width,length} come within `margin` of each other? (separating axes)
export function touching(a,b,margin=0){
 for(const h of [a.heading??0,(a.heading??0)+Math.PI/2,b.heading??0,(b.heading??0)+Math.PI/2]){
  const ux=Math.sin(h),uz=Math.cos(h),r=o=>Math.abs(Math.sin((o.heading??0)-h))*(o.width??1.9)/2+Math.abs(Math.cos((o.heading??0)-h))*(o.length??4.5)/2;
  if(Math.abs((b.x-a.x)*ux+(b.z-a.z)*uz)>=r(a)+r(b)+margin)return false;
 }
 return true;
}

// Thamel's shops stay busy after dark. A short conversation is interrupted
// by approaching traffic, and the two people then resume their own walk.
// The strip the player's moving car is about to cover, `m` metres wider on each side: about 2.8 s of driving.
// (ox,oz) points straight out of it, to the nearer side. speed is negative in reverse.
export function carStrip(q,car,speed,m){
 if(car.parked||Math.abs(speed)<.6)return {in:false,off:0,ox:0,oz:0};
 const h=car.heading??0,c=Math.cos(h),s=Math.sin(h),x=q.x-car.x,z=q.z-car.z;
 const ahead=(x*s+z*c)*Math.sign(speed),lat=x*c-z*s,off=Math.abs(lat),way=Math.sign(lat)||1;
 return {in:ahead>-3&&ahead<(car.length??4.5)/2+3+Math.abs(speed)*2.8&&off<(car.width??1.9)/2+m,off,ox:c*way,oz:-s*way};
}
// Walkers mind the player's car: nobody steps in front of it, and whoever is in its way gets out to the nearer
// side if there is room. `dodge` is how far they stand from their route, given back once the car is by.
// Returns true while the walker should not walk on along the route.
export function mindCar(a,front,car,speed,dt,free,keepOut=null){
 const now=carStrip(a,car,speed,.45),d=a.dodge??={x:0,z:0};
 if(now.in){
  const q={x:a.x+now.ox*dt*2.4,z:a.z+now.oz*dt*2.4};
  if(free(q)){d.x+=q.x-a.x;d.z+=q.z-a.z;}
  return true;
 }
 const size=Math.hypot(d.x,d.z);
 if(size>0){
  const k=Math.max(0,1-dt*1.1/size),q={x:a.x-d.x*(1-k),z:a.z-d.z*(1-k)};
  if(keepOut?.in(q)){if(!keepOut.in(a))return false;} // the room by the car door is still needed
  else if(!carStrip(q,car,speed,.7).in){d.x*=k;d.z*=k;}else return true;
 }
 return carStrip(front,car,speed,.7).in;
}

// The room the door of the player's parked car needs: on the side they are standing at, from the hinge to behind the
// seat and as far out as the door swings with a person's width to spare. Null unless they are on foot right beside it.
export function doorRoom(player){
 const car=player?.parked;if(!car||!Number.isFinite(car.x))return null;
 const h=car.heading??0,c=Math.cos(h),s=Math.sin(h),half=(car.width??1.9)/2,len=car.length??4.5;
 const local=q=>{const x=q.x-car.x,z=q.z-car.z;return {lat:x*c-z*s,along:x*s+z*c};},me=local(player),side=Math.sign(me.lat)||1;
 if(Math.abs(me.lat)>half+1.5||me.along<-len*.45||me.along>len*.4)return null;
 const back=-len*.12-1.2,front=len*.27+.75,out=half+1.95;
 return {in:q=>{const p=local(q),l=p.lat*side;return l>0&&l<out&&p.along>back&&p.along<front;},
  // Ways out, nearest first: behind the door, past its hinge, or straight away from the car.
  ways:q=>{const p=local(q),l=p.lat*side;return [[p.along-back,-s,-c],[front-p.along,s,c],[out-l,c*side,-s*side]].sort((a,b)=>a[0]-b[0]);}};
}
// Whoever is in that room steps out of it; vendors stay at their stalls and someone lying on the ground stays down.
export function clearDoor(people,vehicles,player,index,dt){
 const room=doorRoom(player);if(!room)return;
 for(const a of people){
  if(a.fallen||a.keeper||!room.in(a))continue;
  for(const [,x,z] of room.ways(a)){
   const q={x:a.x+x*dt*1.5,z:a.z+z*dt*1.5},gap=distance(q,player);
   if(gap<.5&&gap<distance(a,player)||inside(q,player.parked,.3)||vehicles.some(v=>inside(q,v,.43))||index.clearance(q.x,q.z,1)<.28||
    people.some(b=>b!==a&&distance(q,b)<.4&&distance(q,b)<distance(a,b)))continue;
   if(!a.life){a.dodge??={x:0,z:0};a.dodge.x+=q.x-a.x;a.dodge.z+=q.z-a.z;}
   a.x=q.x;a.z=q.z;break;
  }
 }
}

export function bazaarWalkers(people,vehicles,player,index,dt,time,playerSpeed=0){
 const moving=vehicles.filter(v=>v.speed>.25),room=doorRoom(player);
 const inWay=p=>inside(p,player,.42)||(player.parked&&inside(p,player.parked,.45))||
  vehicles.some(v=>inside(p,v,.43));
 for(const a of people){
  if(a.life)continue; // a resident with a life of their own is moved by lives.js
  if(a.fallen){a.speed=0;continue;} // knocked over (people.js): down until they are back on their feet
  if(talking(a,player))continue;
  if(a.keeper){a.heading+=clamp(delta(a.keeper.heading,a.heading),-dt*3,dt*3);continue;} // a vendor stays at the stall
  a.wait=Math.max(0,a.wait-dt);
  const front=pose(a.route,a.s+a.dir*.74,a.dir);
  const rider=moving.find(v=>{
   const x=a.x-v.x,z=a.z-v.z,c=Math.cos(v.heading),s=Math.sin(v.heading);
   const ahead=x*s+z*c;
   return ahead>0&&ahead<v.length*.5+1.5+v.speed*1.3&&Math.abs(x*c-z*s)<v.width*.5+1.05;
  });
  const clear=q=>!inWay(q)&&index.clearance(q.x,q.z,1)>.32&&!people.some(b=>b!==a&&distance(q,b)<.42&&distance(q,b)<distance(a,b));
  const minding=mindCar(a,front,player,playerSpeed,dt,clear,room);
  const blocked=minding||inWay(front)||!!room?.in(front)&&!room.in(a);
  const other=people.find(b=>b!==a&&distance(front,b)<.64);
  const mate=a.mate&&people.find(b=>b.id===a.mate);
  const edge=a.s+a.dir*.15;
  if((edge<0||edge>a.route.length)&&!a.wait){a.dir*=-1;a.wait=.65;}
  a.stuck=(blocked&&!minding)||other?a.stuck+dt:0;
  if(a.stuck>1.7&&!a.wait&&(!other||other.life||a.id>other.id||a.stuck>6)){
   a.dir*=-1;a.wait=.45;a.stuck=0;
  }
  if(rider||blocked){a.chatUntil=0;a.browseUntil=0;}
  if(!blocked&&!rider&&time>a.nextStop&&!a.wait){
   a.nextStop=time+12+(a.colorIndex%7)*2;
   if(mate&&distance(a,mate)<2.7&&mate.activity!=='yield'){
    a.chatUntil=mate.chatUntil=time+3.5;
    mate.nextStop=a.nextStop;
   }else if(a.route.side)a.browseUntil=time+2.4;
  }
  const chat=mate&&time<a.chatUntil&&time<mate.chatUntil&&distance(a,mate)<3;
  const browse=time<a.browseUntil&&!chat;
  const target=rider??(chat?mate:null);
  const heading=pose(a.route,a.s,a.dir).heading;
  const facing=chat?Math.atan2(mate.x-a.x,mate.z-a.z):heading+(browse?a.route.side*a.dir*1.25:0);
  a.heading+=clamp(delta(facing,a.heading),-dt*3.8,dt*3.8);
  a.activity=rider||blocked?'yield':chat?'talk':browse?'browse':a.wait||other?'wait':'walk';
  a.look=target?clamp(delta(Math.atan2(target.x-a.x,target.z-a.z),a.heading),-.78,.78):0;
  if(!target&&distance(a,player)<3.5)a.look=clamp(delta(Math.atan2(player.x-a.x,player.z-a.z),a.heading),-.62,.62);
  let speed=a.activity==='walk'&&Math.abs(delta(heading,a.heading))<.7?a.cruise:0;
  if(mate&&a.dir===mate.dir&&a.route===mate.route&&(a.s-mate.s)*a.dir>1.8)speed*=.55;
  a.speed=blocked||other?0:a.speed+clamp(speed-a.speed,-dt*5,dt*2);
  const next=clamp(a.s+dt*a.speed*a.dir,0,a.route.length);
  const p=pose(a.route,next,a.dir);
  // A small step towards the shopfront keeps the centre lane free for bikes.
  const side=a.route.side*(rider ? .42 : 0);
  const offset=a.offset+clamp(side-a.offset,-dt*.9,dt*.9);
  const q={x:p.x+Math.cos(p.heading)*offset*a.dir+a.dodge.x,z:p.z-Math.sin(p.heading)*offset*a.dir+a.dodge.z};
  if(!inWay(q)&&index.clearance(q.x,q.z,1)>.32&&!people.some(b=>b!==a&&distance(q,b)<.53)){
   a.x=q.x;a.z=q.z;a.offset=offset;a.s=next;
  }else a.speed=0;
 }
}

function talking(a,player){
 if(!a.engaged||a.goOn||!player.parked||distance(a,player)>5)return false;
 a.heading=Math.atan2(player.x-a.x,player.z-a.z);
 a.speed=0;
 if(a.activity){a.activity=a.life?'talking':'talk';a.look=0;}
 return true;
}
export function createPlaceLife(place,boxes,terrain){
 const {cars,walks,index}=buildRoutes(place,boxes);
 const bazaar=place.id==='kathmandu-thamel';
 let vehicles=[],people=[],serial=0,seed=731,time=0,refresh=0,playerSpeed=0,playerWay=1,seenAt=null;
 for(const c of place.id)seed=(seed*31+c.charCodeAt(0))>>>0;
 const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
 // Vendors standing at their stalls (street-block.js): residents with the vendor's trade, so they keep their memory and talk.
 const vendorIds=[];for(let n=0;n<42&&vendorIds.length<8;n++){const id='resident-'+place.id+'-'+n;if(residentProfile(id)?.role==='vendor')vendorIds.push(id);}
 const keepers=stallKeepers(place).slice(0,vendorIds.length).map((k,i)=>({id:'stall-'+k.stall,x:k.x,z:k.z,heading:k.heading,keeper:k,profile:residentProfile(vendorIds[i]),route:{points:[{x:k.x,z:k.z,h:k.heading,s:0},{x:k.x,z:k.z,h:k.heading,s:.01}],length:.01,side:0},s:0,dir:1,speed:0,cruise:0,wait:0,travel:0,colorIndex:i*5+2,occupied:true,activity:'vend',look:0,offset:0,stuck:0,nextStop:Infinity}));
 // Districts that opt in (lives.js): the persistent residents live their own days here, and whoever of them is near
 // is in `people`. The rest of the crowd is passers-by with no name and nothing to remember.
 let lives=null;
 if(LIVES_PLACES.has(place.id)&&!hub.off){
  const stalls=(planBlock(place)?.furn.stalls??[]).map(s=>({id:s.id,kind:s.kind,x:s.keeper.x,z:s.keeper.z,heading:s.keeper.heading,sx:s.x,sz:s.z}));
  lives=createLives(buildTown(place,buildNav(walks,index),{stalls,shops:shopFronts(place),street:(x,z)=>nearestRoadName(place,x,z),index,start:circuitStop(place.id)}),{count:hub.count});
  hub.sim=lives;hub.talk=createTalk(lives);
 }
 const livesFrame=(dt,player,minutes,inView,env,initial)=>{
  bind();hub.player=player;
  const near=lives.frame(dt,{room:doorRoom(player),player,minutes,vehicles,people,index,inView,initial,time,rain:env?.rain,police:env?.police,day:env?.day,impacts:env?.impacts});
  people=people.filter(a=>!a.life);people.push(...near);
 };
 function populate(player,initial,night,inView){
  function fill(routes,list,count,walking){
   if(list.length>=count)return;
   const candidates=[];
   for(const route of routes){
    for(let s=4+random()*4;s<route.length-4;s+=walking?(bazaar?6:12):19){
     const p=pose(route,s),d=distance(p,player);
     if(player.parked&&inside(p,player.parked,walking?1:4))continue;
     if(d<(initial?(walking?4:10):(walking?16:23))||d>160)continue;
     if(initial&&!walking&&d<16&&((p.x-player.x)*Math.sin(player.heading)+(p.z-player.z)*Math.cos(player.heading))<0)continue;
     // Nothing is put down where the camera can see it: a vehicle anywhere in the frame, a person out to where the crowd is drawn.
     if(!initial&&d<(walking?60:170)&&inView(p))continue;
     if(!walking&&route.length-s<15)continue;
     candidates.push({route,s,p,rank:d+random()*(walking?18:27)-(route.path?8:0)-(walking?0:Math.min(30,(route.length-s)/4))});
    }
   }
   candidates.sort((a,b)=>a.rank-b.rank);
   for(const {route,s,p} of candidates){
    if(list.length>=count)break;
    if(list.some(a=>distance(a,p)<(walking?(bazaar?2.1:4):12)))continue;
    if(walking?vehicles.some(v=>inside(p,v,1)):people.some(a=>distance(a,p)<4))continue;
    const choices=fleet.filter(v=>v.width+.35<=(route.oneWay||route.width<4.6?route.width:route.width/2)&&(v.type!=='bus'||route.width>=7));
    // Send a green city bus down Kanti Path on the same left-hand route as other traffic.
    const transit=bazaar&&!walking&&route.width===14&&Math.cos(p.heading)>.9&&p.z>player.z+8&&
      !list.some(v=>v.type==='bus'&&v.route.width===14);
    // Thamel's lanes are mostly motorcycles, then taxis, then everything else.
    const spec=walking?{cruise:.9+random()*.65}:transit?fleet.find(v=>v.type==='bus'):bazaar&&random()<.55?fleet[1]:bazaar&&choices.includes(fleet[0])&&random()<.45?fleet[0]:choices[Math.floor(random()*choices.length)];
    if(!spec)continue;
    const dir=walking&&random()<.5?-1:1;
    list.push({...spec,...pose(route,s,dir),id:'place-'+(++serial),route,s,dir,travel:0,speed:0,wait:0,colorIndex:transit?7:serial%13,occupied:true});
    if(walking&&bazaar){
     const a=list.at(-1);
     Object.assign(a,{activity:'walk',look:0,offset:0,stuck:0,nextStop:time+2+serial%11});
     if(list.length<count&&list.length%3===1){
      const s2=s-dir*1.53,q=pose(route,s2,dir);
      if(distance(q,player)>=(initial?4:16)&&(!player.parked||!inside(q,player.parked,1))&&
       !vehicles.some(v=>inside(q,v,1))&&!list.some(b=>distance(q,b)<.9)){
       const partner={...a,...q,s:s2,id:'place-'+(++serial),mate:a.id,colorIndex:serial%13};
       a.mate=partner.id;list.push(partner);
      }
     }
    }
   }
  }
  fill(cars,vehicles,night?8:16,false);
  // A contact can work late. Add them off camera without replacing an existing walker.
  const contact=residentProfile(player.contact);
  const missing=!lives&&contact?.placeId===place.id&&!people.some(a=>a.profile===contact);
  const count=bazaar?(night?42:36):night?10:28;
  const capacity=bazaar?42:28;
  if(!lives)for(const k of keepers)if(!people.includes(k)&&distance(k,player)<140)people.push(k);
  fill(walks,people,missing?Math.min(capacity,Math.max(count,people.length+1)):count,true);
  if(!lives)assignResidents(place.id,people,contact);
 }
 function reset(player,minutes){
  vehicles=[];people=[];refresh=1;
  if(lives)livesFrame(0,player,minutes,()=>false,null,true);
  populate(player,true,minutes<330||minutes>=1260);
 }
 function step(dt,player,minutes,wet=false,inView=()=>false,env=null){
  dt=clamp(dt,0,.1);time+=dt;refresh-=dt;
  // The player's speed, from where they were: a car that has stopped is an obstacle to be passed, one that is moving is traffic.
  if(dt>0){const moved=seenAt?Math.hypot(player.x-seenAt.x,player.z-seenAt.z)/dt:0;playerSpeed+=(Math.min(moved,40)-playerSpeed)*Math.min(1,dt*6);if(seenAt&&moved>.2)playerWay=(player.x-seenAt.x)*Math.sin(player.heading??0)+(player.z-seenAt.z)*Math.cos(player.heading??0)<0?-1:1;seenAt={x:player.x,z:player.z};}
  if(refresh<=0){
   refresh=1;
   const night=minutes<330||minutes>=1260;
   // A vehicle stuck for good is cleared away only while nobody is looking at it.
   vehicles=vehicles.filter(v=>distance(v,player)<165&&(v.wait<4||distance(v,player)<14||inView(v)));
   people=people.filter(a=>distance(a,player)<150);
   if(night){
    vehicles=vehicles.filter((v,i)=>i<8||distance(v,player)<75||inView(v));
    if(!bazaar)people=people.filter((a,i)=>i<10||a.profile?.id===player.contact||distance(a,player)<42||(distance(a,player)<60&&inView(a)));
   }
   populate(player,false,night,inView);
  }
  if(lives)livesFrame(dt,player,minutes,inView,env,false);
  if(bazaar)bazaarWalkers(people,vehicles,player,index,dt,time,playerSpeed*playerWay);
  else for(const a of people){
   if(talking(a,player)||a.keeper||a.fallen)continue;
   a.wait=Math.max(0,a.wait-dt);
   const next=a.s+dt*a.cruise*a.dir;
   if(next<0||next>a.route.length){a.dir*=-1;a.wait=.6+random()*1.4;}
   const p=pose(a.route,a.s+a.dir*.65,a.dir);
   const minding=mindCar(a,p,player,playerSpeed*playerWay,dt,q=>index.clearance(q.x,q.z,1)>.32&&!inside(q,player,.42)&&!vehicles.some(v=>inside(q,v,.43))&&!people.some(b=>b!==a&&distance(q,b)<.42&&distance(q,b)<distance(a,b)));
   const blocked=!minding&&(inside(p,player,.65)||(player.parked&&inside(p,player.parked,.65))||vehicles.some(v=>inside(p,v,.55))||
    people.some(b=>a!==b&&distance(p,b)<.58));
   if(blocked&&a.wait===0){a.dir*=-1;a.wait=.45;}
   a.speed=a.wait>0||minding?0:a.cruise;
   a.s=clamp(a.s+dt*a.speed*a.dir,0,a.route.length);
   Object.assign(a,pose(a.route,a.s,a.dir));a.x+=a.dodge.x;a.z+=a.dodge.z;
  }
  clearDoor(people,vehicles,player,index,dt);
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
     // Wait at the end of the lane while anything stands where the turn would go: a vehicle half way round blocks both lanes.
     const m=v.width/2+.3,taken=points.some((q,i)=>i>1&&q.s<r*Math.PI+v.length+1&&(inside(q,player,m)||(player.parked&&inside(q,player.parked,m))||vehicles.some(o=>o!==v&&inside(q,o,m))));
     if(taken)v.held='turn';
     else{v.route={points,length:points.at(-1).s,width:best.other.width,turn:true};v.s=0;end=v.route.length-v.length/2;}
    }else v.noTurn=true;
   }
   if(v.route.turn&&v.s>8)v.route.turn=false;
   let gap=end,blocker=null;
   const bend=Math.abs(delta(pose(v.route,v.s+6).heading,v.heading));
   const bike=v.type==='motorcycle',off=v.offset??0;
   const limit=Math.min(v.route.turn?1.55:v.cruise,1.7+v.route.width*.76,7/(1+bend*3),v.pass?v.pass.speed:Infinity)*(wet?.72:1);
   const nearby=vehicles.filter(o=>o!==v&&Math.abs(o.x-v.x)<20&&Math.abs(o.z-v.z)<20);
   const walkers=people.filter(o=>Math.abs(o.x-v.x)<19&&Math.abs(o.z-v.z)<19);
   // Probe the upcoming lane rather than the straight heading on winding roads, along the line the vehicle
   // is on now (to the right of its lane while it passes something).
   const lane=[],reach=v.width/2+.22;
   for(let d=v.length*.5;d<Math.min(end+v.length*.5,16);d+=.9){
    const p=shifted(pose(v.route,v.s+d),off);lane.push(p);
    const car=inside(p,player,reach)?{kind:'player',body:player,speed:playerSpeed}:player.parked&&inside(p,player.parked,reach)?{kind:'parked',body:player.parked,speed:0}:null;
    const other=car?null:nearby.find(o=>inside(p,o,reach)),walker=car||other?null:walkers.find(a=>distance(a,p)<reach+.4);
    if(car||other||walker){blocker=car??(other?{kind:'vehicle',body:other,speed:other.speed}:{kind:'walker',body:walker,speed:walker.speed??0});gap=d-v.length*.5;break;}
   }
   // Someone on a crossing path who will be in the lane when the vehicle arrives is stopped for too.
   for(const a of walkers){
    if(!a.route?.path)continue;
    const i=crossingAhead(a,lane,reach);
    if(i>=0&&i*.9<gap){gap=i*.9;blocker={kind:'walker',body:a,speed:a.speed??0};}
   }
   // Nose to nose with someone who is out of their lane passing, on a street too narrow to tuck in beside them (found
   // below): stay back, and back away while there is room, until they are through; further if they stand there
   // with no way on. Whoever is behind a vehicle doing that leaves it the room, and backs away too if already close.
   let hold=false,backOff=false;
   if(!v.pass&&blocker?.kind==='vehicle'){
    const b=blocker.body,same=Math.cos(b.heading-v.heading);
    if(same<-.3&&out(b)&&v.standoff===b.id){hold=true;backOff=gap<(b.speed<.1&&b.wait>PASS.standoffWait?PASS.standoffFar:PASS.standoff);}
    else if(same>.3&&b.facing){hold=gap<PASS.standoff+1.5;backOff=gap<PASS.standoff;}
   }
   v.facing=hold;
   if(!hold)v.standoff=null;
   if(hold){v.held=facing(blocker.body,v)?'oncoming':'queue';}
   else if(v.pass){
    // Back to the lane once past, if there is a space there (or after a while regardless: better to merge slowly than to stay out).
    if(v.s>v.pass.until){let home=true;for(let d=-v.length/2-.6;home&&d<=v.length/2+1;d+=.8){const q=pose(v.route,v.s+d);home=!(inside(q,player,reach)||(player.parked&&inside(q,player.parked,reach))||nearby.some(o=>inside(q,o,reach)));}
     // Not back in only to stop behind the next thing standing in the lane: carry on past it while this line is clear.
     if(home&&gap>7)for(let d=v.length/2+1.8;home&&d<=v.length/2+7;d+=.8){const q=pose(v.route,v.s+d);home=!((playerSpeed<PASS.stopped&&inside(q,player,reach))||(player.parked&&inside(q,player.parked,reach))||nearby.some(o=>o.speed<PASS.stopped&&inside(q,o,reach)));}
     if(home)v.pass=null;}
   }else if(blocker?.kind==='vehicle'&&(blocker.body.held==='pedestrian'||blocker.body.held==='waiting')){
    v.held='queue'; // the one in front is letting someone cross, or is about to go round: wait behind it
   }else if(blocker&&gap<3.6&&v.speed<(bike?3.2:.4)&&!v.route.turn){
    const here=pose(v.route,v.s),body=blocker.body,c=Math.cos(here.heading),sn=Math.sin(here.heading);
    const right=o=>-((o.x-here.x)*c-(o.z-here.z)*sn),ahead=o=>(o.x-here.x)*sn+(o.z-here.z)*c;
    // The obstacle's size across and along this lane: a car left at an angle takes up more of both.
    const turn=(body.heading??here.heading)-here.heading,ac=Math.abs(Math.cos(turn)),as=Math.abs(Math.sin(turn));
    const across=ac*(body.width??.6)+as*(body.length??.6),along=ac*(body.length??.6)+as*(body.width??.6);
    let offset=offsetToPass(v.width,across,right(body));const twoWay=!v.route.oneWay&&v.route.width>=4.6;
    // Move out until the probe that will steer the pass sees nothing of the obstacle, so it cannot strand itself alongside.
    for(let k=0;k<14;k++){let hit=false;for(let d=0;!hit&&d<=gap+v.length+along+2;d+=.3)hit=inside(shifted(pose(v.route,v.s+d),offset),body,reach+.1);if(!hit)break;offset+=.15;}
    const beside=(o,from,to)=>{for(let d=from;d<=to;d+=.8){const q=shifted(pose(v.route,v.s+d),o);if(index.clearance(q.x,q.z,2)<v.width/2+.2||inside(q,player,reach)||(player.parked&&inside(q,player.parked,reach))||nearby.some(n=>inside(q,n,reach)))return false;}return true;};
    // Nose to nose with someone who is out passing: tuck in towards the kerb as far as it takes, if the road has it.
    const passer=blocker.kind==='vehicle'&&out(body)&&Math.cos(body.heading-here.heading)<-.3;
    if(blocker.kind==='vehicle'&&Math.cos(body.heading-here.heading)<-.3){
     const need=(v.width+body.width)/2+.35-Math.abs(right(body)),kerb=(twoWay?.25:.5)*v.route.width-v.width/2-.1;
     if(need>0&&need<=kerb&&beside(-need,-v.length/2,v.length/2+2)){v.give=-need;v.giveUntil=time+5;}
     else if(need>0&&passer)v.standoff=body.id;
    }
    // Where the vehicle could be back in its lane: past the obstacle, and past any queue standing in front of it.
    const past=gap+v.length+along+1.5;let length=past+v.length/2+1,reentry=false;
    for(;length<=PASS.maxLength&&length<end-2;length+=3){
     const q=pose(v.route,v.s+length);
     if(!(inside(q,player,reach+.6)||nearby.some(o=>inside(q,o,reach+.6)))){reentry=true;break;}
    }
    // The space to the right has to be road, not a wall or people, all the way along.
    let open=true;
    for(let d=0;open&&d<=Math.min(length,PASS.maxLength);d+=1.5){const q=shifted(pose(v.route,v.s+d),offset);open=index.clearance(q.x,q.z,2)>=v.width/2+.2&&!walkers.some(a=>distance(a,q)<v.width/2+.7)&&
      !(body!==player&&inside(q,player,reach))&&!(player.parked&&body!==player.parked&&inside(q,player.parked,reach))&&!nearby.some(o=>o!==body&&o.speed<PASS.stopped&&inside(q,o,reach));}
    // Whoever is in that space or coming down it: the one who would arrive soonest.
    let oncoming=null;const abreast=(twoWay?.75:.5)*v.route.width-offset-v.width/2>=PASS.abreast;
    for(const o of [...nearby,...vehicles.filter(o=>!nearby.includes(o)&&o!==v),player]){
     if(o===body||o===v)continue;
     const along=ahead(o),speed=o===player?playerSpeed:o.speed??0;
     if(along<-2||along>PASS.lookahead)continue;
     // How far to the side it is, measured from the lane where it is: the street bends, so a straight line from here misplaces it.
     const at=pose(v.route,v.s+Math.max(0,along)),side=-((o.x-at.x)*Math.cos(at.heading)-(o.z-at.z)*Math.sin(at.heading));
     if(Math.abs(side-offset)>((o.width??1.8)+v.width)/2+.4)continue;
     const towards=Math.cos((o.heading??0)-here.heading)<-.3;
     if(towards&&o.facing&&o.standoff===v.id&&along>length)continue; // it is holding back to let this vehicle through
     if(towards&&abreast&&along>length)continue; // wide enough for it to come through beside the pass
     const item={distance:Math.max(0,along-(o.length??4)/2-v.length/2),speed:towards?Math.max(speed,(o.cruise??6)*.8):0}; // one that is pulling away will be at speed when it gets here
     if(!oncoming||item.distance/(item.speed+1)<oncoming.distance/(oncoming.speed+1))oncoming=item;
    }
    // Someone out passing is let through, never driven round: that way lies the kerb they are passing along.
    const choice=passer?{go:false,reason:'oncoming',horn:false}:passDecision({waited:v.wait,bike,blocker:{kind:blocker.kind,speed:blocker.speed,width:across,lateral:right(body)},own:v,
     room:open?roomRight(v.route.width,v.width,twoWay):0,passLength:length,oncoming,reentry,bend:bend>.5,offset});
    if(choice.go)v.pass={offset:choice.offset,until:v.s+past,speed:choice.speed,reason:choice.reason};
    else if(choice.horn&&time-(v.honked??-9)>HORN.gap)v.honked=v.honk=time;
    v.held=choice.reason;
   }else if(!blocker)v.held='';
   v.offset=off+clamp((v.pass?v.pass.offset:time<v.giveUntil?v.give:0)-off,-PASS.lateral*dt,PASS.lateral*dt);
   // Sideways only into open road: never into the player's car, parked or not, or another vehicle standing beside this one.
   if(v.offset!==off){
    const now={...shifted(pose(v.route,v.s),off),width:v.width,length:v.length},next={...shifted(pose(v.route,v.s),v.offset),width:v.width,length:v.length};
    const struck=o=>o&&touching(next,o,PASS.beside)&&!touching(now,o,PASS.beside);
    if(struck(player)||struck(player.parked)||nearby.some(struck))v.offset=off;
   }
   const target=hold?0:Math.min(limit,Math.sqrt(Math.max(0,gap-.8)*(wet?5:8)));
   v.braking=v.speed>target+.2;
   v.speed=clamp(target,v.speed-5*dt,v.speed+2.1*dt);
   let advance=Math.min(v.speed*dt,Math.max(0,gap-.55));
   if(advance===0)v.speed=0;
   if(backOff&&v.speed===0&&v.wait>PASS.standoffWait&&v.s>v.length){
    let room=true;
    for(let d=v.length/2+.4;room&&d<=v.length/2+1.6;d+=.4){const q=shifted(pose(v.route,v.s-d),off);room=!(inside(q,player,reach)||(player.parked&&inside(q,player.parked,reach))||nearby.some(o=>inside(q,o,reach))||walkers.some(a=>distance(a,q)<reach+.4));}
    if(room)advance=-PASS.retreat*dt;
   }
   v.reversing=advance<0;
   v.s+=advance;v.travel+=advance;
   Object.assign(v,shifted(pose(v.route,v.s),v.offset));
   // Nose out a little while pulling across, and back in while returning: only when rolling, and never enough to swing a long body's corner into what it is passing.
   if(v.offset!==off)v.heading-=clamp(Math.atan2((v.offset-off)/dt,Math.max(v.speed,2.2))*Math.min(1,v.speed/1.5),-.1,.1);
   v.wait=v.speed<.1?v.wait+dt:0;
   if(terrain){
    v.rotation=terrain.rotation(v.x,v.z,v.heading);v.restY=0;
    v.yOffset=terrain.height(v.x,v.z)+.04;v.groundY=v.yOffset;v.groundRotation=v.rotation;
   }
  }
  return {vehicles,people,time};
 }
 return {reset,step,lives};
}
