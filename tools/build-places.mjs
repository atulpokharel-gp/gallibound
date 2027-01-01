// One-off OSM importer for the Places layer.  Run: node tools/build-places.mjs [id ...]
// Data: © OpenStreetMap contributors, ODbL 1.0.  Offline at game runtime; this script is the only network user.
// Writes data/geo/places/<id>.json and data/geo/places/index.json.  Existing files are skipped unless --force.
import {readFile,writeFile,mkdir,access} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {dirname,join} from 'node:path';
import {buildingIndex,pointInPoly,distToPoly} from '../visual-v4/public/places.js';

export const HALF=280; // metres from centre to each edge (560 m square)
export const PLACES=[
 {id:'kathmandu-thamel',half:500,name:'Thamel, Kathmandu',country:'Nepal',lat:27.7154,lon:85.3123,blurb:'Tourist quarter: dense lanes, shops and guest houses.'},
 {id:'kathmandu-asan',name:'Asan Bazaar, Kathmandu',country:'Nepal',lat:27.70762,lon:85.31216,local:'असन',blurb:'The old market square where six lanes meet, and the bazaar around it.'},
 {id:'kathmandu-durbar',name:'Basantapur Durbar Square, Kathmandu',country:'Nepal',lat:27.7048,lon:85.3070,blurb:'Old royal square and temple plazas.'},
 {id:'kathmandu-boudha',name:'Boudhanath, Kathmandu',country:'Nepal',lat:27.7215,lon:85.3620,blurb:'Ring road around the great stupa.'},
 {id:'kathmandu-newroad',name:'New Road & Ratna Park, Kathmandu',country:'Nepal',lat:27.7040,lon:85.3140,blurb:'Wide commercial avenues in the city centre.'},
 {id:'patan-durbar',name:'Patan Durbar Square, Lalitpur',country:'Nepal',lat:27.6728,lon:85.3253,blurb:'Newar brick lanes and courtyards.'},
 {id:'bhaktapur-durbar',name:'Bhaktapur Durbar Square',country:'Nepal',lat:27.6722,lon:85.4298,blurb:'Medieval city, narrow brick streets.'},
 {id:'pokhara-lakeside',name:'Lakeside, Pokhara',country:'Nepal',lat:28.2096,lon:83.9590,blurb:'Phewa Lake promenade, cafes and hotels.'},
 {id:'pokhara-mahendrapul',name:'Mahendra Pul, Pokhara',country:'Nepal',lat:28.2150,lon:83.9856,blurb:'Pokhara town centre and bridge.'},
 {id:'butwal-centre',name:'Butwal Centre',country:'Nepal',lat:27.7004,lon:83.4658,blurb:'Terai trading town on the highway.'},
 {id:'janakpur-dham',name:'Janakpur Dham',country:'Nepal',lat:26.7288,lon:85.9260,blurb:'Temple town with a large pond ring road.'},
 {id:'biratnagar-centre',name:'Biratnagar Centre',country:'Nepal',lat:26.4525,lon:87.2718,blurb:'Eastern Terai city grid.'},
 {id:'chitwan-sauraha',name:'Sauraha, Chitwan',country:'Nepal',lat:27.5780,lon:84.4960,blurb:'Jungle-edge village streets.'},
 {id:'dhangadhi-chauraha',name:'Dhangadhi, Kailali',country:'Nepal',lat:28.7046,lon:80.5657,region:'Sudurpashchim',local:'धनगढी',blurb:'Kailali district, Far-Western Nepal.'},
 {id:'mahendranagar-centre',name:'Mahendranagar, Kanchanpur',country:'Nepal',lat:28.9707,lon:80.1792,region:'Sudurpashchim',local:'महेन्द्रनगर',blurb:'Kanchanpur district, Far-Western Nepal.'},
 {id:'dadeldhura-amargadhi',name:'Amargadhi, Dadeldhura',country:'Nepal',lat:29.29728,lon:80.59064,region:'Sudurpashchim',local:'अमरगढी',blurb:'Dadeldhura district, Far-Western Nepal.'},
 {id:'doti-dipayal',name:'Dipayal Silgadhi, Doti',country:'Nepal',lat:29.2498,lon:80.94397,region:'Sudurpashchim',local:'दिपायल सिलगढी',blurb:'Doti district, Far-Western Nepal.'},
 {id:'achham-mangalsen',name:'Mangalsen, Achham',country:'Nepal',lat:29.1412,lon:81.2568,region:'Sudurpashchim',local:'मंगलसेन',blurb:'Achham district, Far-Western Nepal.'},
 {id:'bajura-martadi',name:'Martadi, Bajura',country:'Nepal',lat:29.458,lon:81.47951,region:'Sudurpashchim',local:'मार्तडी',blurb:'Bajura district, Far-Western Nepal.'},
 {id:'bajhang-chainpur',name:'Chainpur, Bajhang',country:'Nepal',lat:29.55089,lon:81.19632,region:'Sudurpashchim',local:'चैनपुर',blurb:'Bajhang district, Far-Western Nepal.'},
 {id:'baitadi-gothalapani',name:'Gothalapani, Baitadi',country:'Nepal',lat:29.56083,lon:80.41898,region:'Sudurpashchim',local:'गोठलापानी',blurb:'Baitadi district, Far-Western Nepal.'},
 {id:'darchula-khalanga',name:'Khalanga, Darchula',country:'Nepal',lat:29.846,lon:80.542,region:'Sudurpashchim',local:'खलंगा',blurb:'Darchula district, Far-Western Nepal.'},
 {id:'delhi-chandni-chowk',name:'Chandni Chowk, Delhi',country:'India',lat:28.6562,lon:77.2300,blurb:'Old Delhi bazaar, extreme density.'},
 {id:'delhi-connaught',name:'Connaught Place, Delhi',country:'India',lat:28.6315,lon:77.2167,blurb:'Colonnaded circular market and avenues.'},
 {id:'mumbai-colaba',name:'Colaba, Mumbai',country:'India',lat:18.9220,lon:72.8330,blurb:'Seafront city streets near the Gateway.'},
 {id:'varanasi-ghats',name:'Dashashwamedh Ghat, Varanasi',country:'India',lat:25.3109,lon:83.0107,blurb:'Riverside lanes of the old city.'},
 {id:'jaipur-hawa-mahal',name:'Hawa Mahal, Jaipur',country:'India',lat:26.9239,lon:75.8267,blurb:'Pink City bazaars.'},
 {id:'kolkata-park-street',name:'Park Street, Kolkata',country:'India',lat:22.5535,lon:88.3513,blurb:'Colonial avenue and cross streets.'},
 {id:'bengaluru-mg-road',name:'MG Road, Bengaluru',country:'India',lat:12.9755,lon:77.6070,blurb:'Modern commercial grid.'},
 {id:'darjeeling-chowk',name:'Chowk Bazaar, Darjeeling',country:'India',lat:27.0410,lon:88.2627,blurb:'Hill town streets above the valley.'},
 {id:'agra-taj-ganj',name:'Taj Ganj, Agra',country:'India',lat:27.1670,lon:78.0420,blurb:'Lanes south of the Taj Mahal.'},
 {id:'udaipur-city-palace',name:'City Palace, Udaipur',country:'India',lat:24.5764,lon:73.6835,blurb:'Lakeside old town.'}
];

