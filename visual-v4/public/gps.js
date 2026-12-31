// Offline arcade navigation on the same polylines as the game. Local metres,
// not turn restrictions or bridge levels for real-world navigation.
import {circuit,gatesFor} from './road-network.js';

export function nextGate(id,destination){
 const i=circuit.indexOf(id),j=circuit.indexOf(destination);
 if(i<0||j<0||i===j)return null;
 const forward=(j-i+circuit.length)%circuit.length;
 return gatesFor(id)[forward<=circuit.length/2?1:0];
}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export function streetGraph(roads){
 const nodes=new Map(),lines=[];
 function vertex(x,z){
  const key=Math.round(x*10)+','+Math.round(z*10);
  if(!nodes.has(key))nodes.set(key,{x,z,edges:[]});
  return nodes.get(key);
 }
 for(const road of roads){
  if(road.h==='pedestrian'||road.h==='track')continue;
  for(let i=1;i<road.p.length;i++){
   const a=vertex(...road.p[i-1]),b=vertex(...road.p[i]);
   if(a===b)continue;
   lines.push({a,b,dx:b.x-a.x,dz:b.z-a.z,length:distance(a,b),road,cuts:[a,b]});
  }
 }
 // Split roads where the author or source data left a junction between vertices.
 for(let i=0;i<lines.length;i++){
  const a=lines[i];
  for(let j=0;j<i;j++){
   const b=lines[j],den=a.dx*b.dz-a.dz*b.dx;
   if(Math.abs(den)<1e-7)continue;
   const x=b.a.x-a.a.x,z=b.a.z-a.a.z,t=(x*b.dz-z*b.dx)/den,u=(x*a.dz-z*a.dx)/den;
   if(t<-.00001||t>1.00001||u<-.00001||u>1.00001)continue;
   const cross=vertex(a.a.x+a.dx*t,a.a.z+a.dz*t);
   if(t>0&&t<1)a.cuts.push(cross);
   if(u>0&&u<1)b.cuts.push(cross);
  }
 }
 const segments=[];
 for(const {a,cuts,road} of lines){
  cuts.sort((l,r)=>distance(a,l)-distance(a,r));
  for(let i=1;i<cuts.length;i++){
   const start=cuts[i-1],end=cuts[i];
   if(start===end)continue;
   const length=distance(start,end);
   start.edges.push({node:end,length});end.edges.push({node:start,length});
   segments.push({start,end,length,oneWay:!!road.o,width:road.w??6,name:road.n||road.h?.replaceAll('_',' ')||'Street'});
  }
 }
 function snap(p){
  let best=null;
  for(const segment of segments){
   const {start:a,end:b,length}=segment,dx=b.x-a.x,dz=b.z-a.z;
   const t=Math.min(1,Math.max(0,((p.x-a.x)*dx+(p.z-a.z)*dz)/(length*length)));
   const x=a.x+t*dx,z=a.z+t*dz,d=Math.hypot(p.x-x,p.z-z);
   if(!best||d<best.d)best={x,z,d,segment};
  }
  return best;
 }
 // Build a shortest-path tree only when a waypoint changes. Reuse it as the car moves.
 function destination(point){
  const target=snap(point);
  if(!target)return null;
  const cost=new Map(),next=new Map(),queue=new Set();
  for(const node of [target.segment.start,target.segment.end]){
   cost.set(node,distance(node,target));queue.add(node);
  }
  while(queue.size){
   let current;
   for(const node of queue)if(!current||cost.get(node)<cost.get(current))current=node;
   queue.delete(current);
   for(const {node,length} of current.edges){
    const c=cost.get(current)+length;
    if(c>=(cost.get(node)??Infinity))continue;
    cost.set(node,c);next.set(node,current);queue.add(node);
   }
  }
  return function pathFrom(p){
   const start=snap(p);
   if(start.segment===target.segment)return {points:[start,target],length:distance(start,target)};
   const {start:a,end:b}=start.segment;
   if(!cost.has(a))return null;
   const left=cost.get(a)+distance(start,a),right=cost.get(b)+distance(start,b);
   const points=[start];
   for(let n=left<right?a:b;n;n=next.get(n))points.push(n);
   points.push(target);
   return {points,length:Math.min(left,right)};
  };
 }
 return {snap,destination};
}


// The navigation display and patrols share a single graph per loaded district.
const graphs=new WeakMap();
export function districtGraph(place){
 if(!graphs.has(place))graphs.set(place,streetGraph(place.roads));
 return graphs.get(place);
}
