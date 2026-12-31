import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {validatePlace,orientedBox,decomposeFootprint,boxPolygon,buildColliders,pickSpawns,buildingIndex,pointInPoly,nearestRoadName,mapTransform,placeSummary,MAX_COLLIDERS} from '../public/places.js';
import {createVehicleSimulation} from '../public/vehicle-physics.js';

const dir=new URL('../../data/geo/places/',import.meta.url);
const files=(await readdir(dir)).filter(f=>f.endsWith('.json')&&f!=='index.json'&&f!=='landmarks.json'&&f!=='pois.json');
const places=await Promise.all(files.map(async f=>JSON.parse(await readFile(new URL(f,dir),'utf8'))));
const index=JSON.parse(await readFile(new URL('index.json',dir),'utf8'));
const run=(s,n,input={},dt=1/60)=>{for(let i=0;i<n;i++)s.step(dt,input);return s.getSnapshot();};
async function use(fn,opts={}){const s=await createVehicleSimulation(opts);try{await fn(s);}finally{s.dispose();}}

test('shipped places: many real locations in both countries, all valid and attributed',()=>{
 assert.ok(places.length>=15,'only '+places.length+' places');
 const ids=new Set(places.map(p=>p.id));
 for(const must of ['kathmandu-thamel','pokhara-lakeside','patan-durbar','bhaktapur-durbar','delhi-connaught','varanasi-ghats','jaipur-hawa-mahal','mumbai-colaba'])assert.ok(ids.has(must),'missing '+must);
 assert.ok(places.filter(p=>p.country==='Nepal').length>=8);assert.ok(places.filter(p=>p.country==='India').length>=6);
 for(const p of places){validatePlace(p);assert.equal(p.id+'.json',files.find(f=>f===p.id+'.json'));assert.match(p.source.rawSha256,/^[0-9a-f]{64}$/);}
 assert.deepEqual(index.places.map(p=>p.id).sort(),[...ids].sort());
 assert.match(index.attribution,/OpenStreetMap contributors/);
});

test('validatePlace rejects missing attribution, bad schema and malformed geometry',()=>{
 const base=places[0];
 assert.throws(()=>validatePlace({...base,source:{...base.source,license:'proprietary'}}),/attribution/);
 assert.throws(()=>validatePlace({...base,schemaVersion:1}),/schema/);
 assert.throws(()=>validatePlace({...base,buildings:[{p:[[0,0],[1,NaN],[2,2]],h:5}]}),/building/i);
 assert.throws(()=>validatePlace({...base,roads:[{h:'residential',w:5,p:[[0,0],[9999,0]]}]}),/road/i);
 assert.throws(()=>validatePlace(null),/schema/);
});

test('orientedBox recovers size, centre and yaw of a rotated rectangle',()=>{
 const th=.6,c=Math.cos(th),s=Math.sin(th),rect=[[-6,-2],[6,-2],[6,2],[-6,2]].map(([x,z])=>[10+x*c-z*s,-4+x*s+z*c]);
 const b=orientedBox(rect);assert.ok(Math.abs(b.x-10)<1e-6&&Math.abs(b.z+4)<1e-6);
 const [w,d]=[b.width,b.depth].sort((a,e)=>e-a);assert.ok(Math.abs(w-12)<1e-6&&Math.abs(d-4)<1e-6);
 assert.ok(Math.abs(b.yaw)<=Math.PI+1e-9);
});

test('every place yields bounded, finite colliders that physics accepts, with a perimeter wall',async()=>{
 for(const p of places){const c=buildColliders(p);assert.ok(c.boxes.length<=MAX_COLLIDERS&&c.boxes.length>10,p.id);
  for(const b of c.boxes)assert.ok(['x','y','z','width','height','depth','yaw'].every(k=>Number.isFinite(b[k]))&&b.width>0&&b.height>0&&b.depth>0,p.id);
  assert.ok(c.boxes.filter(b=>b.height===4&&b.yaw===0&&(b.width>=2*p.half||b.depth>=2*p.half)).length>=4,'perimeter '+p.id);}
 const p=places.find(x=>x.id==='kathmandu-thamel'),c=buildColliders(p);await use(s=>{assert.ok(run(s,30).position.y>.5);},{obstacles:c.boxes,spawn:{x:0,z:0,y:1.2},groundSize:700});
});

