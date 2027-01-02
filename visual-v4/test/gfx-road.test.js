import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {CELL,RELIEF,RELIEF_BODY,cellHeight,buildRelief,junctions,roadGround,WATER,dryRate,stepWater,sunAt,wetTarget,PUDDLE,floodLine,waterDepth,slopeRank,crackBaker,skidStrength,createSkidBuffer,createSkidTrack} from '../public/road-relief.js';
import {createQuarter} from '../public/asan-city.js';
import {createVehicleSimulation} from '../public/vehicle-physics.js';
import {FEATURES,createGfx} from '../public/gfx.js';

const quarter=createQuarter(),street=()=>buildRelief({roads:quarter.roads.map((r,i)=>i?r:{...r,p:[[0,-37],[0,139]]}),half:quarter.half,seed:7,spawn:{x:0,z:-18}});
const offRoad=(p,x,z)=>{let best=Infinity;for(let i=1;i<p.length;i++){const ax=p[i-1][0],az=p[i-1][1],dx=p[i][0]-ax,dz=p[i][1]-az,t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz)));best=Math.min(best,Math.hypot(x-ax-dx*t,z-az-dz*t));}return best;};
// The fragment shader's height function, run from its own source text: GLSL's plain-number subset is JavaScript
// once `float` reads `let`.
const fract=v=>v-Math.floor(v),clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const shaderHeight=new Function('c','p','g','fract','clamp','min','max','sqrt',RELIEF_BODY.replace(/\bfloat\b/g,'let'));
const rendered=(relief,x,z,g={x:0,y:0})=>{
 const i=Math.floor((x+relief.half)/CELL),j=Math.floor((z+relief.half)/CELL);if(i<0||j<0||i>=relief.n||j>=relief.n)return 0;
 const k=(j*relief.n+i)*4,G=relief.grid; // the texel the shader fetches
 return shaderHeight({x:G[k],y:G[k+1],z:G[k+2],w:G[k+3]},{x,y:z},g,fract,clamp,Math.min,Math.max,Math.sqrt);
};

test('the road feature has a switch, and it is on at every level',()=>{
 assert.equal(FEATURES.road.level,'low');
 const gfx=createGfx();gfx.setLevel('low');assert.equal(gfx.on('road'),true);
 assert.equal(createGfx({query:'-road'}).on('road'),false);
});

test('a world always gets the same potholes, on its roads, clear of the start',()=>{
 const a=street(),b=street();
 assert.deepEqual(a.features,b.features);
 assert.ok(a.count.pothole>=20&&a.count.heave>=10&&a.count.patch>=20&&a.count.oil>=40,JSON.stringify(a.count));
 const main=a.features.filter(f=>f.kind==='pothole'&&Math.abs(f.x)<5.75&&f.z>-37&&f.z<139);
 assert.ok(main.length>=2&&main.length<=6,'a small set on the main street: '+main.length);
 for(const f of a.features){
  assert.ok(Math.hypot(f.x,f.z+18)>=RELIEF.clear,'nothing where the car starts');
  assert.ok(quarter.roads.some((r,i)=>offRoad(i?r.p:[[0,-37],[0,139]],f.x,f.z)<=r.w/2),f.kind+' is on a road');
  if(f.kind==='pothole')assert.ok(f.v<=-RELIEF.pothole[0]+1e-6&&f.v>=-RELIEF.pothole[1]-1e-6&&f.r<=RELIEF.potholeR[1]+1e-6);
  if(f.kind==='heave')assert.ok(f.v>0&&f.v<=RELIEF.heave[1]+1e-6);
 }
});

