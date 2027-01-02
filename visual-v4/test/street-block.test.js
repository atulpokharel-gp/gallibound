import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {planBlock,fictionalNames,clashes,catenary,shutterAt,blockColliders,stallKeepers,blockSwitch,BLOCKS} from '../public/street-block.js';
import {createFlock,createDogs} from '../public/street-fauna.js';
import {clearCarriageways,buildColliders,boxPolygon,pointInPoly,distToPoly} from '../public/places.js';
import {createPlaceLife} from '../public/place-life.js';
import {SCENARIOS} from '../public/scenario.js';
const json=path=>JSON.parse(readFileSync(new URL(path,import.meta.url)));
const index=json('../../data/geo/places/index.json').places,load=id=>json('../../data/geo/places/'+id+'.json');
const thamel=()=>{const p=load('kathmandu-thamel');clearCarriageways(p);return p;};
const centre=plan=>plan.track.pts,fromCentre=(plan,x,z)=>Math.min(...centre(plan).map(q=>Math.hypot(q.x-x,q.z-z)));
const corners=b=>boxPolygon(b);

test('a house corner mapped inside the road is trimmed back to the road edge; a house across the road is left alone',()=>{
 const place={roads:[{h:'residential',w:5,p:[[-30,0],[30,0]]}],buildings:[
  {h:9,p:[[-8,1.2],[4,1.2],[4,12],[-8,12]]},       // 1.3 m inside the 2.5 m half width
  {h:9,p:[[10,-6],[18,-6],[18,6],[10,6]]},         // sits across the road
  {h:9,p:[[-20,-9],[-12,-9],[-12,-3.5],[-20,-3.5]]}]}; // clear of it
 assert.equal(clearCarriageways(place),1);
 assert.ok(place.buildings[0].p.every(q=>q[1]>=2.64),JSON.stringify(place.buildings[0].p));
 assert.deepEqual(place.buildings[1].p,[[10,-6],[18,-6],[18,6],[10,6]]);
 assert.deepEqual(place.buildings[2].p,[[-20,-9],[-12,-9],[-12,-3.5],[-20,-3.5]]);
});

test('a car can pass along the centre line of Amrit Marg: no collider within 1.7 m of it',()=>{
 const raw=load('kathmandu-thamel'),road=raw.roads.find(r=>r.n==='Amrit Marg');
 const worst=place=>{const polys=buildColliders(place).boxes.map(corners);let w=Infinity;
  for(let i=1;i<road.p.length;i++){const a=road.p[i-1],b=road.p[i],L=Math.hypot(b[0]-a[0],b[1]-a[1]);for(let s=0;s<L;s+=.5){const x=a[0]+(b[0]-a[0])*s/L,z=a[1]+(b[1]-a[1])*s/L;
   for(const p of polys){if(Math.abs(p[0][0]-x)>40||Math.abs(p[0][1]-z)>40)continue;w=Math.min(w,pointInPoly(x,z,p)?0:distToPoly(x,z,p));}}}return w;};
 assert.ok(worst(raw)<.8,'the mapped footprints do intrude');
 assert.ok(clearCarriageways(raw)>100);
 assert.ok(worst(raw)>=1.7,'worst clearance '+worst(raw).toFixed(2));
});

test('invented shop names: enough of them, all different, none that could be taken for a mapped name',()=>{
 const everything=[...index.map(p=>p.name),...index.map(p=>p.local)];
 for(const {id} of index){const p=load(id);for(const w of [...p.roads,...p.paths])if(w.n)everything.push(w.n);}
 for(const list of Object.values(json('../../data/geo/places/pois.json').pois))for(const poi of list)everything.push(poi.name);
 const landmarks=json('../../data/geo/places/landmarks.json');
 JSON.stringify(landmarks,(k,v)=>{if((k==='name'||k==='label'||k==='local')&&typeof v==='string')everything.push(v);return v;});
 assert.ok(everything.filter(Boolean).length>600);
 for(const id of Object.keys(BLOCKS)){
  const plan=planBlock(id==='kathmandu-thamel'?thamel():load(id));
  assert.ok(plan.names.length>=90);
  assert.equal(new Set(plan.names.map(n=>n.en)).size,plan.names.length);
  for(const n of plan.names){assert.ok(!clashes(n,everything),n.en+' clashes with the map');assert.match(n.ne,/[\u0900-\u097F]/);}
 }
 // The check itself: the same name and a shared head word are both caught, in either script.
 assert.ok(clashes({en:'Junkiri Tea Room',ne:'जुनकिरी चिया घर'},['Hotel Junkiri']));
 assert.ok(clashes({en:'Junkiri Tea Room',ne:'जुनकिरी चिया घर'},['जुनकिरी गेस्ट हाउस']));
 assert.ok(!clashes({en:'Junkiri Tea Room',ne:'जुनकिरी चिया घर'},['Hotel Yak','चिया पसल']));
 assert.equal(fictionalNames(40,7,['Junkiri Plaza']).some(n=>n.en.startsWith('Junkiri ')),false);
});