test('every place has clear, central, road-aligned spawn points away from every collider and building',()=>{
 for(const p of places){const c=buildColliders(p),sp=pickSpawns(p,{count:6,colliders:c.boxes});assert.ok(sp.length>=3,p.id+' has '+sp.length+' spawns');
  const solid=c.boxes.slice(0,-4),cidx=buildingIndex({buildings:solid.map(b=>({p:boxPolygon(b),h:b.height}))}),bidx=buildingIndex(p);
  for(const s of sp){assert.ok(Math.abs(s.x)<p.half-20&&Math.abs(s.z)<p.half-20,p.id);assert.ok(cidx.clearance(s.x,s.z)>=2.6,p.id+' spawn too close to a collider');assert.ok(bidx.clearance(s.x,s.z)>=2.6,p.id+' spawn too close to a building');}
  for(let i=0;i<sp.length;i++)for(let j=i+1;j<sp.length;j++)assert.ok(Math.hypot(sp[i].x-sp[j].x,sp[i].z-sp[j].z)>=35);}
});

test('colliders hug footprints: no giant boxes, tight area ratio, notches of L-shapes stay open',()=>{
 const L=[[0,0],[20,0],[20,5],[5,5],[5,30],[0,30]],boxes=decomposeFootprint(L),polys=boxes.map(boxPolygon);
 assert.ok(boxes.length>=2);assert.ok(!polys.some(q=>pointInPoly(15,20,q)),'notch of the L must not be covered');assert.ok(polys.some(q=>pointInPoly(2.5,25,q))&&polys.some(q=>pointInPoly(15,2.5,q)),'arms must be covered');
 for(const p of places){const c=buildColliders(p),solid=c.boxes.slice(0,-4);let polyA=0;for(const b of p.buildings){polyA+=Math.abs(b.p.reduce((v,q,i)=>{const n=b.p[(i+1)%b.p.length];return v+q[0]*n[1]-n[0]*q[1];},0))/2;assert.ok(polyA>0);}
  const boxA=solid.reduce((s,b)=>s+b.width*b.depth,0);assert.ok(boxA/polyA<1.4,p.id+' collider area ratio '+(boxA/polyA).toFixed(2));
  assert.ok(solid.every(b=>b.width*b.depth<=6000/.72+1),p.id+' has a collider larger than footprint cap / min fill');
  assert.ok(p.buildings.every(b=>{const a=Math.abs(b.p.reduce((v,q,i)=>{const n=b.p[(i+1)%b.p.length];return v+q[0]*n[1]-n[0]*q[1];},0))/2;return a<=6000;}),p.id+' has an oversized footprint');}
});

test('a spawn is genuinely free in the physics world: car rests level on the ground, not on or inside a collider',async()=>{
 for(const p of places){const c=buildColliders(p),sp=pickSpawns(p,{colliders:c.boxes})[0];
  await use(s=>{const a=run(s,240);assert.ok(Math.hypot(a.position.x-sp.x,a.position.z-sp.z)<.6,p.id+' moved');assert.ok(a.position.y>.85&&a.position.y<.95,p.id+' rests at y='+a.position.y);assert.ok(Math.abs(a.rotation.x)<.02&&Math.abs(a.rotation.z)<.02,p.id+' not level');assert.ok(a.wheels.every(w=>w.contact),p.id+' wheel without contact');assert.ok(!a.damage||a.damage.impactCount===0,p.id+' spawned into contact');},{obstacles:c.boxes,spawn:{x:sp.x,y:1.2,z:sp.z,heading:sp.heading},groundSize:1200});}
});

