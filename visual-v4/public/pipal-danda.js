// A fictional side trip from Asan. The map pin is for the in-game clock and distance only.
import {validateGeometry} from './places.js';

export const VILLAGE={id:'pipal-danda',name:'Pipal Danda',country:'Nepal',lat:27.661,lon:85.3076};
const half=240;

function rect(x,z,w,d){
 return [[x-w,z-d],[x+w,z-d],[x+w,z+d],[x-w,z+d]];
}
export function createVillage(){
 const roads=[],buildings=[],trees=[],green=[],paths=[];
 function road(n,w,p){roads.push({h:'residential',n,w,p});}
 road('Pipal Danda Road',11,[[0,-240],[0,-140],[0,-60],[0,0],[0,20]]);
 const west=[[0,20],[-38,20],[-66,36],[-92,72],[-92,123],[-74,158],[-40,182],[0,188]];
 const mirror=p=>p.map(([x,z])=>[-x,z]);
 road('Patan Road',8,[[38,20],[170,20]]);
 road('Lake Circuit',9,[...west,...mirror(west).reverse().slice(1)]);
 road('Tea Garden Lane',8,[[-92,72],[-133,49],[-151,1],[-144,-46],[-100,-75],[-45,-75],[0,-60]]);
 const pond=Array.from({length:48},(_,i)=>{
  const t=i*Math.PI/24;
  return [62*Math.cos(t)*(1+.085*Math.sin(3*t)),105+55*Math.sin(t)];
 });
 paths.push({h:'footway',w:2.8,p:[...pond,pond[0]].map(([x,z])=>[x*1.17,105+(z-105)*1.16])});
 // The lakeside pavilion stands straight ahead where the road forks.
 buildings.push({p:rect(0,36,6,6),h:5,pavilion:true});
 for(const s of [-1,1]){
  for(const z of [-133,-116,-44,-28,-12,4]){
   buildings.push({p:rect(s*16,z,6,6),h:z<-50?3.5:6.5});
  }
  for(let i=0;i<4;i++)buildings.push({p:rect(s*(32+15*i),5,6,6),h:3.5+i%2*3});
  for(let i=0;i<5;i++)buildings.push({p:rect(s*111,66+16*i,6,6),h:3.5+i%2*3});
  for(const z of [-232,-204,-188,-172,-156,-96,-79,-54]){
   if(s===1||z!==-79)trees.push([s*10,z]);
  }
  for(let i=0;i<=18;i++)trees.push([s*(80+14*Math.sin(i*.8)),204-i*1.2]);
  for(let i=0;i<9;i++)green.push({k:'wood',p:rect(s*202,-212+52*i,35,24)});
  green.push({k:'wood',p:rect(s*86,-182,66,38)});
  for(let i=0;i<10;i++)trees.push([s*49,-135+i*5]);
 }
 for(let i=0;i<8;i++)buildings.push({p:rect(-129+i*14,-31,5,5),h:3.4});
 green.push({k:'grass',p:rect(-85,-32,47,28)},{k:'grass',p:rect(82,-71,51,61)});
 // Leave a clear, continuous footpath between the lake and its flowering trees.
 for(let i=0;i<48;i++){
  const [x,z]=pond[i],tx=x*1.29,tz=105+(z-105)*1.29;
  if(Math.abs(tx)>17&&i%2===0)trees.push([tx,tz]);
 }

 for(const side of [-1,1])for(const z of [-184,-167,-149,-101,-87,-54]){
  if(side===1||z!==-87)trees.push([side*24,z]);
 }
 const {lat,lon}=VILLAGE;
 return validateGeometry({...VILLAGE,origin:{lat,lon},half,roads,paths,buildings,green,trees,water:[{p:pond}],waterways:[]});
}

// Keep both the gateway and the lake level. The approach climbs to the market.
export function villageElevation(){
 const heights=[],spacing=10;
 for(let z=-half;z<=half;z+=spacing){
  const t=Math.min(1,Math.max(0,(z+180)/150));
  for(let x=-half;x<=half;x+=spacing){
   heights.push(16*t*t*(3-2*t)+Math.max(0,Math.abs(x)-155)*.16);
  }
 }
 return {half,spacing,places:{[VILLAGE.id]:{...VILLAGE,heights}}};
}