const R=6371008.8,rad=Math.PI/180;
export function projector(lat0,lon0){const mx=R*rad*Math.cos(lat0*rad),my=R*rad;return (lat,lon)=>[(lon-lon0)*mx,-(lat-lat0)*my];} // x east, z south
const r1=v=>Math.round(v*10)/10;
const DRIVE={motorway:8,motorway_link:6,trunk:8,trunk_link:6,primary:7.5,primary_link:6,secondary:7,secondary_link:5.5,tertiary:6.5,tertiary_link:5,unclassified:5,residential:5,living_street:4,service:3.5,track:3.5,pedestrian:3.5};
const FOOT={footway:1.8,path:1.5,steps:1.5,cycleway:2,pedestrian:3.5};
const clipSeg=(a,b,H)=>{let t0=0,t1=1;const dx=b[0]-a[0],dz=b[1]-a[1];for(const [p,q] of [[-dx,a[0]+H],[dx,H-a[0]],[-dz,a[1]+H],[dz,H-a[1]]]){if(p===0){if(q<0)return null;}else{const t=q/p;if(p<0){if(t>t1)return null;if(t>t0)t0=t;}else{if(t<t0)return null;if(t<t1)t1=t;}}}return [[a[0]+t0*dx,a[1]+t0*dz],[a[0]+t1*dx,a[1]+t1*dz]];};
export function clipLine(pts,H){const out=[];let cur=[];for(let i=1;i<pts.length;i++){const s=clipSeg(pts[i-1],pts[i],H);if(!s){if(cur.length>1)out.push(cur);cur=[];continue;}if(!cur.length)cur.push(s[0]);else if(Math.hypot(cur.at(-1)[0]-s[0][0],cur.at(-1)[1]-s[0][1])>.01){if(cur.length>1)out.push(cur);cur=[s[0]];}cur.push(s[1]);}if(cur.length>1)out.push(cur);return out;}
export function simplify(pts,eps){if(pts.length<3)return pts;const keep=new Uint8Array(pts.length);keep[0]=keep[pts.length-1]=1;const stack=[[0,pts.length-1]];while(stack.length){const [s,e]=stack.pop();let md=0,mi=-1;const a=pts[s],b=pts[e],dx=b[0]-a[0],dz=b[1]-a[1],L=Math.hypot(dx,dz)||1e-9;for(let i=s+1;i<e;i++){const d=Math.abs((pts[i][0]-a[0])*dz-(pts[i][1]-a[1])*dx)/L;if(d>md){md=d;mi=i;}}if(md>eps&&mi>0){keep[mi]=1;stack.push([s,mi],[mi,e]);}}return pts.filter((_,i)=>keep[i]);}
export function simplifyRing(pts,eps){ // closed ring given WITHOUT repeated first point; plain Douglas-Peucker collapses rings
 if(pts.length<4)return pts;let k=1,md=-1;for(let i=1;i<pts.length;i++){const d=Math.hypot(pts[i][0]-pts[0][0],pts[i][1]-pts[0][1]);if(d>md){md=d;k=i;}}
 const a=simplify(pts.slice(0,k+1),eps),b=simplify(pts.slice(k).concat([pts[0]]),eps);return a.slice(0,-1).concat(b.slice(0,-1));}