test('every feature ends inside its own cell, so one cell read is the whole answer',()=>{
 const relief=street();
 for(const f of relief.features){
  const reach=f.kind==='patch'?f.r*Math.hypot(1,.62):f.kind==='oil'?f.r:f.r*RELIEF.wobble,x0=Math.floor((f.x+relief.half)/CELL)*CELL-relief.half,z0=Math.floor((f.z+relief.half)/CELL)*CELL-relief.half;
  assert.ok(f.x-reach>=x0-1e-4&&f.x+reach<=x0+CELL+1e-4&&f.z-reach>=z0-1e-4&&f.z+reach<=z0+CELL+1e-4,f.kind+' crosses its cell');
 }
 // Flat along every cell border, so there is no step between cells.
 for(let i=0;i<relief.n;i+=3)for(let t=0;t<40;t++)assert.equal(relief.height(i*CELL-relief.half+1e-7,t*12.3-240),0);
 const hole=relief.features.find(f=>f.kind==='pothole'),heave=relief.features.find(f=>f.kind==='heave');
 assert.ok(Math.abs(relief.height(hole.x,hole.z)-hole.v)<1e-9,'full depth at the centre');
 assert.ok(Math.abs(relief.height(heave.x,heave.z)-heave.v)<1e-9);
 assert.equal(relief.height(hole.x+hole.r*RELIEF.wobble+.01,hole.z),0);
 assert.equal(relief.height(1e4,0),0,'outside the world');
});

test('the height the shader draws is the height the wheels are given',()=>{
 const relief=street();let checked=0,inside=0,worst=0;
 for(const f of relief.features.filter(f=>f.kind==='pothole'||f.kind==='heave'))for(let j=-6;j<=6;j++)for(let i=-6;i<=6;i++){
  const x=f.x+i*f.r*.24,z=f.z+j*f.r*.24,a=relief.height(x,z),b=rendered(relief,x,z);
  worst=Math.max(worst,Math.abs(a-b));checked++;if(a!==0)inside++;
 }
 assert.ok(checked>15000&&inside>4000,'sampled in and around every feature');
 assert.ok(worst<1e-9,'differs by '+worst+' m');
 // Patches and stains are paint, not relief: both sides read them as flat.
 for(const f of relief.features.filter(f=>f.kind==='patch'||f.kind==='oil')){assert.equal(relief.height(f.x,f.z),0);assert.equal(rendered(relief,f.x,f.z),0);}
 // The slope the shader lights the wall with is the slope of that height.
 // (Taken along the line from the centre: the shader leaves out the small sideways part the ragged rim adds.)
 const hole=relief.features.find(f=>f.kind==='pothole'),g={x:0,y:0},ux=Math.cos(.4),uz=Math.sin(.4),d=hole.r*.8,e=1e-5,at=t=>relief.height(hole.x+ux*t,hole.z+uz*t);
 rendered(relief,hole.x+ux*d,hole.z+uz*d,g);
 assert.ok(at(d)<0&&at(d)>hole.v,'on the wall');
 assert.ok(Math.abs(g.x*ux+g.y*uz-(at(d+e)-at(d-e))/(2*e))<1e-4,'slope '+(g.x*ux+g.y*uz)+' against '+(at(d+e)-at(d-e))/(2*e));
});