test('a cable hangs on a catenary: ends fixed, lowest point the asked sag below, symmetric',()=>{
 const pts=catenary([0,7,0],[30,7,0],1.2,20);
 assert.deepEqual(pts[0],[0,7,0]);assert.ok(Math.abs(pts.at(-1)[0]-30)<1e-9&&Math.abs(pts.at(-1)[1]-7)<1e-9);
 assert.ok(Math.abs(pts[10][1]-5.8)<1e-3,String(pts[10][1]));
 for(let i=0;i<=10;i++)assert.ok(Math.abs(pts[i][1]-pts[20-i][1])<1e-9);
 for(let i=1;i<=10;i++)assert.ok(pts[i][1]<pts[i-1][1]);
 assert.ok(catenary([0,7,0],[30,7,0],0,4).every(p=>p[1]===7));
 const slope=catenary([0,6,0],[0,8,20],.8,10);assert.equal(slope[0][1],6);assert.ok(Math.abs(slope.at(-1)[1]-8)<1e-9);
});

test('shutters are up by day and down at night, each shop by its own hours',()=>{
 const shop={open:480,close:1230};
 assert.equal(shutterAt(shop,180),1);assert.equal(shutterAt(shop,479),1);assert.equal(shutterAt(shop,484),0);
 assert.equal(shutterAt(shop,720),0);assert.equal(shutterAt(shop,1229),0);assert.equal(shutterAt(shop,1234),1);assert.equal(shutterAt(shop,1439),1);
 assert.ok(shutterAt(shop,482)>0&&shutterAt(shop,482)<1);assert.equal(shutterAt(shop,1440+720),0);
 const plan=planBlock(thamel()),shops=[...plan.owned.values()].flatMap(f=>f.edges.flatMap(e=>e.ops.filter(o=>o.kind==='shop')));
 assert.ok(shops.length>60);
 assert.ok(shops.every(s=>shutterAt(s,240)===1&&shutterAt(s,780)===0));
 const openLate=shops.filter(s=>shutterAt(s,1290)===0).length;assert.ok(openLate>3&&openLate<shops.length/2,String(openLate)); // 21:30: only the late ones
});

test('the Thamel block plan is the same every visit and stands clear of the road, the walls and the doors',()=>{
 const a=planBlock(thamel()),b=planBlock(thamel());
 assert.deepEqual(a.boxes,b.boxes);assert.deepEqual(a.furn.stalls,b.furn.stalls);assert.deepEqual(a.names,b.names);
 assert.deepEqual([...a.owned.keys()],[...b.owned.keys()]);
 assert.ok(a.owned.size>=25&&a.track.length>190);
 const place=thamel(),plan=planBlock(place),f=plan.furn;
 assert.equal(f.stalls.length,3);assert.deepEqual(f.stalls.map(s=>s.kind).sort(),['fruit','tea','veg']);
 assert.ok(f.poles.length>=5&&f.spans.length>20&&f.bikes.length>=8&&f.shrine&&f.scaffold&&f.crossing&&f.flags.length>=1&&f.kerbs.length>4&&f.litter.length>30&&f.barriers.length>=2);
 // Every collider: outside every footprint, and its nearest corner no closer to the centre line than the kerb
 // plus the strip walkers use (2.5 m half road + 0.9).
 for(const box of plan.boxes){
  for(const c of corners(box)){
   assert.ok(fromCentre(plan,c[0],c[1])>=3.38,'a collider corner '+fromCentre(plan,c[0],c[1]).toFixed(2)+' m from the centre line');
   assert.ok(!place.buildings.some(bd=>pointInPoly(c[0],c[1],bd.p)),'a collider corner inside a house');
  }
 }
 for(const s of f.stalls){
  assert.ok(plan.doors.every(d=>Math.hypot(d[0]-s.x,d[1]-s.z)>1.8),'a stall before a door');
  assert.ok(Math.hypot(s.keeper.x-s.x,s.keeper.z-s.z)<1.6&&fromCentre(plan,s.keeper.x,s.keeper.z)>3.4);
  assert.ok(!place.buildings.some(bd=>pointInPoly(s.keeper.x,s.keeper.z,bd.p)));
 }
 assert.deepEqual(blockColliders(place),plan.boxes);
 // Cables and flag lines pass over roofs, never through a house.
 for(const span of [...f.spans,...f.flags])for(const q of catenary(span.a,span.b,span.sag,24).slice(1,-1)){
  const under=place.buildings.find(bd=>pointInPoly(q[0],q[2],bd.p));
  assert.ok(!under||under.h<q[1]-.3,'a cable through a house');
 }
 for(const fl of f.flags)assert.ok(Math.min(fl.a[1],fl.b[1])-fl.sag>=4.7,'flags too low for a bus');
});

