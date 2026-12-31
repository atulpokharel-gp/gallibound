// The connected GalliBound world: which maps link to which, and how a driver leaves one map and arrives in the next.
// Pure logic (no DOM/Three) so it is unit-tested. Links come from real geography: each map joins its 2 nearest neighbours and a
// minimum spanning tree guarantees everything is reachable. Distances/bearings use the places' real lat/lon.
import {gatesFor} from './road-network.js';
import {VILLAGE} from './pipal-danda.js';
import {pickSpawns} from './places.js';

export const STREET={id:'street',name:'Asan street (hand-built)',country:'Nepal',lat:27.7048,lon:85.3076};
export const GATE_MARGIN=12,GATE_MIN_SPEED=2,ARRIVE_DEPTH=[16,45],AVG_KMH=45,MAX_TRAVEL_MIN=300;
const R=6371,rad=d=>d*Math.PI/180;

export function distanceKm(a,b){const dLat=rad(b.lat-a.lat),dLon=rad(b.lon-a.lon),h=Math.sin(dLat/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dLon/2)**2;return 2*R*Math.asin(Math.sqrt(h));}
export function bearingDeg(a,b){const y=Math.sin(rad(b.lon-a.lon))*Math.cos(rad(b.lat)),x=Math.cos(rad(a.lat))*Math.sin(rad(b.lat))-Math.sin(rad(a.lat))*Math.cos(rad(b.lat))*Math.cos(rad(b.lon-a.lon));return (Math.atan2(y,x)*180/Math.PI+360)%360;}
export const sideOfBearing=b=>{const d=((b%360)+360)%360;return d>=315||d<45?'N':d<135?'E':d<225?'S':'W';};
export const OPPOSITE={N:'S',S:'N',E:'W',W:'E'};
// Game axes: x east, z south. Unit vector pointing OUT through a side.
export const OUT={N:[0,-1],S:[0,1],E:[1,0],W:[-1,0]};
export const travelMinutes=km=>Math.min(MAX_TRAVEL_MIN,Math.round(km/AVG_KMH*60));

export function buildGraph(places){
  // Keep the authored village out of the geographic nearest-neighbour calculation.
  const village=places.find(p=>p.id===VILLAGE.id);
  const nodes=[STREET,...places.filter(p=>p!==village).map(p=>({id:p.id,name:p.name,country:p.country,lat:p.lat,lon:p.lon,local:p.local,region:p.region}))],n=nodes.length;
  const d=(i,j)=>distanceKm(nodes[i],nodes[j]),set=new Set(),key=(i,j)=>i<j?i+'-'+j:j+'-'+i;
  for(let i=0;i<n;i++){const near=[...Array(n).keys()].filter(j=>j!==i).sort((a,b)=>d(i,a)-d(i,b)).slice(0,2);for(const j of near)set.add(key(i,j));}
  // Prim's MST over the full graph; add any MST edge that is not already linked, so the whole world is connected.
  const inT=new Set([0]);
  while(inT.size<n){let best=null;for(const i of inT)for(let j=0;j<n;j++)if(!inT.has(j)){const w=d(i,j);if(!best||w<best.w)best={i,j,w};}inT.add(best.j);set.add(key(best.i,best.j));}
  if(village){nodes.push(village);set.add(key(0,n));}
  const adj=new Map(nodes.map(x=>[x.id,[]]));
  for(const k of set){const [i,j]=k.split('-').map(Number),a=nodes[i],b=nodes[j],km=distanceKm(a,b);
    adj.get(a.id).push({to:b.id,km,bearing:bearingDeg(a,b),side:sideOfBearing(bearingDeg(a,b))});
    adj.get(b.id).push({to:a.id,km,bearing:bearingDeg(b,a),side:sideOfBearing(bearingDeg(b,a))});}
  // Include signed routes in the travel picker without redirecting geographical edge exits.
  for(const a of nodes)for(const {to} of gatesFor(a.id)){
    const b=nodes.find(n=>n.id===to);
    if(!b)continue;
    const existing=adj.get(a.id).find(e=>e.to===to);
    if(existing){existing.gate=true;continue;}
    const bearing=bearingDeg(a,b);
    adj.get(a.id).push({to,km:distanceKm(a,b),bearing,side:sideOfBearing(bearing),gate:true,gateOnly:true});
  }
  for(const list of adj.values())list.sort((x,y)=>x.km-y.km);
  return {nodes,byId:new Map(nodes.map(x=>[x.id,x])),adj,edges(id){return adj.get(id)??[];}};
}
export function reachable(graph,from='street'){const seen=new Set([from]),q=[from];while(q.length){const c=q.pop();for(const e of graph.edges(c))if(!seen.has(e.to)){seen.add(e.to);q.push(e.to);}}return seen;}