test('a wheel standing in a pothole is lower by its depth, and the fixed step is kept',async()=>{
 const relief=street(),hole=relief.features.filter(f=>f.kind==='pothole'&&Math.abs(f.x)<5&&f.z>-30&&f.z<135).sort((a,b)=>a.v-b.v)[0];
 assert.ok(hole,'a pothole on the main street');
 const settle=async ground=>{
  // Front-left wheel over the middle of the hole; the other three on flat road.
  const flat=await createVehicleSimulation({spawn:{x:0,y:1.2,z:0,heading:0},ground:null}),w=flat.getSnapshot().wheels[0],p=flat.getSnapshot().position;flat.dispose();
  const sim=await createVehicleSimulation({spawn:{x:hole.x-(w.position.x-p.x),y:1.2,z:hole.z-(w.position.z-p.z),heading:0},ground});
  let snap;for(let i=0;i<240;i++)snap=sim.step(1/60,{brake:true});
  sim.dispose();return snap;
 };
 const ground={height:(x,z)=>relief.height(x,z),grip:()=>1},plain=await settle(null),dipped=await settle(ground);
 assert.equal(dipped.fixedHz,120);assert.equal(dipped.ticks,plain.ticks,'same number of fixed steps');
 for(const [i,wheel] of dipped.wheels.entries()){
  const want=relief.height(wheel.position.x,wheel.position.z),got=(wheel.position.y-wheel.radius)-(plain.wheels[i].position.y-plain.wheels[i].radius);
  assert.ok(wheel.contact,'wheel '+i+' on the ground');
  // The body leans into the hole a little, which moves every wheel by millimetres.
  assert.ok(Math.abs(got-want)<.012,'wheel '+i+' sits '+got.toFixed(4)+' m from flat, the surface is at '+want.toFixed(4));
 }
 assert.ok(relief.height(dipped.wheels[0].position.x,dipped.wheels[0].position.z)<-.02,'the front-left wheel is in the hole');
 assert.ok(dipped.damage.impactCount===0,'standing in a pothole breaks nothing');
});

test('the road stays drivable: a car crosses every pothole and heave on the main street at speed',async()=>{
 const relief=street(),sim=await createVehicleSimulation({spawn:{x:2.4,y:1.2,z:-30,heading:0},ground:{height:(x,z)=>relief.height(x,z),grip:()=>1}});
 let snap,low=0,minY=Infinity,maxY=-Infinity,tilt=0;
 for(let i=0;i<60*25&&!(snap?.position.z>135);i++){
  snap=sim.step(1/60,{throttle:1,steer:0});
  for(const w of snap.wheels)low=Math.min(low,relief.height(w.position.x,w.position.z));
  if(i>120){minY=Math.min(minY,snap.position.y);maxY=Math.max(maxY,snap.position.y);}
  const q=snap.rotation;tilt=Math.max(tilt,Math.abs(2*(q.y*q.z+q.w*q.x)),Math.abs(2*(q.x*q.y-q.w*q.z)));
 }
 sim.dispose();
 assert.ok(snap.position.z>120,'it got down the street: z='+snap.position.z.toFixed(1));
 assert.ok(low<-.02,'and went through a pothole: '+low.toFixed(3));
 assert.ok(maxY-minY<.2&&tilt<.2,'without being thrown about: body moved '+(maxY-minY).toFixed(3)+' m, tilt '+tilt.toFixed(3));
 assert.equal(snap.damage.impactCount,0,'or damaged');
});

test('a pothole taken at speed is felt, gently, by every kind of vehicle',async()=>{
 const relief=street(),hole=relief.features.filter(f=>f.kind==='pothole').sort((a,b)=>a.v-b.v)[0];
 for(const preset of ['sedan','motorcycle','rickshaw','bus']){
  const cross=async ground=>{
   const sim=await createVehicleSimulation({preset,spawn:{x:hole.x+(preset==='motorcycle'||preset==='rickshaw'?0:.78),y:1.2,z:hole.z-90,heading:0},ground,groundSize:900});
   let snap,minY=Infinity,maxY=-Infinity,tilt=0;
   for(let i=0;i<3000&&!(snap?.position.z>hole.z+14);i++){
    snap=sim.step(1/60,{throttle:snap&&snap.speedMps>13?0:1});
    if(snap.position.z>hole.z-6){minY=Math.min(minY,snap.position.y);maxY=Math.max(maxY,snap.position.y);const q=snap.rotation;tilt=Math.max(tilt,Math.abs(2*(q.y*q.z+q.w*q.x)),Math.abs(2*(q.x*q.y-q.w*q.z)));}
   }
   sim.dispose();return {moved:maxY-minY,tilt,snap};
  };
  const flat=await cross(null),holed=await cross({height:(x,z)=>relief.height(x,z),grip:()=>1});
  assert.ok(holed.snap.position.z>hole.z+14,preset+' got past it');
  assert.ok(holed.moved>flat.moved+.004,preset+' felt it: body moved '+(holed.moved*1000).toFixed(1)+' mm against '+(flat.moved*1000).toFixed(1)+' on the flat');
  assert.ok(holed.moved<.09&&holed.tilt<.08,preset+' was not thrown: '+(holed.moved*1000).toFixed(1)+' mm, tilt '+holed.tilt.toFixed(3));
  assert.equal(holed.snap.damage.impactCount,0,preset+' took no damage');
  assert.ok(Math.abs(holed.snap.position.x-flat.snap.position.x)<.4,preset+' kept its line');
 }
});

