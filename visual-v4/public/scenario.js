// A scenario is one evening started from one address: a place, an hour, a sky, a parked car and somewhere to go.
// This file is the rules only (no DOM, no Three.js): the definition, how fast the evening runs and what the sky
// does, what the player is asked to do next, and the saved trip that lets the same evening be picked up after a
// reload. trip.js plays it inside the game. Everyone and every business named here is fictional.
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),num=v=>Number.isFinite(v)?v:null;

export const SCENARIOS=Object.freeze({
 'thamel-after-rain':Object.freeze({
  id:'thamel-after-rain',title:'Thamel After Rain',place:'kathmandu-thamel',
  startMinute:16*60+50, // the lamps begin to come on at 17:00 (cinematic.js lightAt)
  // The afternoon-to-night stretch runs faster than the ordinary clock, so that evening falls within one sitting.
  pace:2.7,paceUntil:20*60+15,
  spawn:Object.freeze({x:77.55,z:-123.4,heading:0}),
  // The way in to the hand-built lane (Loom, Summit, Padma Spa, Pulse): a signed doorway on the east kerb of Amrit Marg.
  gate:Object.freeze({x:56.29,z:-44.37,face:-1.907,reach:2.6,label:'Loom lane'}),
  // Way points for the automated playthrough: the northbound (left-hand) lane of Amrit Marg, which is clear of
  // house corners all the way, ending at the kerb just short of the gate; then on north after dark.
  route:Object.freeze([[77.55,-123.4],[77.5,-117],[78.4,-111.6],[79.4,-102.6],[79.3,-93.3],[77.8,-84.5],[73.2,-76.2],[68.4,-68.6],[63.6,-61],[58,-53.8],[55.3,-47.9]]),
  onward:Object.freeze([[52.2,-39.4],[49.5,-31.9],[47.2,-24.4],[45.5,-16.6],[43.2,-8.8]]),
  // [clock minute, cloud, rain]: steady rain thins to drizzle, then a broken overcast, then a clearing night sky.
  sky:Object.freeze([[16*60+50,.86,.56],[17*60+40,.82,.36],[18*60+30,.72,.13],[19*60+15,.58,0],[20*60+15,.32,0],[22*60,.18,0]]),
  wetUntil:23*60 // the road stays wet long after the rain has gone
 })
});

export function scenarioOf(search){
 let id=null;try{id=new URLSearchParams(search).get('scenario');}catch{}
 return id&&Object.hasOwn(SCENARIOS,id)?SCENARIOS[id]:null;
}

const since=(def,minute)=>((minute-def.startMinute)%1440+1440)%1440; // minutes into the scenario's own day

// How many times faster than the ordinary clock this minute runs.
export function paceAt(def,minute){return since(def,minute)<since(def,def.paceUntil)?def.pace:1;}

// The scripted sky for this clock minute, in the shape weather.js presets have; null once the script has run out
// (the next day), when the map's own weather takes over again.
export function skyAt(def,minute){
 const t=since(def,minute),keys=def.sky,end=since(def,keys.at(-1)[0]);
 if(t>since(def,def.wetUntil))return null;
 if(t>=end)return {cloud:keys.at(-1)[1],rain:keys.at(-1)[2]};
 for(let i=1;i<keys.length;i++){
  const a=keys[i-1],b=keys[i],ta=since(def,a[0]),tb=since(def,b[0]);
  if(t<=tb){const k=clamp((t-ta)/(tb-ta),0,1);return {cloud:a[1]+(b[1]-a[1])*k,rain:a[2]+(b[2]-a[2])*k};}
 }
 return {cloud:keys[0][1],rain:keys[0][2]};
}
// Wet road for as long as the scripted evening lasts; undefined afterwards, so the weather decides again.
export function wetAt(def,minute){return since(def,minute)<=since(def,def.wetUntil)?true:undefined;}

// Time that passes while the driving world is paused behind the lane: the same clock, at the same pace.
export function minutesAway(def,minute,seconds,rate=.45){
 let left=clamp(seconds,0,3600),m=minute;
 while(left>0){
  const pace=paceAt(def,m),toSwitch=pace===1?Infinity:(since(def,def.paceUntil)-since(def,m))/(rate*pace),step=Math.min(left,Math.max(toSwitch,.001));
  m+=step*rate*pace;left-=step;
 }
 return m-minute;
}

export const blankSteps=()=>({engine:false,arrived:false,parked:false,lane:false,back:false,onward:false});

// What has been done so far only ever grows. facts: {engine,onFoot,inLane,carToGate,moved} as seen this frame.
export function advance(steps,facts){
 const s={...blankSteps(),...steps};
 if(facts.engine)s.engine=true;
 if(s.engine&&facts.carToGate<14)s.arrived=true;
 if(s.arrived&&facts.onFoot&&facts.carToGate<22)s.parked=true;
 if(facts.inLane)s.lane=true;
 if(s.lane&&facts.inLane===false&&facts.onFoot===false)s.back=true;
 if(s.back&&facts.engine&&facts.moved>30)s.onward=true;
 return s;
}