export const area=p=>Math.abs(p.reduce((v,q,i)=>{const n=p[(i+1)%p.length];return v+q[0]*n[1]-n[0]*q[1];},0))/2;
const centroid=p=>[p.reduce((s,q)=>s+q[0],0)/p.length,p.reduce((s,q)=>s+q[1],0)/p.length];
const hash=v=>{const str=String(v);let h=2166136261;for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}return h/4294967296;};
const num=v=>{if(typeof v!=='string')return null;const m=/^(\d+(?:\.\d+)?)\s*(?:m)?$/.exec(v.trim());return m?+m[1]:null;};

export function bboxFor(p,half=p.half??HALF){const dlat=half/111320,dlon=half/(111320*Math.cos(p.lat*rad));return {south:p.lat-dlat,north:p.lat+dlat,west:p.lon-dlon,east:p.lon+dlon};}
export function queryFor(b){const bb=`${b.south.toFixed(6)},${b.west.toFixed(6)},${b.north.toFixed(6)},${b.east.toFixed(6)}`;
 return `[out:json][timeout:90][maxsize:67108864];(way["highway"](${bb});way["building"](${bb});way["natural"="water"](${bb});way["waterway"~"^(river|stream|canal)$"](${bb});way["leisure"~"^(park|garden|pitch|playground)$"](${bb});way["landuse"~"^(grass|forest|recreation_ground|meadow|village_green)$"](${bb});way["natural"~"^(wood|scrub|grassland)$"](${bb});node["natural"="tree"](${bb}););out geom;`;}