test('the physics asks the shared ground by default, and is flat when the feature is off',async()=>{
 const relief=street(),hole=relief.features.find(f=>f.kind==='pothole');
 assert.equal(roadGround.height(hole.x,hole.z),0);assert.equal(roadGround.grip(0,0,20),1);
 roadGround.relief=relief;roadGround.water=()=>PUDDLE.deep;
 try{
  assert.equal(roadGround.height(hole.x,hole.z),relief.height(hole.x,hole.z));
  assert.ok(Math.abs(roadGround.grip(0,0,0)-(1-PUDDLE.slip))<1e-9,'standing water costs grip');
  assert.ok(roadGround.grip(0,0,30)<roadGround.grip(0,0,5),'more of it at speed');
  assert.ok(roadGround.grip(0,0,99)>.3);
 }finally{roadGround.relief=roadGround.water=null;}
 const source=await readFile(new URL('../public/vehicle-physics.js',import.meta.url),'utf8');
 assert.match(source,/ground=roadGround/);assert.match(source,/setWheelChassisConnectionPointCs/);
});

test('water: rain fills the road, sun dries it faster than cloud or night, mud outlasts it',()=>{
 assert.ok(dryRate({sun:1,cloud:0})>dryRate({sun:1,cloud:1})&&dryRate({sun:1,cloud:1})>dryRate({sun:0})&&dryRate({sun:0})>0);
 assert.equal(dryRate({sun:1,rain:.3}),0,'nothing dries while it rains');
 assert.equal(sunAt(0),0);assert.ok(sunAt(720)>.99&&sunAt(480)>0&&sunAt(480)<sunAt(720));
 const run=(state,seconds,env)=>{for(let t=0;t<seconds*10;t++)stepWater(state,.1,env);return state;};
 const s=run({wet:0,mud:0},40,{rain:1,sun:0,cloud:1});
 assert.ok(s.wet>.95&&s.mud>=s.wet,'a downpour soaks it: '+s.wet);
 const drizzle=run({wet:0,mud:0},600,{rain:.1});assert.ok(Math.abs(drizzle.wet-wetTarget(.1))<1e-6,'drizzle only dampens');
 const noon=run({wet:1,mud:1},12,{rain:0,sun:1,cloud:0}),night=run({wet:1,mud:1},12,{rain:0,sun:0,cloud:0}),grey=run({wet:1,mud:1},12,{rain:0,sun:1,cloud:1});
 assert.ok(noon.wet<grey.wet&&grey.wet<night.wet&&night.wet<1,[noon.wet,grey.wet,night.wet].join());
 assert.ok(noon.wet<.85&&noon.wet>.6,'ten seconds of sun shows, and does not finish the job: '+noon.wet);
 assert.ok(noon.mud>noon.wet+.1,'the earth is still damp');
 const dry=run({wet:1,mud:1},1/WATER.drySun+5,{rain:0,sun:1});assert.equal(dry.wet,0);assert.ok(dry.mud>.5);
 assert.ok(run({wet:0,mud:0},2,{manual:true}).wet===1,'the wet-road button floods it at once');
});

