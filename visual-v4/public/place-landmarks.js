// Landmark placement for OSM places (pure maths, no Three). Real heritage sites are approximate WGS84 points;
// each snaps to the nearest OSM footprint within SNAP_M (so the model sits where the mapped building is) or
// stands free if the spot is open. Mapped buildings under the model are removed so nothing is drawn twice.
import {orientedBox} from './places.js';

export const SNAP_M=22,MIN_SNAP_AREA=40;
// type: stupa | pagoda | shikhara. size = nominal width (m); tiers/gold are style hints. Coordinates approximate.
export const LANDMARKS={
 'kathmandu-boudha':[{id:'boudhanath',name:'Boudhanath Stupa',type:'stupa',lat:27.7215,lon:85.362,size:76,free:true}],
 'kathmandu-durbar':[{id:'maju-deval',name:'Maju Deval',type:'pagoda',lat:27.7044,lon:85.3073,size:16,tiers:3}],
 'patan-durbar':[{id:'krishna-mandir',name:'Krishna Mandir',type:'shikhara',lat:27.6733,lon:85.3252,size:15}],
 'bhaktapur-durbar':[{id:'nyatapola',name:'Nyatapola Temple',type:'pagoda',lat:27.6717,lon:85.4290,size:14,tiers:5},
  {id:'vatsala',name:'Vatsala Durga Temple',type:'shikhara',lat:27.6721,lon:85.4284,size:11}],
 'varanasi-ghats':[{id:'kashi-vishwanath',name:'Kashi Vishwanath',type:'shikhara',lat:25.3109,lon:83.0107,size:11,gold:true}],
 'mumbai-colaba':[{id:'gateway-of-india',name:'Gateway of India',type:'arch',lat:18.9220,lon:72.8347,size:22}],
 'jaipur-hawa-mahal':[{id:'hawa-mahal',name:'Hawa Mahal',type:'palace',pink:true,lat:26.9239,lon:75.8267,size:42}],
 'udaipur-city-palace':[{id:'city-palace',name:'City Palace',type:'palace',lat:24.5764,lon:73.6835,size:60}],
 'kathmandu-newroad':[{id:'ghantaghar',name:'Ghantaghar clock tower',type:'tower',lat:27.7065,lon:85.3145,size:10}],
 'delhi-chandni-chowk':[{id:'sis-ganj',name:'Gurudwara Sis Ganj Sahib',type:'dome',gold:true,lat:28.6561,lon:77.2304,size:22}],
 'kolkata-park-street':[{id:'asiatic-society',name:'The Asiatic Society',type:'palace',lat:22.5543,lon:88.3516,size:38}],
 'bengaluru-mg-road':[{id:'st-patricks',name:"St Patrick's Church",type:'church',lat:12.9734,lon:77.6074,size:24}],
 'janakpur-dham':[{id:'janaki-mandir',name:'Janaki Mandir',type:'shikhara',lat:26.7288,lon:85.926,size:18}]
};

const area=p=>Math.abs(p.reduce((v,q,i)=>{const n=p[(i+1)%p.length];return v+q[0]*n[1]-n[0]*q[1];},0))/2;
const centroid=p=>[p.reduce((s,q)=>s+q[0],0)/p.length,p.reduce((s,q)=>s+q[1],0)/p.length];
export const toLocal=(place,lat,lon)=>[(lon-place.origin.lon)*111320*Math.cos(place.origin.lat*Math.PI/180),-(lat-place.origin.lat)*110540];

function roadDistance(place,x,z){let d=Infinity;for(const r of place.roads){const half=r.w/2;for(let i=1;i<r.p.length;i++){const a=r.p[i-1],b=r.p[i],dx=b[0]-a[0],dz=b[1]-a[1],L2=dx*dx+dz*dz||1,t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/L2));d=Math.min(d,Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz)-half);}}return d;}

// Returns resolved landmarks and removes covered OSM buildings from place.buildings. Safe to call once per loaded place.
export function applyLandmarks(place,table=LANDMARKS){
 if(place.landmarks)return place.landmarks;
 const out=[];
 for(const def of table[place.id]??[]){
  let [x,z]=toLocal(place,def.lat,def.lon);if(Math.abs(x)>place.half-30||Math.abs(z)>place.half-30)continue;
  let size=def.size,yaw=0,snapped=false;
  if(!def.free){let best=null,bd=SNAP_M;for(const b of place.buildings){if(area(b.p)<MIN_SNAP_AREA)continue;const c=centroid(b.p),d=Math.hypot(c[0]-x,c[1]-z);if(d<bd){bd=d;best=b;}}
   if(best){const box=orientedBox(best.p);if(box){x=box.x;z=box.z;yaw=box.yaw+(FACADE.has(def.type)&&box.depth>box.width?Math.PI/2:0);snapped=true;}}}
  let R=FACADE.has(def.type)?size*.17:size/2;
  const gap=roadDistance(place,x,z);if(gap<R){R=Math.max(0,gap-1.5);if(R<4)continue;if(!FACADE.has(def.type))size=2*R;} // never grow over a carriageway
  const removeR=def.type==='stupa'?R+4:R*1.15;
  const kept=place.buildings.filter(b=>{const c=centroid(b.p);if(Math.hypot(c[0]-x,c[1]-z)>removeR)return true;return false;});
  const removed=place.buildings.length-kept.length;place.buildings=kept;
  out.push({...def,x,z,yaw,size,R,snapped,removed});
 }
 place.landmarks=out;return out;
}

// Collision: stupa = octagon (two overlapping squares), others = one box. Height capped like other colliders.
const FACADE=new Set(['arch','palace']);
export function landmarkBoxes(l){
 if(FACADE.has(l.type)){const h=Math.min(30,l.size*.6);return [{x:l.x,y:h/2,z:l.z,width:l.size*.92,height:h,depth:l.size*.3,yaw:l.yaw}];}
 const h=l.type==='stupa'?14:Math.min(30,l.size*1.3);

 if(l.type==='stupa'){const s=l.R*2*Math.cos(Math.PI/8)*.96;return [0,Math.PI/4].map(yaw=>({x:l.x,y:h/2,z:l.z,width:s,height:h,depth:s,yaw}));}
 const s=l.size*.8;return [{x:l.x,y:h/2,z:l.z,width:s,height:h,depth:s,yaw:l.yaw}];
}

// Curated sites first, then OSM-derived candidates (data/geo/places/landmarks.json) at least 50 m from them; at most 3 per place.
export function mergeLandmarks(osm,curated=LANDMARKS){
 const out={};
 for(const id of new Set([...Object.keys(curated),...Object.keys(osm?.landmarks??osm??{})])){
  const list=[...(curated[id]??[])];
  for(const c of (osm?.landmarks??osm??{})[id]??[]){if(list.length>=3)break;if(list.some(k=>Math.hypot((k.lat-c.lat)*110540,(k.lon-c.lon)*98000)<50))continue;list.push(c);}
  out[id]=list;
 }
 return out;
}