export function relationQueryFor(b){const bb=`${b.south.toFixed(6)},${b.west.toFixed(6)},${b.north.toFixed(6)},${b.east.toFixed(6)}`;return `[out:json][timeout:60];relation["building"](${bb});out geom;`;}
export function normalize(raw,place,{half=place.half??HALF}={}){
 if(!Array.isArray(raw.elements)||raw.remark)throw Error('Incomplete Overpass response'+(raw.remark?': '+raw.remark:''));
 let skippedLarge=0;const proj=projector(place.lat,place.lon),roads=[],paths=[],buildings=[],water=[],waterways=[],green=[],trees=[];
 const pts=e=>(e.geometry||[]).filter(g=>g&&Number.isFinite(g.lat)&&Number.isFinite(g.lon)).map(g=>proj(g.lat,g.lon));
 const elements=[];for(const e of raw.elements){if(e.type==='relation'&&e.tags?.building&&Array.isArray(e.members)){e.members.filter(m=>m.type==='way'&&(m.role==='outer'||m.role==='')&&Array.isArray(m.geometry)).forEach((m,i)=>elements.push({type:'way',id:e.id*10+i,tags:e.tags,geometry:m.geometry}));}else elements.push(e);}
 for(const e of elements.sort((a,b)=>a.id-b.id)){const t=e.tags||{};
  if(e.type==='node'){if(t.natural==='tree'&&Number.isFinite(e.lat)){const p=proj(e.lat,e.lon);if(Math.abs(p[0])<half&&Math.abs(p[1])<half&&trees.length<400)trees.push([r1(p[0]),r1(p[1])]);}continue;}
  if(e.type!=='way'||!e.geometry)continue;const p=pts(e);if(p.length<2)continue;
  if(t.highway){if(t.bridge&&t.bridge!=='no'||t.tunnel&&t.tunnel!=='no'&&t.tunnel!=='building_passage'||(t.layer&&+t.layer!==0))continue;
   const drivable=DRIVE[t.highway]&&!(t.highway==='pedestrian'&&t.area==='yes')&&!['no','private'].includes(t.motor_vehicle),w=num(t.width)&&num(t.width)<=20?num(t.width):(DRIVE[t.highway]??FOOT[t.highway]);
   if(!w)continue;for(const seg of clipLine(p,half)){const s=simplify(seg,.35).map(q=>[r1(q[0]),r1(q[1])]);if(s.length<2)continue;const o={h:t.highway,w,p:s};if(t.name&&t.name.length<48)o.n=t.name;if(t.oneway==='yes')o.o=1;(drivable?roads:paths).push(o);}continue;}
  if(t.building&&t.building!=='no'){if(p.length<4||Math.hypot(p[0][0]-p.at(-1)[0],p[0][1]-p.at(-1)[1])>.05)continue;const poly=p.slice(0,-1);const c=centroid(poly);if(Math.abs(c[0])>half||Math.abs(c[1])>half)continue;const a=area(poly);if(a<9)continue;if(a>MAX_FOOTPRINT){skippedLarge++;continue;}
   const hv=num(t.height),lv=num(t['building:levels']);let h,hs;if(hv&&hv>=2&&hv<=300){h=hv;hs='osm height';}else if(lv&&lv>=1&&lv<=80){h=lv*3.2+1;hs='osm levels';}else{const u=hash(e.id);h=a>600?9+u*8:5.5+u*6;hs='estimated';}
   const ring=simplifyRing(poly,.25).map(q=>[r1(q[0]),r1(q[1])]);if(ring.length<3||area(ring)<9)continue;buildings.push({p:ring,h:r1(h),hs:hs==='estimated'?0:1});continue;}
  if(t.natural==='water'||t.water){if(p.length>=4){const poly=p.slice(0,-1);if(area(poly)>30){const ring=simplifyRing(poly,.8).map(q=>[r1(q[0]),r1(q[1])]);if(ring.length>=3)water.push({p:ring});}}continue;}
  if(t.waterway){for(const seg of clipLine(p,half))waterways.push({w:/river/.test(t.waterway)?12:t.waterway==='canal'?6:3,p:simplify(seg,.6).map(q=>[r1(q[0]),r1(q[1])])});continue;}
  if(t.leisure||t.landuse||t.natural){if(p.length>=4&&area(p.slice(0,-1))>40){const ring=simplifyRing(p.slice(0,-1),.8).map(q=>[r1(q[0]),r1(q[1])]);if(ring.length>=3)green.push({k:t.natural==='wood'||t.landuse==='forest'?'wood':'grass',p:ring});}}
 }
 return {roads,paths,buildings,water,waterways,green,trees,skippedLarge};
}