test('yawed colliders: a diagonal wall blocks the car, while the same wall rotated away does not',async()=>{
 const wall=yaw=>[{x:0,y:1,z:14,width:16,height:2,depth:.4,yaw}];
 await use(s=>{const a=run(s,180);const b=run(s,360,{throttle:1});assert.ok(b.position.z<13.5,'yaw 0 wall must block, z='+b.position.z);},{obstacles:wall(0)});
 // Rotated a quarter turn the 16 m wall runs along Z beside the car, leaving the lane open.
 await use(s=>{run(s,180);const b=run(s,360,{throttle:1});assert.ok(b.position.z>20,'rotated wall must not block, z='+b.position.z);},{obstacles:[{x:8,y:1,z:14,width:16,height:2,depth:.4,yaw:Math.PI/2}]});
 // A 45-degree wall centred in the lane still blocks.
 await use(s=>{run(s,180);const b=run(s,360,{throttle:1});assert.ok(b.position.z<14,'diagonal wall must block, z='+b.position.z);},{obstacles:wall(Math.PI/4)});
 await assert.rejects(()=>createVehicleSimulation({obstacles:[{x:0,y:1,z:14,width:1,height:1,depth:1,yaw:NaN}]}),/invalid obstacle/);
});

test('obstacle list may be large (city scale) but remains bounded',async()=>{
 const many=Array.from({length:3000},(_,i)=>({x:(i%60)*8-240,y:3,z:Math.floor(i/60)*8+40,width:3,height:6,depth:3,yaw:i*.1}));
 await use(s=>{assert.ok(run(s,60).position.y>.5);},{obstacles:many,groundSize:700});
 await assert.rejects(()=>createVehicleSimulation({obstacles:Array.from({length:4097},()=>({x:0,y:1,z:50,width:1,height:1,depth:1}))}),/bounded/);
});

test('generated infill is labelled, only used where OSM is thin, and never overlaps mapped buildings or roads',()=>{
 let withInfill=0;
 for(const p of places){const inf=p.buildings.filter(b=>b.inf),real=p.buildings.filter(b=>!b.inf);assert.equal(p.infill,inf.length,p.id);
  if(inf.length){withInfill++;assert.ok(real.length<400,p.id+' has infill although OSM coverage is good');assert.ok(inf.every(b=>b.hs===0),'infill heights must be flagged estimated');
   const idx=buildingIndex({buildings:real});
   for(const b of inf){const cx=b.p.reduce((s,q)=>s+q[0],0)/b.p.length,cz=b.p.reduce((s,q)=>s+q[1],0)/b.p.length;assert.ok(idx.clearance(cx,cz)>=2-1e-6,p.id+' infill overlaps a mapped building');
    for(const r of p.roads)for(let i=1;i<r.p.length;i++){const a=r.p[i-1],e=r.p[i],dx=e[0]-a[0],dz=e[1]-a[1],L2=dx*dx+dz*dz;let u=L2?((cx-a[0])*dx+(cz-a[1])*dz)/L2:0;u=Math.max(0,Math.min(1,u));assert.ok(Math.hypot(cx-(a[0]+u*dx),cz-(a[1]+u*dz))>r.w/2+1,p.id+' infill centre on a road');}}}
  else assert.ok(!p.infill);}
 assert.ok(withInfill>=6,'expected infill in thin Indian places, got '+withInfill);
 assert.match(placeSummary(places.find(p=>p.infill),{boxes:[],dropped:0}),/generated infill \(not real footprints\)/);
 assert.doesNotMatch(placeSummary(places.find(p=>!p.infill),{boxes:[],dropped:0}),/generated/);
});

test('road names and minimap transform are sane',()=>{
 const p=places.find(x=>x.id==='kathmandu-thamel'),r=p.roads[0],mid=r.p[Math.floor(r.p.length/2)];
 assert.ok(typeof nearestRoadName(p,mid[0],mid[1])==='string');assert.equal(nearestRoadName(p,p.half*5,p.half*5),'off road');
 const t=mapTransform(p,180,140);assert.ok(Math.abs(t.x(0)-90)<1e-9&&Math.abs(t.y(0)-70)<1e-9);assert.ok(t.x(p.half)<=180&&t.y(-p.half)>=0&&t.y(p.half)<=140);
});
