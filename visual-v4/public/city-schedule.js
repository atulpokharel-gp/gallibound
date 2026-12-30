export const ZONES=Object.freeze([
 {id:'home-south',name:'Old Town Homes',min:-32,max:6},
 {id:'market',name:'Asan Market',min:6,max:43},
 {id:'office',name:'Civic & Office Quarter',min:43,max:86},
 {id:'home-north',name:'Riverside Homes',min:86,max:134}
]);
export const zoneAt=z=>ZONES.find(q=>z>=q.min&&z<q.max)??(z< -32?ZONES[0]:ZONES.at(-1));
export const wrapMinutes=m=>((Math.floor(m)%1440)+1440)%1440;
export const dayPart=m=>{m=wrapMinutes(m);return m<360?'night':m<600?'morning':m<1020?'workday':m<1200?'evening':'night';};
export const clockText=m=>{m=wrapMinutes(m);return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');};
const profiles={
 police:{home:'home-south',work:'market',evening:'road',night:'market'},thief:{home:'home-north',work:'market',evening:'market',night:'market'},thug:{home:'home-north',work:'road',evening:'market',night:'home-north'},
 shopkeeper:{home:'home-south',work:'market',evening:'market',night:'home-south'},driver:{home:'home-north',work:'road',evening:'road',night:'home-north'},pedestrian:{home:'home-south',work:'market',evening:'home-south',night:'home-south'},mechanic:{home:'home-south',work:'office',evening:'home-south',night:'home-south'},vendor:{home:'home-north',work:'market',evening:'market',night:'home-north'},
 office_worker:{home:'home-south',work:'office',evening:'home-south',night:'home-south'},resident:{home:'home-north',work:'home-north',evening:'home-north',night:'home-north'},commuter:{home:'home-south',work:'office',evening:'road',night:'home-south'},guard:{home:'home-north',work:'office',evening:'office',night:'office'},manager:{home:'home-south',work:'office',evening:'home-south',night:'home-south'},nurse:{home:'home-north',work:'office',evening:'office',night:'home-north'},
 businessman:{home:'home-north',work:'office',evening:'market',night:'home-north'},it_worker:{home:'home-south',work:'office',evening:'home-south',night:'home-south'},tourist:{home:'home-south',work:'market',evening:'market',night:'home-south'},tempo_driver:{home:'home-south',work:'road',evening:'road',night:'home-south'},rickshaw_driver:{home:'home-north',work:'market',evening:'road',night:'home-north'},bus_driver:{home:'home-south',work:'road',evening:'road',night:'home-south'},bike_driver:{home:'home-north',work:'road',evening:'road',night:'home-north'}
};
// Bounded exterior sidewalk slots. These are fictional neighborhood locations, not modeled interiors.
const SLOTS={ 'home-south':[-29,-24,-18,-6,1],market:[9,18,27,36],office:[46,55,65,76,84],'home-north':[90,100,112,122,130],road:[-11,13,32,51,71,106] };
export function citySchedule(population,minute){const part=dayPart(minute),counts={};return population.map((p,index)=>{
 const spec=profiles[p.role]??profiles.pedestrian;let place=part==='night'?spec.night:part==='evening'?spec.evening:part==='morning'?(index%3===0?'road':spec.work):spec.work;
 const number=counts[place]??0;counts[place]=number+1;const slots=SLOTS[place],side=number%2? -1:1,slot=Math.floor(number/2)%slots.length;
 const visible=part!=='night'||['police','thief','guard','nurse','driver'].includes(p.role)||(index%4===0);
 const activity=part==='night'?'night route':part==='morning'?'morning errands':place==='office'?'workday route':place==='market'?'market route':place==='road'?'commute route':'residential route';
 return{id:p.id,place,activity,side,x:side*6.20,z:slots[slot],enabled:visible};
 });}
export function chooseVisible(actors,viewer,limit=5,radius=28){return actors.filter(a=>a.enabled&&Math.hypot(a.p.x-viewer.x,a.p.z-viewer.z)<=radius).sort((a,b)=>Math.hypot(a.p.x-viewer.x,a.p.z-viewer.z)-Math.hypot(b.p.x-viewer.x,b.p.z-viewer.z)).slice(0,limit);}