test('puddles: potholes fill first and drain last',()=>{
 assert.equal(waterDepth(0,-.05),0);assert.equal(waterDepth(.01,-.05),0);
 const damp=.15,soaked=1;
 assert.ok(waterDepth(damp,-.05)>.01,'a deep pothole holds water on a merely damp road');
 assert.equal(waterDepth(damp,0),0,'the flat road does not');
 assert.equal(waterDepth(soaked,.02),0,'a heave never floods');
 assert.ok(waterDepth(soaked,0,.1)>0&&waterDepth(soaked,0,.9)===0,'when soaked, the low ground of the puddle mask floods too');
 assert.ok(waterDepth(soaked,-.05)>waterDepth(damp,-.05),'and the holes are deeper');
 assert.ok(floodLine(1)>floodLine(.2));
 // Nor does water stand on a hill: the slope is added to the rank.
 assert.equal(slopeRank(0,0),0);assert.ok(slopeRank(.03,0)<.2&&slopeRank(.08,0)>.9);
 assert.equal(waterDepth(soaked,0,.1+slopeRank(.09,.02)),0,'a 9% grade holds no puddle');
 assert.ok(waterDepth(soaked,-.05,.5+slopeRank(.02,0))>0,'a pothole on a gentle slope still fills');
 // Drying: the water in the hole is the last to go.
 let w=1,flatDry=null,holeDry=null;
 for(let t=0;t<2000&&holeDry===null;t++){w=Math.max(0,w-.001);if(flatDry===null&&waterDepth(w,0,.3)===0)flatDry=w;if(waterDepth(w,-.05,.3)===0)holeDry=w;}
 assert.ok(flatDry>holeDry,'flat dries at '+flatDry+', the hole at '+holeDry);
});

test('tyre marks: laid by slip, in a buffer that never grows',()=>{
 const wheel={contact:true,loadN:3200,slipAngleRad:0,rollingSlipEstimate:0};
 assert.equal(skidStrength(wheel,20),0,'rolling straight leaves nothing');
 assert.ok(skidStrength({...wheel,slipAngleRad:.3},12)>.7,'sliding sideways does');
 assert.ok(skidStrength(wheel,15,1)>.4,'so do locked brakes');
 assert.equal(skidStrength({...wheel,slipAngleRad:.5},1),0,'not at walking pace');
 assert.equal(skidStrength({...wheel,slipAngleRad:.5,contact:false},12),0,'not in the air');
 const buf=createSkidBuffer(8),track=createSkidTrack(buf,{width:.2});
 assert.equal(track.step(0,0,0,.8,0),-1,'the first point only starts the mark');
 assert.equal(track.step(0,0,.05,.8,0),-1,'too short a move lays nothing');
 const first=track.step(0,0,.5,.8,1);assert.equal(first,0);
 assert.deepEqual([...buf.position.slice(0,12)].map(v=>+v.toFixed(3)),[-.1,0,0,.1,0,0,-.1,0,.5,.1,0,.5],'a quad as wide as the tyre');
 assert.equal(buf.mark[0],0,'faded in from nothing');assert.ok(Math.abs(buf.mark[4]-.8)<1e-6);
 const second=track.step(0,0,1,.6,2);
 assert.deepEqual([...buf.position.slice(12,18)],[...buf.position.slice(6,12)],'the next quad starts on the last one\'s edge: no gap, no overlap');
 assert.equal(second,1);
 track.step(0,0,1.5,0,3);assert.equal(track.step(0,0,2,.8,4),-1,'a break in the slide lifts the pen');
 assert.equal(track.step(0,0,30,.8,5),-1,'so does a jump');
 const size=buf.position.length;
 for(let i=0;i<50;i++)track.step(0,0,31+i,.8,6+i);
 assert.equal(buf.position.length,size);assert.equal(buf.laid,2+50);assert.ok(buf.head<8,'the ring wraps');
 buf.clear();assert.equal(buf.laid,0);assert.ok(buf.position.every(v=>v===0));
});