test('windows and shopfronts keep inside their wall and never overlap; what sticks out keeps clear of other houses',()=>{
 const place=thamel(),plan=planBlock(place);let openings=0,projecting=0;
 for(const f of plan.owned.values()){
  assert.ok(f.levels.length>=2&&f.levels.at(-1)===f.h);
  for(let i=2;i<f.levels.length;i++)assert.ok(f.levels[i]-f.levels[i-1]>=2.2&&f.levels[i]-f.levels[i-1]<=3.9,'storey '+(f.levels[i]-f.levels[i-1]));
  for(const e of f.edges){
   for(let fl=0;fl<f.levels.length-1;fl++){
    const ops=e.ops.filter(o=>o.f===fl).sort((a,b)=>a.u0-b.u0);
    ops.forEach((o,k)=>{openings++;
     assert.ok(o.u0>=.3&&o.u1<=e.L-.3&&o.u1-o.u0>=.55,'opening off the wall');
     assert.ok(o.y0>=f.levels[fl]&&o.y1<=f.levels[fl+1]-.2&&o.y1>o.y0,'opening through a floor');
     if(k)assert.ok(o.u0>=ops[k-1].u1+.2,'openings overlap');
     // The recess stays inside the house it belongs to.
     for(const u of [o.u0,o.u1])assert.ok(pointInPoly(e.ox+e.ux*u-e.nx*(o.depth+.05),e.oz+e.uz*u-e.nz*(o.depth+.05),place.buildings[f.bi].p),'a recess comes out of the back of the house');
    });
   }
   for(const a of e.att){
    const reach={balcony:a.depth,awning:a.depth,blade:a.tall?.65:1.13,ac:.36,eave:a.depth}[a.kind];if(!reach)continue;projecting++;
    const u0=a.u0??(a.kind==='eave'?.3:a.u-.1),u1=a.u1??(a.kind==='eave'?e.L-.3:a.u+.1);
    for(const u of [u0,(u0+u1)/2,u1]){const x=e.ox+e.ux*u+e.nx*reach,z=e.oz+e.uz*u+e.nz*reach;
     assert.ok(!place.buildings.some(bd=>pointInPoly(x,z,bd.p)),a.kind+' runs into a house');}
   }
  }
 }
 assert.ok(openings>700&&projecting>80);
 // The Loom doorway is part of a real wall, within a metre and a half of where the scenario puts its gate.
 const gate=SCENARIOS['thamel-after-rain'].gate;
 assert.equal(plan.loom.wall,true);assert.ok(Math.hypot(plan.loom.x-gate.x,plan.loom.z-gate.z)<1.8);
 assert.ok(Math.hypot(plan.loom.x+plan.loom.nx*.8-gate.x,plan.loom.z+plan.loom.nz*.8-gate.z)<gate.reach,'the ring before the door is outside the reach of the gate');
});

test('stall keepers are residents with the vendor trade who keep their stalls through a dry morning; switching the block off removes them',()=>{
 const place=thamel(),spawn=SCENARIOS['thamel-after-rain'].spawn,boxes=[...buildColliders(place).boxes,...blockColliders(place)];
 const life=createPlaceLife(place,boxes,null),dry={rain:0};void spawn;
 // Each stall belongs to one resident, whose day (lives.js) brings them to it: they are not fixtures any more.
 const owners=life.lives.residents.filter(r=>r.life.work?.kind==='stall');
 assert.deepEqual(owners.map(r=>r.life.trade).sort(),['fruit','tea','veg']);
 assert.ok(owners.every(r=>r.life.profile.role==='vendor'&&/^resident-kathmandu-thamel-\d+$/.test(r.id)));
 const spots=stallKeepers(place),seen=new Map();
 let clock=600;
 for(const near of spots){
  const at={x:near.x+5,z:near.z+5,heading:0};life.reset(at,clock);
  for(let i=0;i<400;i++){
   const frame=life.step(.05,at,clock+=.05*.45,false,()=>false,dry),named=frame.people.filter(a=>a.profile);
   assert.equal(new Set(named.map(a=>a.profile.id)).size,named.length,'two people share one identity');
   for(const k of frame.people.filter(a=>a.life&&a.activity==='working'&&owners.some(r=>r.id===a.res))){
    const spot=spots.find(s=>Math.hypot(s.x-k.x,s.z-k.z)<.35);
    assert.ok(spot,k.profile.name+' sells away from any stall');
    assert.equal(seen.get(spot.stall)??k.profile.id,k.profile.id,'one stall, one keeper');seen.set(spot.stall,k.profile.id);
   }
  }
 }
 assert.ok(seen.size>=2,'keepers were at '+seen.size+' of the three stalls during a dry morning');
 assert.ok([...seen.values()].every(id=>owners.some(r=>r.id===id)));
 blockSwitch.on=false;
 try{const bare=load('kathmandu-thamel');assert.equal(planBlock(bare),null);assert.deepEqual(blockColliders(bare),[]);assert.deepEqual(stallKeepers(bare),[]);}
 finally{blockSwitch.on=true;}
 assert.equal(planBlock(load('kathmandu-asan')),null); // no block planned there yet
});