// The ordered list the tracker shows. bag is the lane's own record (player.thamel): visits, purchases, errand stage.
export function objectives(def,steps,bag,facts={}){
 const s={...blankSteps(),...steps},b=bag??{},seen=b.visited??{},items=b.items??{},stage=b.stage??0;
 const metres=v=>Number.isFinite(v)?Math.round(v)+' m':'';
 const list=[
  {id:'engine',done:s.engine,title:'Start the engine',hint:'Press E'},
  {id:'drive',done:s.arrived,title:'Drive up Amrit Marg to the Loom sign',hint:metres(facts.carToGate)+' ahead, on your left'},
  {id:'park',done:s.parked,title:'Park by the Loom sign and step out',hint:'Stop, then press F'},
  {id:'lane',done:s.lane,title:'Walk to the gold ring under the Loom sign',hint:facts.nearGate?'Press E to go in':metres(facts.footToGate)},
  {id:'loom',done:!!seen.loom&&(!!items.loom||stage>0),title:'Meet Milan at Loom',hint:'Buy the red hat or take his errand'},
  {id:'round',done:!!seen.summit&&!!seen.padma,title:'Call at Summit and Padma Spa',hint:'Keys 2 and 3 walk you there'},
  {id:'pulse',done:!!seen.pulse,title:'Find Roshan in the booth at Pulse',hint:'Key 4, between the ropes'},
  {id:'back',done:s.back,title:'Go back to your car',hint:facts.inLane?'Menu, then Return to drive':'F at the gold door marker'},
  {id:'onward',done:s.onward,title:'Drive on into the night',hint:facts.engine?'Follow Amrit Marg north':'Press E to start the engine'}
 ];
 const index=list.findIndex(o=>!o.done);
 return {list,index:index<0?list.length:index,total:list.length,current:index<0?null:list[index],complete:index<0};
}

// ---- The saved trip. It lives in the player's street save (player.trip), beside the wallet, purchases, errand and
// relationships that were already kept there, so one record holds the whole evening. Older saves have no trip.
const PART=/^[A-Za-z]{2,24}$/;
function cleanDamage(d){
 const parts={};
 if(d&&typeof d==='object'&&d.parts&&typeof d.parts==='object')for(const [k,v] of Object.entries(d.parts))if(PART.test(k)&&Number.isFinite(v))parts[k]=Math.round(clamp(v,0,100)*100)/100;
 return {parts,impactCount:clamp(Math.floor(num(d?.impactCount)??0),0,1e8)};
}
function cleanCar(car,limit){
 const p=car?.position,q=car?.rotation;
 if(!p||!q||typeof car.preset!=='string'||!/^[a-z-]{2,16}$/.test(car.preset))return null;
 if(![p.x,p.y,p.z,q.x,q.y,q.z,q.w].every(Number.isFinite)||Math.abs(p.x)>limit||Math.abs(p.z)>limit||Math.abs(p.y)>4000)return null;
 const m=Math.hypot(q.x,q.y,q.z,q.w);if(m<.5||m>1.5)return null;
 return {preset:car.preset,position:{x:p.x,y:p.y,z:p.z},rotation:{x:q.x/m,y:q.y/m,z:q.z/m,w:q.w/m},surface:car.surface==='wet'?'wet':'dry',damage:cleanDamage(car.damage)};
}
export function packTrip(def,{minute,day=0,car,steps,at=0},limit=520){
 const clean=cleanCar(car,limit);
 if(!clean||!Number.isFinite(minute))return null;
 return {v:1,id:def.id,minute:Math.round((((minute%1440)+1440)%1440)*100)/100,day:clamp(Math.floor(num(day)??0),0,1e6),car:clean,steps:{...blankSteps(),...steps},at:num(at)??0};
}
// Anything that is not a trip written by packTrip for this scenario reads as "no save": start the evening afresh.
export function readTrip(def,raw,limit=520){
 if(!raw||typeof raw!=='object'||raw.v!==1||raw.id!==def.id)return null;
 const minute=num(raw.minute);if(minute===null||minute<0||minute>=1440)return null;
 const packed=packTrip(def,{minute,day:raw.day,car:raw.car,steps:Object.fromEntries(Object.keys(blankSteps()).map(k=>[k,raw.steps?.[k]===true])),at:raw.at},limit);
 return packed;
}
export const headingOf=q=>Math.atan2(2*(q.x*q.z+q.w*q.y),1-2*(q.x*q.x+q.y*q.y));
