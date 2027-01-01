import {sweptPedestrianContact} from './pedestrian-impact.js';
import {TRAFFIC_ROAD} from './traffic-sim.js';
import {gateArrival,gatesFor} from './road-network.js';
import {districtGraph} from './gps.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export const SPEED_LIMIT=Math.round(TRAFFIC_ROAD.speedLimit*3.6);

// Fictional roadside services. Reuse clear road spawns tested by the driving mode.
export function serviceSites(place,spawns=[]){
 const points=place.id==='street'?
  [{x:60,z:24,heading:0},{x:-56,z:62,heading:Math.PI}]:
  [...spawns.slice(1),...gatesFor(place.id).map(g=>gateArrival(place.id,g.to)),...spawns].filter(p=>!p.scenic);
 const origin=spawns[0]??points[0],route=districtGraph(place).destination(origin);
 const connected=points.filter(p=>route?.(p));
 const pool=connected.length>=2?connected:points;
 const far=p=>pool.reduce((best,q)=>distance(q,p)>distance(best,p)?q:best);
 const hospital=far(origin),station=far(hospital);
 return [{...hospital,kind:'hospital',label:'Hospital'},{...station,kind:'station',label:'Police station'}];
}

function crossedRed(a,b,signal){
 if(signal!=='red')return false;
 const {crosswalkZ,stopOffset}=TRAFFIC_ROAD;
 for(const sign of [-1,1]){
  const line=sign*crosswalkZ-stopOffset;
  const front=p=>p.z*sign+Math.abs(Math.cos(p.heading))*p.length/2;
  if(front(a)<line&&front(b)>=line&&Math.abs(b.x)<5.8)return true;
 }
 return false;
}