test('pigeons fly up to a parapet when something comes close and come back down when the street is quiet',()=>{
 const flock=createFlock([{x:0,y:0,z:0,r:1.3}],[{x:6,y:9,z:2,ux:1,uz:0,L:6}],5);
 assert.equal(flock.birds.length,8);
 for(let i=0;i<100;i++)flock.step(.05,[{x:40,z:0,speed:8}]);
 assert.ok(flock.birds.every(b=>b.state==='feed'&&!b.air&&Math.hypot(b.x,b.z)<1.4&&Math.abs(b.y-.03)<1e-9));
 for(let i=0;i<12;i++)flock.step(.05,[{x:2.5,z:0,speed:6}]);
 assert.ok(flock.birds.every(b=>b.air),'all airborne within 0.6 s');
 for(let i=0;i<120;i++)flock.step(.05,[{x:1,z:0,speed:0}]);
 assert.ok(flock.birds.every(b=>b.state==='perch'&&Math.abs(b.y-9.02)<1e-6&&Math.abs(b.x-6)<=2.5));
 for(let i=0;i<900;i++)flock.step(.05,[]);
 assert.ok(flock.birds.every(b=>b.state==='feed'&&Math.hypot(b.x,b.z)<1.4));
 // A walker strolling by at arm's length does not clear a flock six metres off.
 const calm=createFlock([{x:0,y:0,z:0,r:1.3}],[{x:6,y:9,z:2,ux:1,uz:0,L:6}],5);
 for(let i=0;i<60;i++)calm.step(.05,[{x:6.5,z:0,speed:1.2},{x:4.9,z:0,speed:9}]); // and a motorcycle in its lane
 assert.ok(calm.birds.every(b=>!b.air));
});

test('dogs keep to the footway links, do not start across while traffic is near, and run for the kerb if caught',()=>{
 const place=thamel(),plan=planBlock(place),{dogs:points,dogLinks:links}=plan.furn;
 assert.ok(points.length>20&&links.length>20);
 // Links never pass through a house or a stall, a pole or a parked row.
 for(const [i,j] of links){const a=points[i],b=points[j];for(let k=0;k<=10;k++){const x=a.x+(b.x-a.x)*k/10,z=a.z+(b.z-a.z)*k/10;
  assert.ok(!place.buildings.some(bd=>pointInPoly(x,z,bd.p)));assert.ok(!plan.boxes.some(bx=>pointInPoly(x,z,corners(bx))));}}
 const busy=createDogs(points,links,2,3);
 const cars=()=>points.filter((_,i)=>i%2===0).map(p=>({x:p.x,z:p.z,speed:6})); // traffic all along the street
 for(let i=0;i<6000;i++){busy.step(.05,cars());for(const d of busy.list)assert.ok(!d.crossing||d.speed>3,'a dog set off across in traffic');}
 const quiet=createDogs(points,links,2,3);let crossed=0,rested=0;
 for(let i=0;i<40000;i++){quiet.step(.05,[]);for(const d of quiet.list){if(d.crossing)crossed++;if(d.pose==='lie'||d.pose==='sit')rested++;}}
 assert.ok(crossed>0,'with an empty road a dog does cross');assert.ok(rested>1000);
 // Caught half way by a car: it runs, and ends on a footway point.
 const pair=[{x:0,z:3.8,s:0,side:1},{x:0,z:-3.8,s:0,side:-1}],one=createDogs(pair,[[0,1]],1,1),d=one.list[0];
 for(let i=0;i<4000&&!(d.crossing&&Math.abs(d.z)<1.5);i++)one.step(.02,[]);
 assert.ok(d.crossing,'never set off');
 const before=Math.abs(d.z);one.step(.02,[{x:6,z:0,speed:9}]);assert.equal(d.speed,3.4);
 for(let i=0;i<200&&d.to>=0;i++)one.step(.02,[{x:6,z:0,speed:9}]);
 assert.equal(d.to,-1);assert.equal(Math.abs(d.z),3.8);assert.ok(before<1.6);
});