test('junctions are where roads share a point',()=>{
 const j=junctions([{p:[[0,0],[10,0]]},{p:[[10,0],[10,10]]},{p:[[50,50],[60,50]]}]);
 assert.deepEqual(j,[{x:10,z:0}]);
 assert.ok(junctions(quarter.roads).length>10);
});

test('the crack texture: thin lines on a mostly clean field, the same whether baked at once or in slices',()=>{
 const whole=crackBaker(96);assert.equal(whole.step(),true);
 const sliced=crackBaker(96);let turns=0;while(!sliced.step(.5)&&turns<1e5)turns++;
 assert.deepEqual(sliced.bytes,whole.bytes);
 const lines=whole.bytes.filter(v=>v>128).length/whole.bytes.length,clean=whole.bytes.filter(v=>v===0).length/whole.bytes.length;
 assert.ok(lines>.005&&lines<.2,'share of crack: '+lines);assert.ok(clean>.6,'share untouched: '+clean);
 // It tiles: the two edges of the texture meet.
 let jump=0;for(let y=0;y<96;y++)jump+=Math.abs(whole.bytes[y*96]-whole.bytes[y*96+95]);
 let inner=0;for(let y=0;y<96;y++)inner+=Math.abs(whole.bytes[y*96+40]-whole.bytes[y*96+41]);
 assert.ok(jump<inner*3+600,'seam '+jump+' against '+inner+' inside');
});

test('the road-edge map marks the inside of a road by its distance to the edge and the verge outside it',async()=>{
 const {bakeRoadField}=await import('../public/road-relief.js');
 const {bytes,size,rect,span}=bakeRoadField([{w:8,h:'residential',p:[[-40,0],[40,0]]},{w:3,h:'pedestrian',p:[[0,-40],[0,40]]}],50,{texel:.5});
 assert.equal(size,200);assert.equal(span,100);assert.deepEqual(rect,{minX:-50,minZ:-50,maxX:50,maxZ:50});assert.equal(bytes.length,size*size*2);
 const at=(x,z)=>{const i=Math.floor((x-rect.minX)/span*size),j=Math.floor((z-rect.minZ)/span*size);return [bytes[(j*size+i)*2],bytes[(j*size+i)*2+1]];};
 assert.ok(at(0,0)[0]<255,'the middle of the carriageway is road');
 assert.equal(at(0,20)[0],255,'a footpath is not given a road surface');
 assert.ok(at(10,3.6)[0]>at(10,0)[0]||at(10,3.6)[0]!==at(10,0)[0],'the edge reads differently from the crown');
 assert.notEqual(at(10,4.8)[1],at(10,30)[1],'just outside the kerb is verge, far away is not');
});

test('a weather picked by hand drains the road at once and holds it dry while the rain blends away',async()=>{
 const {settleWater}=await import('../public/road-relief.js');
 const s={wet:1,mud:1};
 assert.equal(settleWater(s,.1,{picked:null,rain:.5}),false,'the sky decides: the ordinary step runs');
 assert.equal(s.wet,1);
 let rain=.5;for(let t=0;t<20;t++){assert.equal(settleWater(s,.1,{picked:0,rain}),true);rain*=.98;}   // two seconds
 assert.equal(s.wet,0);assert.equal(s.mud,0);
 assert.equal(settleWater(s,.1,{picked:0,rain:.3}),true,'held dry while rain is still in the air');
 assert.equal(s.wet,0);
 assert.equal(settleWater(s,.1,{picked:0,rain:.01}),false,'the sky has arrived: drying and wetting are natural again');
 const up={wet:0,mud:0};
 assert.equal(settleWater(up,.1,{picked:.55,rain:.2}),false,'a wetter weather fills the road at the rain\'s own pace');
 const part={wet:.9,mud:.9};settleWater(part,.1,{picked:.1,rain:.5});
 assert.ok(part.wet<.9&&part.wet>=wetTarget(.1),'down towards what the chosen weather would leave, not below it');
});
