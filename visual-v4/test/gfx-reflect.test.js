import test from 'node:test';
import assert from 'node:assert/strict';
import {stepWetness,wetTarget,obliqueNear,choosePlane,planeInView,waterShown,bakePuddles,REFLECT,WET} from '../public/gfx-reflect.js';

const run=(w,seconds,input)=>{for(let t=0;t<seconds;t+=1/60)w=stepWetness(w,1/60,input);return w;};

test('wetness climbs with the rain, faster in a downpour, and dries slowly afterwards',()=>{
 const drizzle=run(0,10,{rain:.2}),monsoon=run(0,10,{rain:1,wet:true});
 assert.ok(drizzle>0&&drizzle<monsoon&&monsoon<1,`${drizzle} ${monsoon}`);
 assert.equal(run(0,30,{rain:1,wet:true}),1);
 assert.ok(Math.abs(run(0,600,{rain:.2})-wetTarget(.2))<1e-9,'a drizzle settles at damp, not flooded');
 const drying=run(1,20,{rain:0});
 assert.ok(drying<1&&drying>.7,'twenty dry seconds leave most of the water: '+drying);
 assert.equal(run(1,1/WET.dry+5,{rain:0}),0);
});

test('the wet-road button floods the road at once, with no rain behind it',()=>{
 assert.equal(run(0,2,{rain:0,wet:true}),1);
 assert.ok(run(0,2,{rain:1,wet:true})<.3,'in rain the flag follows the weather and the ramp stays gradual');
});

test('wetness stays inside 0..1 whatever the step',()=>{
 for(const rain of [0,.3,1])for(const wet of [false,true])for(const dt of [0,.001,.1,5]){const w=stepWetness(.5,dt,{rain,wet});assert.ok(w>=0&&w<=1);}
});

// A symmetric perspective projection (column-major), as Three.js builds it.
const perspective=(fov,aspect,near,far)=>{const f=1/Math.tan(fov*Math.PI/360);return [f/aspect,0,0,0, 0,f,0,0, 0,0,(far+near)/(near-far),-1, 0,0,2*far*near/(near-far),0];};
const project=(e,x,y,z)=>{const w=e[3]*x+e[7]*y+e[11]*z+e[15];return [(e[0]*x+e[4]*y+e[8]*z+e[12])/w,(e[1]*x+e[5]*y+e[9]*z+e[13])/w,(e[2]*x+e[6]*y+e[10]*z+e[14])/w];};

test('the oblique near plane puts the mirror plane at the front of the depth range and keeps x and y',()=>{
 // Camera space, as the mirrored camera sees the road from underneath: a plane overhead, through (0,1,-5),
 // facing up and away, with the camera on its negative side.
 const n=[0,Math.cos(.4),-Math.sin(.4)],d=-(n[1]*1+n[2]*-5),plain=perspective(52,16/9,.1,220),e=obliqueNear([...plain],n[0],n[1],n[2],d);
 assert.ok(d<0);
 for(const [x,z] of [[0,-5],[3,-9],[-7,-40]]){
  const y=-(n[2]*z+d)/n[1],on=project(e,x,y,z),was=project(plain,x,y,z);
  assert.ok(Math.abs(on[2]+1)<1e-6,'a point on the plane lands on the near plane: '+on[2]);
  assert.ok(Math.abs(on[0]-was[0])<1e-9&&Math.abs(on[1]-was[1])<1e-9);
  assert.ok(project(e,x,y+.5,z)[2]>-1,'above the plane is kept');
  assert.ok(project(e,x,y-.5,z)[2]<-1,'below the plane is clipped');
 }
});

test('the mirror follows the road when it is wet and a pond when that is what there is to see',()=>{
 assert.equal(choosePlane(0,null,0),null);
 assert.deepEqual(choosePlane(1.5,null,.6),{y:1.5,mode:'road'});
 assert.deepEqual(choosePlane(1.5,{y:.2,gap:80},0),{y:.2,mode:'water'});
 assert.deepEqual(choosePlane(1.5,{y:.2,gap:80},.6),{y:1.5,mode:'road'},'a pond down the hill does not take the mirror from a wet road');
 assert.deepEqual(choosePlane(1.5,{y:.2,gap:REFLECT.waterReach-1},.6),{y:.2,mode:'water'},'at its bank it does');
 assert.deepEqual(choosePlane(.25,{y:.2,gap:80},.6),{y:.2,mode:'water'},'at one level the pond sets it and the road still fits');
});

test('no mirror from below the plane, looking up, or from a room underground',()=>{
 assert.equal(planeInView(3,0,-.4),true);
 assert.equal(planeInView(-.5,0,-.4),false);
 assert.equal(planeInView(3,0,.2),false);
 assert.equal(planeInView(-38.4,-40,-.4),false);
});

test('the puddle mask wraps and floods an even share of the road at each level',()=>{
 const size=64,bytes=bakePuddles(size);
 assert.equal(bytes.length,size*size*4);
 for(const c of [0,1]){
  let low=0,jump=0,inner=0;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   const v=bytes[(y*size+x)*4+c];if(v<.4*255)low++;
   const step=Math.abs(v-bytes[(y*size+(x+1)%size)*4+c]);if(x===size-1)jump=Math.max(jump,step);else inner=Math.max(inner,step);
  }
  assert.ok(Math.abs(low/(size*size)-.4)<.01,'channel '+c+' share '+low/(size*size));
  assert.ok(jump<=inner+8,'no seam at the wrap: '+jump+' vs '+inner);
 }
});

test('a pond claims the mirror only while a query has lately seen it, so hidden water costs no second pass',()=>{
 assert.equal(waterShown(-1e9,5000),false,'never seen: hidden behind the houses');
 assert.equal(waterShown(5000,5000+REFLECT.waterHold-1),true,'a lamp post passing in front does not switch it off');
 assert.equal(waterShown(5000,5000+REFLECT.waterHold),false);
 assert.equal(choosePlane(0,null,0),null,'dry road, no pond in sight: no mirror at all');
});