// Where OSM has few mapped footprints (many Indian old-city areas), add generated frontage lots so the place is not bare roads.
// Deterministic, labelled inf:1, never overlaps mapped buildings/roads/water/green. NOT real footprints.
export const INFILL_BELOW=400,MAX_FOOTPRINT=6000; // larger outlines are compounds/relations whose courtyards and streets are not captured
export function addInfill(n,{half=HALF,seed=1}={}){
 if(n.buildings.length>=INFILL_BELOW)return 0;const r=(()=>{let x=seed>>>0||1;return()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};})();
 const idx=buildingIndex({buildings:n.buildings}),placed=[],segs=[];
 for(const rd of n.roads)for(let i=1;i<rd.p.length;i++)segs.push([rd.p[i-1],rd.p[i],rd.w/2]);
 for(const rd of n.paths)for(let i=1;i<rd.p.length;i++)segs.push([rd.p[i-1],rd.p[i],rd.w/2]);
 const clearOfRoads=(x,z,extra)=>{for(const [a,b,h] of segs){const dx=b[0]-a[0],dz=b[1]-a[1],L2=dx*dx+dz*dz;let t=L2?((x-a[0])*dx+(z-a[1])*dz)/L2:0;t=Math.max(0,Math.min(1,t));if(Math.hypot(x-(a[0]+t*dx),z-(a[1]+t*dz))<h+extra)return false;}return true;};
 const inZone=(x,z,zones)=>zones.some(w=>pointInPoly(x,z,w.p));let added=0;
 for(const rd of n.roads){if(rd.w<3.4||rd.h==='pedestrian')continue;
  for(let i=1;i<rd.p.length;i++){const a=rd.p[i-1],b=rd.p[i],L=Math.hypot(b[0]-a[0],b[1]-a[1]);if(L<8)continue;const tx=(b[0]-a[0])/L,tz=(b[1]-a[1])/L,nx=-tz,nz=tx;
   for(let s=2;s<L-4;){const w=7+r()*6,d=7+r()*5;
    for(const side of [-1,1]){const off=rd.w/2+2.2+d/2,cx=a[0]+tx*(s+w/2)+nx*off*side,cz=a[1]+tz*(s+w/2)+nz*off*side;
     const pts=[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]].map(([u,v])=>[cx+tx*u+nx*v,cz+tz*u+nz*v]);
     if(pts.some(q=>Math.abs(q[0])>half-6||Math.abs(q[1])>half-6))continue;
     if(r()<.12)continue; // gaps / lanes between lots
     if([[cx,cz],...pts].some(q=>idx.clearance(q[0],q[1])<2))continue;
     if(![[cx,cz],...pts].every(q=>clearOfRoads(q[0],q[1],1.0)))continue;
     if(inZone(cx,cz,n.water)||inZone(cx,cz,n.green))continue;
     if(placed.some(q=>Math.abs(q[0]-cx)<(w+q[2])/2+.8&&Math.abs(q[1]-cz)<(d+q[3])/2+.8&&Math.hypot(q[0]-cx,q[1]-cz)<Math.max(w,q[2])*.9))continue;
     placed.push([cx,cz,w,d]);n.buildings.push({p:pts.map(q=>[r1(q[0]),r1(q[1])]),h:r1(5.5+r()*8),hs:0,inf:1});added++;}
    s+=w+.4+r()*1.2;}}}
 return added;
}
async function overpass(query){
 const endpoints=['https://overpass.openstreetmap.fr/api/interpreter','https://maps.mail.ru/osm/tools/overpass/api/interpreter','https://overpass.private.coffee/api/interpreter'];let last;
 for(let attempt=0;attempt<8;attempt++)for(const ep of endpoints){try{const res=await fetch(ep,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded','user-agent':'gallibound-local-game/0.1 (one-off import)'},body:'data='+encodeURIComponent(query),signal:AbortSignal.timeout(90000)});if(res.ok){const text=await res.text();return {text,raw:JSON.parse(text)};}last=Error(ep+' '+res.status);}catch(e){last=e;}await new Promise(r=>setTimeout(r,6000*(attempt+1)));}
 throw last;
}

const here=dirname(fileURLToPath(import.meta.url)),outDir=join(here,'..','data','geo','places'),rawDir=join(here,'..','backups','osm-raw'); // raw responses stay local, never served or published
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
 const args=process.argv.slice(2),force=args.includes('--force'),ids=args.filter(a=>!a.startsWith('--'));
 await mkdir(outDir,{recursive:true});const index=[];
 for(const place of PLACES){const file=join(outDir,place.id+'.json');let doc=null;
  const wanted=!ids.length||ids.includes(place.id);let exists=false;try{await access(file);exists=true;}catch{}
  if(exists&&(!wanted||!force)){doc=JSON.parse(await readFile(file,'utf8'));}
  else if(wanted){let cached=false;try{let text,raw;const half=place.half??HALF,rawFile=join(rawDir,place.id+(place.half?'-'+half:'')+'.json');try{text=await readFile(rawFile,'utf8');raw=JSON.parse(text);cached=!args.includes('--refetch');}catch{}
    if(!cached){const main=await overpass(queryFor(bboxFor(place,half+2)));await new Promise(r=>setTimeout(r,3000));const rel=await overpass(relationQueryFor(bboxFor(place,half+2)));raw={...main.raw,elements:[...main.raw.elements,...rel.raw.elements]};text=JSON.stringify(raw);await mkdir(rawDir,{recursive:true});await writeFile(rawFile,text);}
    const n=normalize(raw,place);const infill=addInfill(n,{half,seed:hash(place.id)*4294967296});
    if(n.roads.length<3||n.buildings.length<5)throw Error(`too sparse: ${n.roads.length} roads, ${n.buildings.length} buildings`);
    doc={schemaVersion:2,id:place.id,name:place.name,country:place.country,blurb:place.blurb,origin:{lat:place.lat,lon:place.lon},half,
     source:{attribution:'© OpenStreetMap contributors',copyrightUrl:'https://www.openstreetmap.org/copyright',license:'ODbL 1.0',licenseUrl:'https://opendatacommons.org/licenses/odbl/1.0/',endpoint:'Overpass API, one-off import',osmBaseTimestamp:raw.osm3s?.timestamp_osm_base??null,rawSha256:createHash('sha256').update(text).digest('hex')},
     infill:infill,skippedLarge:n.skippedLarge,heightNote:'Heights: OSM height/levels where tagged (hs=1), otherwise a labelled estimate (hs=0). Buildings with inf=1 are GENERATED frontage lots added where OSM has few mapped footprints; they are not real footprints. Terrain is supplied separately. Only closed outer building rings are supported. Water is visual only.',
     ...n};await writeFile(file,JSON.stringify(doc));console.log('wrote',place.id,`${infill} infill; ${n.roads.length}r ${n.paths.length}p ${n.buildings.length}b ${n.water.length}w ${n.green.length}g ${n.trees.length}t`);}
   catch(e){console.error('FAILED',place.id,e.message);}
   if(!cached)await new Promise(r=>setTimeout(r,8000));}
  if(doc)index.push({id:doc.id,name:doc.name,country:doc.country,region:place.region,local:place.local,blurb:doc.blurb,lat:doc.origin.lat,lon:doc.origin.lon,buildings:doc.buildings.length,roads:doc.roads.length});}
 await writeFile(join(outDir,'index.json'),JSON.stringify({schemaVersion:2,attribution:'© OpenStreetMap contributors, ODbL 1.0',places:index}));console.log('index',index.length,'places');
}