/** Which side of the map is the car leaving through? pos in metres, v in m/s (x east, z south). */
export function gateSide(pos,v,half,{margin=GATE_MARGIN,minSpeed=GATE_MIN_SPEED}={}){
  for(const [side,[ux,uz]] of Object.entries(OUT)){
    const depth=half-(pos.x*ux+pos.z*uz); // metres from that boundary
    if(depth<=margin&&v.x*ux+v.z*uz>=minSpeed)return side;
  }
  return null;
}
/** Neighbour to travel to when leaving through `side`; null when no road leads that way. */
export function pickExit(graph,id,side){
  const list=graph.edges(id).filter(e=>!e.gateOnly),ang=(b,s)=>{const t={N:0,E:90,S:180,W:270}[s];return Math.abs(((b-t+540)%360)-180);};
  const same=list.filter(e=>e.side===side);if(same.length)return same[0];
  const near=list.map(e=>({e,a:ang(e.bearing,side)})).filter(x=>x.a<=75).sort((x,y)=>x.a-y.a);
  return near[0]?.e??null;
}
/** Where to put the car when it arrives through `side` (it came out of the opposite side of the previous map). */
export function entrySpawn(place,colliders,side){
  const [ux,uz]=OUT[side],half=place.half;
  const spawns=pickSpawns(place,{count:600,spacing:6,colliders});
  const depthOf=s=>half-(s.x*ux+s.z*uz),lateral=s=>Math.abs(s.x*uz+s.z*ux);
  const ok=spawns.filter(s=>depthOf(s)>=ARRIVE_DEPTH[0]&&lateral(s)<half-25);
  const base=ok.length?ok:spawns.filter(s=>lateral(s)<half-25);
  const align=s=>Math.abs(Math.sin(s.heading)*ux+Math.cos(s.heading)*uz); // 1 = road runs straight out of the map
  const pool=base.filter(s=>align(s)>=.6).length?base.filter(s=>align(s)>=.6):base;
  if(!pool.length)return null;
  pool.sort((a,b)=>Math.abs(depthOf(a)-ARRIVE_DEPTH[0]-5)-Math.abs(depthOf(b)-ARRIVE_DEPTH[0]-5));
  const s=pool[0],hx=Math.sin(s.heading),hz=Math.cos(s.heading),inward=-(hx*ux+hz*uz)>=0;
  const heading=inward?s.heading:s.heading+Math.PI;
  return {x:s.x,z:s.z,heading:Math.atan2(Math.sin(heading),Math.cos(heading)),depth:depthOf(s)};
}

// Put the town stop on the first collision-checked road spawn, clear of the edge gates.
// The hand-built street has no mapped edges, so use its open market stretch.
export function travelStopSite(place,spawns){
 if(!place)return {x:0,z:38,heading:0};
 const {x,z,heading}=spawns[0];
 return {x,z,heading};
}
export function stopStatus(site,position,speed){
 const distance=Math.hypot(site.x-position.x,site.z-position.z);
 const near=distance<=6;
 return {distance,near,ready:near&&Math.abs(speed)<=2};
}

// A carried vehicle is restored in absolute world coordinates. Shift the chassis to
// the destination road surface before letting the suspension settle.
export function arrivalPose({x,z,heading},restY,terrain){
 return {
  position:{x,z,y:restY+(terrain?terrain.height(x,z)+.08:0)},
  rotation:terrain?.rotation(x,z,heading)??{x:0,y:Math.sin(heading/2),z:0,w:Math.cos(heading/2)}
 };
}
