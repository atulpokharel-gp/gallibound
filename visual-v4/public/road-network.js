// Two-way driving circuit, separate from the nearest-neighbour map-edge shortcuts.
// Each mapped row gives the two arch centres on one clear stretch of the OSM road
// (x,z metres), followed by the opening width. Recheck clearance when reimporting.
const roads={
 'dhangadhi-chauraha':[14.1,2.8,-120.57,139.03,8.5],
 'doti-dipayal':[-43.6,-33.7,65.96,-192.43,8],
 'achham-mangalsen':[40.1,-81.9,70.6,-36,5.5],
 'bajura-martadi':[-79.1,-163.2,-169.5,-243.5,8],
 'bajhang-chainpur':[125.82,166.2,195.08,227.2,5.5],
 'dadeldhura-amargadhi':[131.78,141.4,40.7,76.1,8],
 'baitadi-gothalapani':[-20.7,77.9,-5.19,16.52,5.5],
 'darchula-khalanga':[35.3,210.3,100.6,87.3,8],
 'mahendranagar-centre':[79.52,-89.3,69.09,102.64,5.5],
 'delhi-chandni-chowk':[96.64,-3.38,-91.68,-13.94,7],
 'delhi-connaught':[-8.2,14.59,-177.1,100.5,7.5],
 'jaipur-hawa-mahal':[21.4,57.67,69.53,-128.5,7.5],
 'udaipur-city-palace':[173.2,-71.37,183.82,29.88,7.5],
 'mumbai-colaba':[4.59,-108.84,-71.74,65.92,5.5],
 'bengaluru-mg-road':[69.81,128.09,-117.17,83.02,6],
 'kolkata-park-street':[9.6,-67.3,-40.12,114.46,7],
 'darjeeling-chowk':[53,118.8,75.9,25.6,5.5],
 'biratnagar-centre':[177.19,86.14,-10.14,42.03,4.7],
 'janakpur-dham':[85.2,-27.5,41.12,76.86,5.5],
 'varanasi-ghats':[21.2,223.3,38.02,50.69,5.5],
 'agra-taj-ganj':[186.81,7.14,185.15,-128.4,5.5],
 'butwal-centre':[-13.93,95.23,26.03,-90.28,8.5],
 'pokhara-lakeside':[-152.4,145.7,-192.53,-17.9,8],
 'pokhara-mahendrapul':[37.4,-96.7,0.36,92.18,8],
 'chitwan-sauraha':[-182.12,-127.32,-188.54,64.77,7.06],
 'bhaktapur-durbar':[70.1,4.6,39.7,51.03,4.7],
 'kathmandu-boudha':[180.4,119.14,-8.86,98,10.5],
 'kathmandu-thamel':[16.38,131.37,201.89,171.99,7.62],
 'kathmandu-asan':[203.6,54,210.1,-74,10.5],
 'kathmandu-newroad':[227.83,-77.27,238.1,115.39,10.5],
 'kathmandu-durbar':[240.96,-101.95,209.23,83.81,7.5],
 'patan-durbar':[-7.63,55.17,62.16,130.44,6.5],
};
export const circuit=['street',...Object.keys(roads),'pipal-danda'];
const gates=new Map();
const offsets=[-1,1];
for(const [i,id] of circuit.entries()){
 let ends;
 if(id==='street'){
  ends=[[0,120,0,10.65,69],[0,-26,Math.PI,10.65,42]];
 }else if(id==='pipal-danda'){
  ends=[[152,20,Math.PI/2,8,100],[0,-216,Math.PI,10.65,31]];
 }else{
  const [x,z,X,Z,width]=roads[id],heading=Math.atan2(X-x,Z-z);
  const reach=Math.hypot(X-x,Z-z)/2-4;
  ends=[[x,z,heading+Math.PI,width,reach],[X,Z,heading,width,reach]];
 }
 gates.set(id,ends.map(([x,z,heading,width,reach],j)=>({
  x,z,heading,width,reach,dx:Math.sin(heading),dz:Math.cos(heading),
  to:circuit[(i+offsets[j]+circuit.length)%circuit.length]
 })));
}
export const gatesFor=id=>gates.get(id)??[];
export const gateScale=gate=>gate.width/10.65;

export function along(gate,forward,side=0){
 return {x:gate.x+gate.dx*forward+gate.dz*side,z:gate.z+gate.dz*forward-gate.dx*side};
}

export function gatePosts(gate){
 const scale=gateScale(gate);
 return offsets.map(s=>({...along(gate,0,s*6*scale),y:2.5,width:1.35*scale,height:5,depth:1.65,yaw:gate.heading}));
}

export function gateArrival(id,from){
 const gate=gatesFor(id).find(g=>g.to===from);
 if(!gate)throw Error('Missing return gate from '+id+' to '+from);
 return {...along(gate,-18),heading:Math.atan2(-gate.dx,-gate.dz)};
}

// Midpoint of the signed road, so the default spawn and travel stop are on the route.
export function circuitStop(id){
 if(!roads[id])return null;
 const [a,b]=gatesFor(id);
 return {x:(a.x+b.x)/2,z:(a.z+b.z)/2,heading:b.heading};
}

// Intersect the swept path with the plane of the arch. Reverse gear also works.
export function crossedGate(gate,prev,p){
 const x=prev.x-gate.x,z=prev.z-gate.z,dx=p.x-prev.x,dz=p.z-prev.z;
 const step=dx*gate.dx+dz*gate.dz;
 if(step<=0)return false;
 const t=-(x*gate.dx+z*gate.dz)/step;
 return t>0&&t<=1&&Math.abs((x+t*dx)*gate.dz-(z+t*dz)*gate.dx)<gate.width/2;
}
