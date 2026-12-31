// Hand-built Kathmandu-inspired extension. All dimensions in metres, +z south.
// These centre lines drive rendering, solid lots, the radar and GPS together.
export const junction=z=>Math.abs(z)<8||Math.abs(z-86)<8;
export function createQuarter(){
 const roads=[],buildings=[],green=[],water=[],trees=[];
 function road(n,w,...p){roads.push({n,w,p,h:w>=10?'primary':'residential'});}
 road('Asan Street',11.5,[0,-26],[0,0],[0,38],[0,86],[0,120]);
 road('Bazaar Road',11,[-212,-43],[-160,-15],[-110,0],[-56,0],[0,0],[60,0],[126,-14],[184,-12],[218,14]);
 road('Temple Road',11,[-216,106],[-152,98],[-101,86],[-56,86],[0,86],[60,86],[118,86],[181,106],[209,124]);
 road('Ring Road',13,[-212,-43],[-195,-120],[-152,-186],[-68,-213],[21,-218],[94,-205],[162,-174],[203,-117],[218,14],[220,66],[209,124],[163,185],[70,214],[-6,220],[-92,209],[-166,183],[-216,106],[-222,29],[-212,-43]);
 road('Garden Marg',9,[-195,-120],[-130,-106],[-70,-95],[0,-90],[67,-102],[139,-118],[203,-117]);
 road('Tundikhel Lane',8,[-152,-186],[-130,-106],[-110,0],[-101,86],[-92,151],[-92,209]);
 road('Hiti Lane',7,[-68,-213],[-70,-95],[-56,0],[-56,42],[-56,86],[-43,151],[-6,220]);
 road('Courtyard Lane',7,[-160,-15],[-159,42],[-152,98],[-166,183]);
 road('Potters Lane',7,[-222,29],[-159,42],[-106,42],[-56,42]);
 road('Museum Marg',9,[21,-218],[0,-90],[-56,0]);
 road('School Road',8,[94,-205],[67,-102],[60,0],[60,42],[60,86],[68,158],[70,214]);
 road('Lakeside Drive',10,[162,-174],[139,-118],[126,-14],[118,86],[123,141],[163,185]);
 road('East Market',7,[184,-12],[181,106]);
 road('Mill Road',7,[60,42],[122.64,42],[181,42],[220,66]);
 road('South Road',9,[-166,183],[-92,151],[-43,151],[0,155],[68,158],[123,141],[209,124]);
 road('Sunset Lane',7,[0,155],[-6,220]);
 road('North Bazaar',7,[-152,-186],[-79,-155],[9,-154],[81,-155],[162,-174]);
 const rect=(x,z,w,d)=>[[x-w/2,z-d/2],[x+w/2,z-d/2],[x+w/2,z+d/2],[x-w/2,z+d/2]];
 const parks=[[-99,-66,33,49],[31,-51,33,47],[93,16,33,27],[-34,116,23,28],[98,175,30,26],[-183,66,31,29]];
 for(const [x,z,w,d] of parks){
  green.push({p:rect(x,z,w,d)});
  for(let i=-1;i<=1;i++)for(const side of [-1,1])trees.push([x+i*w*.36,z+side*d*.35]);
 }
 // Pond within a public garden, surrounded by a clear roadside perimeter.
 water.push({p:rect(-99,-66,21,22)});
 const segments=roads.flatMap(r=>r.p.slice(1).map(([x,z],i)=>{
  const [a,b]=r.p[i],u=x-a,v=z-b;
  return {a,b,u,v,sq:u*u+v*v,w:r.w};
 }));
 let seed=7391;
 const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
 for(let x=-224;x<=224;x+=14)for(let z=-224;z<=224;z+=14){
  if(Math.abs(x)<24&&z>=-45&&z<=148)continue;
  if(parks.some(([a,b,w,d])=>Math.abs(x-a)<w/2+7&&Math.abs(z-b)<d/2+7))continue;
  let clearance=Infinity;
  for(const {a,b,u,v,sq,w} of segments){
   const t=Math.max(0,Math.min(1,((x-a)*u+(z-b)*v)/sq));
   clearance=Math.min(clearance,Math.hypot(x-a-u*t,z-b-v*t)-w/2);
  }
  if(clearance<7)continue;
  if(rand()<.1){trees.push([x,z]);continue;}
  const size=Math.min(12,1.34*(clearance-.5));
  const w=size*(.8+.2*rand()),d=size*(.8+.2*rand()),h=3.1*(2+Math.floor(rand()*4));
  buildings.push({p:rect(x,z,w,d),x,z,w,d,h});
 }
 return {id:'street',name:'Asan Street',half:248,roads,buildings,water,green,trees,paths:[],waterways:[]};
}

// Reuse the street renderer's batches, materials and collision world.
export function buildQuarter(city,B,materials,obstacles){
 const {asphalt,edge,paint,grass,water,facades,roof,wood,leaf}=materials;
 for(const [index,{p,w}] of city.roads.entries()){
  if(!index)continue; // The original high-detail street already exists.
  for(let i=1;i<p.length;i++){
   const [a,b]=p[i-1],[x,z]=p[i],dx=x-a,dz=z-b,l=Math.hypot(dx,dz),yaw=Math.atan2(dx,dz);
   B(edge,(x+a)/2,-.026,(z+b)/2,w+2.6,.065,l+4,yaw);
   B(asphalt,(x+a)/2,.013+index*.00055,(z+b)/2,w,.024,l+2.8,yaw);
   if(w>=9)for(let s=7;s<l-5;s+=6)B(paint,a+dx*s/l,.041,b+dz*s/l,.14,.012,2.9,yaw);
  }
 }
 for(const {x,z,w,d,h} of city.buildings){
  B(facades[Math.floor(Math.abs(x*13+z*7)/14)%facades.length],x,h/2,z,w,h,d);
  B(roof,x,h+.1,z,w+.5,.24,d+.5);
  obstacles.push({x,y:h/2,z,width:w,height:h,depth:d});
 }
 for(const [areas,m,y] of [[city.green,grass,.012],[city.water,water,.034]])for(const {p} of areas){
  const [a,b]=p[0],[x,z]=p[2];B(m,(x+a)/2,y,(z+b)/2,x-a,.02,z-b);
 }
 for(const [x,z] of city.trees){
  B(wood,x,1.5,z,.44,3,.44);
  B(leaf,x,3.9,z,3.7,3.6,3.7,.65);B(leaf,x,5,z,3,3,3);
 }
 for(const side of [-1,1])for(const axis of [0,1]){
  const x=axis?side*245:0,z=axis?0:side*245,width=axis?2:490,depth=axis?490:2;
  B(edge,x,.75,z,width,1.5,depth);obstacles.push({x,y:.75,z,width,height:1.5,depth});
 }
}