// Use the same moving rectangle and pedestrian capsule as the on-foot impact system.
// Split fast movement into short sweeps, never sweeping a reset across the map.
function hitPerson(a,b,from,to,dt){
 const steps=Math.ceil(distance(a,b)/2),angle=Math.atan2(Math.sin(b.heading-a.heading),Math.cos(b.heading-a.heading));
 const at=(p,q,t)=>({x:p.x+(q.x-p.x)*t,z:p.z+(q.z-p.z)*t});
 const car=t=>({...a,...at(a,b,t),heading:a.heading+angle*t});
 for(let i=0;i<steps;i++){
  const lo=i/steps,hi=(i+1)/steps;
  if(sweptPedestrianContact(car(lo),car(hi),at(from,to,lo),at(from,to,hi),dt))return true;
 }
 return false;
}
export function createPolice(onHit=()=>{}){
 let map,graph,previous,people=new Map(),units=[],level=0,reason='',outcome=null,health=100;
 let clock=0,speeding=0,wrongWay=0,clearTime=0,held=0,dispatch=0,repath=0,route=null,nearest=Infinity;
 const cooldown=new Map();
 function changeMap(place){
  if(place===map)return;
  map=place;graph=districtGraph(place);units=[];dispatch=level?1:0;repath=0;route=null;
  resetTracking();
 }
 function resetTracking(){
  previous=null;people.clear();speeding=wrongWay=held=0;nearest=Infinity;
 }
 function report(label,stars,interval){
  if(clock<(cooldown.get(label)??0))return false;
  cooldown.set(label,clock+interval);reason=label;
  level=Math.min(5,level+stars);clearTime=0;return true;
 }
 function enforce(dt,car,crowd,signal){
  const moved=previous?distance(previous,car):0;
  if(previous&&previous.id===car.id&&moved<dt*60+.3){
   const kmh=car.speed*3.6;
   speeding=kmh>SPEED_LIMIT+1?speeding+dt:0;
   if(speeding>=1.2)report('Speeding',1,9);
   if(map.id==='street'&&crossedRed(previous,car,signal))report('Red light',1,4);
   if(moved>.02&&kmh>7){
    const snap=graph.snap(car),s=snap?.segment;
    const against=s?.oneWay&&snap.d<s.width/2+.5&&
     ((car.x-previous.x)*(s.end.x-s.start.x)+(car.z-previous.z)*(s.end.z-s.start.z))<-.65*moved*s.length;
    wrongWay=against?wrongWay+dt:0;
    if(wrongWay>=1.1)report('Wrong way',1,8);
   }else wrongWay=0;
   if(moved>.03)for(const p of crowd){
    if(distance(p,car)>moved+car.length+1)continue;
    const old=people.get(p.id??p)??p;
    if(hitPerson(previous,car,old,p,dt)){if(report('Pedestrian hit',3,1))onHit(p);break;}
   }
  }else speeding=wrongWay=0;
  previous={...car};
  people=new Map(crowd.map(p=>[p.id??p,{x:p.x,z:p.z}]));
 }
 function dispatchCar(player,traffic){
  const start=player.heading+Math.PI+units.length*2.3;
  for(let i=0;i<16;i++){
   const a=start+i*2.4,r=i<9?38:24;
   const p=graph.snap({x:player.x+r*Math.sin(a),z:player.z+r*Math.cos(a)});
   if(!p||p.d>18||distance(p,player)<16||units.some(u=>distance(u,p)<10)||traffic.some(v=>distance(v,p)<5))continue;
   const path=route?.(p);
   if(!path||path.length>110)continue;
   units.push({id:'patrol-'+units.length,type:'sedan',width:1.85,height:1.5,length:4.35,
    x:p.x,z:p.z,heading:Math.atan2(player.x-p.x,player.z-p.z),speed:0,kind:'patrol'});
   return;
  }
 }
 function pursue(dt,player,traffic,foot){
  repath-=dt;dispatch-=dt;
  if(repath<=0){route=graph.destination(player);repath=.45;}
  if(units.length<Math.ceil(level/2)&&dispatch<=0){dispatch=2;dispatchCar(player,traffic);}
  nearest=Infinity;
  for(const unit of units){
   const path=route?.(unit),range=distance(unit,player);
   if(!path){unit.speed=0;continue;}
   const gap=Math.max(path.length,range);
   nearest=Math.min(nearest,gap);
   const stop=foot?3.8:5.6;
   const next=path.points.find(p=>distance(unit,p)>.18);
   unit.speed=next?Math.min(unit.speed+dt*6,12+level*2,Math.max(0,(gap-stop)*2)):0;
   if(!unit.speed)continue;
   const step=Math.min(distance(unit,next),unit.speed*dt);
   const heading=Math.atan2(next.x-unit.x,next.z-unit.z);
   const x=unit.x+Math.sin(heading)*step,z=unit.z+Math.cos(heading)*step;
   if(units.some(other=>other!==unit&&distance(other,{x,z})<5)){unit.speed=0;continue;}
   Object.assign(unit,{x,z,heading});
  }
  if(nearest>55){
   clearTime+=dt;
   if(clearTime>=12){
    level--;clearTime=0;units.length=Math.min(units.length,Math.ceil(level/2));
    if(!level){reason='';health=100;cooldown.clear();}
   }
  }else clearTime=0;
  held=nearest<9&&(foot||player.speed<2)?held+dt:0;
  if(level>=3&&nearest<14)health=Math.max(0,health-dt*(9+level*2));
  if(health<=0)outcome='defeated';
  else if(held>=3)outcome='arrested';
 }
 function step(dt,{place,player,foot=false,crowd=[],traffic=[],signal=null}){
  if(outcome||!(dt>0))return;
  changeMap(place);dt=Math.min(.1,dt);clock+=dt;
  if(foot){previous=null;speeding=wrongWay=0;}
  else enforce(dt,player,crowd,signal);
  if(level)pursue(dt,player,traffic,foot);
 }
 function recover(){
  units=[];level=clearTime=0;health=100;reason='';outcome=null;cooldown.clear();route=null;dispatch=repath=0;resetTracking();
 }
 return {step,recover,resetTracking,changeMap,
  // On-foot offences reported by the street game.
  incident(label,stars=1){if(!outcome&&graph)report(String(label),Math.max(1,Math.min(3,stars|0)),0);},
  knockout(label='Knocked out'){if(!outcome){if(!reason)reason=String(label);health=0;outcome='defeated';}},
  surrender(){if(level&&!outcome)outcome='arrested';},
  get units(){return units;},get outcome(){return outcome;},
  snapshot(){return {level,reason,health,held,clearTime,nearest:Number.isFinite(nearest)?nearest:null,outcome,units:units.length};}};
}

