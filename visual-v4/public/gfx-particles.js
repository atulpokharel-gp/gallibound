// Small moving matter: exhaust, tyre dust and spray, motes, leaves, lamp insects, steam, smoke, sparks.
// One pooled buffer drawn as camera-facing instanced quads in a single draw call, lit by the sun, the sky
// fill and the fog so it follows the clock and the weather. Nothing here writes depth.
//
// The top half is pure (no Three.js, no DOM): the pool, the simulation, the spawn-rate rules and the sprite
// atlas, all deterministic for a seed, so node:test can run them. createParticles() below wires it to the game.
//   ?gfxpart=3   multiplies every spawn rate (proof shots only; judge the look without it); with any value,
//                even 1, the report also lists how many of each kind are alive and how many sources exist
import {fbm,hash2} from './gfx-noise.js';
import {junction} from './asan-city.js';

const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v;
const smooth=t=>t*t*(3-2*t);
export function seeded(seed=1){let s=seed>>>0;return()=>{s=(s+0x6d2b79f5)>>>0;let t=Math.imul(s^(s>>>15),1|s);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};}

// ---- Kinds ----
// life [s], size [m] start -> end, a: peak opacity, in/out: share of the life spent fading in and out (nothing
// pops), rise: vertical speed the air carries it to, drag: how fast it takes on the air's motion, g: free fall,
// wind: share of the wind it feels, turb: sideways wobble, sprite: atlas cell (0 puff, 1 dot, 2 leaf, 3 spatter),
// glow: 1 = lights itself (drawn additively), ground: 1 dies on the ground, 2 bounces, 3 settles,
// pri: 0 ambient gives way first when the pool fills, 2 = events always get room.
const K=(o)=>Object.freeze({life:[1,2],size:[.1,.3],a:.2,in:.15,out:.6,rise:0,drag:1,g:0,wind:1,turb:0,spin:0,sprite:0,glow:0,ground:0,pri:1,color:[1,1,1],...o});
export const KINDS=Object.freeze({
 exhaust:K({life:[1,1.9],size:[.14,.8],a:.22,in:.12,rise:.42,drag:2.4,turb:.25,spin:.7,color:[.56,.56,.59]}),
 dust:K({life:[1.3,2.6],size:[.3,1.35],a:.3,in:.1,rise:.16,drag:1.9,turb:.2,spin:.5,color:[.68,.61,.5]}),
 spray:K({life:[.35,.75],size:[.2,.75],a:.26,in:.1,out:.7,drag:.9,g:4.5,wind:.3,spin:1.2,sprite:3,ground:1,color:[.8,.85,.9]}),
 mist:K({life:[.7,1.3],size:[.3,1.4],a:.16,in:.15,rise:.1,drag:1.6,wind:.8,spin:.6,color:[.86,.89,.93]}),
 splash:K({life:[.25,.5],size:[.035,.02],a:.6,in:.05,out:.5,drag:.3,g:9.8,wind:.1,sprite:1,ground:1,pri:2,color:[.86,.9,.95]}),
 mote:K({life:[5,9],size:[.03,.03],a:.5,in:.2,out:.25,rise:-.015,drag:1,wind:.6,turb:.12,sprite:1,pri:0,color:[2.4,2.15,1.7]}),
 haze:K({life:[9,14],size:[2.6,4.2],a:.05,in:.3,out:.35,rise:.03,drag:.6,wind:.8,spin:.05,pri:0,color:[.9,.84,.72]}),
 leaf:K({life:[5,8],size:[.1,.1],a:.95,in:.06,out:.2,rise:-.75,drag:1.7,wind:1.3,turb:1.5,spin:2.2,sprite:2,ground:3,pri:0,color:[.42,.5,.2]}),
 insect:K({life:[4,7],size:[.028,.028],a:.85,in:.15,out:.2,drag:1.6,wind:0,sprite:1,glow:1,pri:0,color:[1.5,1.2,.7]}),
 steam:K({life:[1.6,2.7],size:[.12,.66],a:.17,in:.18,rise:.85,drag:1.6,wind:.6,turb:.35,spin:.6,color:[.96,.96,.96]}),
 smoke:K({life:[5,8],size:[.4,2.5],a:.2,in:.12,rise:.55,drag:.7,turb:.18,spin:.25,color:[.5,.49,.48]}),
 incense:K({life:[3,4.6],size:[.035,.32],a:.2,in:.1,rise:.45,drag:1.3,wind:.5,turb:.45,spin:.4,color:[.8,.83,.92]}),
 drip:K({life:[.18,.34],size:[.07,.3],a:.55,in:.1,out:.6,drag:.5,g:4,wind:0,sprite:3,pri:0,color:[.85,.9,.96]}),
 spark:K({life:[.3,.75],size:[.04,.012],a:1,in:.02,out:.5,drag:.5,g:9.8,wind:0,sprite:1,glow:1,ground:2,pri:2,color:[3.2,1.9,.7]}),
});
const KIND_LIST=Object.keys(KINDS),KIND_ID=Object.fromEntries(KIND_LIST.map((k,i)=>[k,i])),SPECS=KIND_LIST.map(k=>KINDS[k]);
const ROOM=[.8,.93,1]; // share of the budget each priority may fill

export const BUDGET=Object.freeze({low:0,balanced:4500,detail:7000,cinematic:9000});
export const DENSITY=Object.freeze({low:0,balanced:1,detail:1.35,cinematic:1.7});
export const budgetFor=level=>BUDGET[level]??BUDGET.balanced;

// ---- Pool ----
// Live particles are kept packed in [0, alive): one that dies is overwritten by the last, so stepping and
// drawing never skip holes and recycling costs nothing.
const FIELDS=['px','py','pz','vx','vy','vz','age','life','s0','s1','al','rot','spin','seed','gy','hx','hy','hz','cr','cg','cb'];
export function createPool(capacity=4500,seed=1){
 const cap=Math.max(1,capacity|0),p={capacity:cap,budget:cap,alive:0,spawned:0,refused:0,kind:new Uint8Array(cap),random:seeded(seed)};
 for(const f of FIELDS)p[f]=new Float32Array(cap);
 p.setBudget=n=>{p.budget=clamp(n|0,0,cap);};
 p.clear=()=>{p.alive=0;};
 // Returns the slot, or -1 when the pool has no room for this priority. Velocity in m/s; gy = ground height.
 p.spawn=(name,x,y,z,vx=0,vy=0,vz=0,gy=-1e6,scale=1,alpha=1)=>{
  const id=KIND_ID[name],k=SPECS[id];if(k===undefined)throw Error('Unknown particle kind: '+name);
  if(p.alive>=p.budget*ROOM[k.pri]){p.refused++;return -1;}
  const i=p.alive++,r=p.random;
  p.kind[i]=id;p.px[i]=x;p.py[i]=y;p.pz[i]=z;p.vx[i]=vx;p.vy[i]=vy;p.vz[i]=vz;p.age[i]=0;p.life[i]=k.life[0]+(k.life[1]-k.life[0])*r();
  const s=scale*(.8+.4*r());p.s0[i]=k.size[0]*s;p.s1[i]=k.size[1]*s;p.al[i]=k.a*alpha;p.rot[i]=r()*6.283;p.spin[i]=k.spin*(r()*2-1);p.seed[i]=r();p.gy[i]=gy;
  p.hx[i]=x;p.hy[i]=y;p.hz[i]=z;p.cr[i]=k.color[0];p.cg[i]=k.color[1];p.cb[i]=k.color[2];p.spawned++;return i;
 };
 function drop(i){const j=--p.alive;if(i!==j){p.kind[i]=p.kind[j];for(const f of FIELDS)p[f][i]=p[f][j];}}
 // wind: {x,z} in m/s.
 p.step=(dt,wind={x:0,z:0})=>{
  if(!(dt>0))return p.alive;
  const r=p.random;
  for(let i=p.alive-1;i>=0;i--){
   const age=p.age[i]+=dt;if(age>=p.life[i]){drop(i);continue;}
   const id=p.kind[i],k=SPECS[id],settled=k.ground===3&&p.spin[i]===0&&p.vy[i]===0&&p.py[i]<=p.gy[i]+.03;
   if(settled)continue;
   if(id===KIND_ID.insect){
    // Held near the lamp by a spring, knocked about at random: the restless loops of moths round a light.
    p.vx[i]+=((p.hx[i]-p.px[i])*7+(r()-.5)*34)*dt;p.vy[i]+=((p.hy[i]-p.py[i])*9+(r()-.5)*26)*dt;p.vz[i]+=((p.hz[i]-p.pz[i])*7+(r()-.5)*34)*dt;
    const keep=Math.max(0,1-k.drag*dt);p.vx[i]*=keep;p.vy[i]*=keep;p.vz[i]*=keep;
   }else{
    const f=Math.min(1,k.drag*dt),ph=p.seed[i]*6.283,w=k.turb?Math.sin(age*2.3+ph)*k.turb:0,w2=k.turb?Math.cos(age*1.7+ph*2)*k.turb:0;
    p.vx[i]+=(wind.x*k.wind+w-p.vx[i])*f;p.vz[i]+=(wind.z*k.wind+w2-p.vz[i])*f;p.vy[i]+=(k.rise-p.vy[i])*f-k.g*dt;
   }
   p.px[i]+=p.vx[i]*dt;p.py[i]+=p.vy[i]*dt;p.pz[i]+=p.vz[i]*dt;p.rot[i]+=p.spin[i]*dt;
   if(k.ground&&p.py[i]<p.gy[i]+.02&&p.vy[i]<0){
    p.py[i]=p.gy[i]+.02;
    if(k.ground===1)p.life[i]=Math.min(p.life[i],age+.12);       // a drop that lands is gone almost at once
    else if(k.ground===2){p.vy[i]*=-.35;p.vx[i]*=.6;p.vz[i]*=.6;}   // sparks skip once or twice
    else{p.vx[i]=p.vy[i]=p.vz[i]=0;p.spin[i]=0;p.life[i]=Math.min(p.life[i],age+2.5);} // a leaf lies still, then fades
   }
  }
  return p.alive;
 };
 // Fills the three per-instance buffers (4 floats each): xyz+squash, size/opacity/turn/sprite, rgb+glow.
 p.write=(pos,a,c)=>{
  for(let i=0,n=p.alive;i<n;i++){
   const id=p.kind[i],k=SPECS[id],t=p.age[i]/p.life[i],j=i*4;
   let fade=smooth(Math.min(1,t/k.in))*smooth(Math.min(1,(1-t)/k.out)),squash=1;
   if(id===KIND_ID.mote)fade*=.55+.45*Math.sin(p.age[i]*3+p.seed[i]*40);            // catches the light as it turns
   else if(id===KIND_ID.leaf&&p.spin[i]!==0)squash=.3+.7*Math.abs(Math.cos(p.age[i]*4.1+p.seed[i]*9)); // tumbling
   pos[j]=p.px[i];pos[j+1]=p.py[i];pos[j+2]=p.pz[i];pos[j+3]=squash;
   a[j]=p.s0[i]+(p.s1[i]-p.s0[i])*(1-(1-t)*(1-t));a[j+1]=p.al[i]*fade;a[j+2]=p.rot[i];a[j+3]=k.sprite;
   c[j]=p.cr[i];c[j+1]=p.cg[i];c[j+2]=p.cb[i];c[j+3]=k.glow;
  }
  return p.alive;
 };
 return p;
}

// How many to spawn this frame for a rate per second; the fraction is carried so slow sources are exact.
export function due(source,rate,dt){const n=(source.carry??0)+Math.max(0,rate)*dt,whole=Math.floor(n);source.carry=n-whole;return whole;}

// ---- Rules: game state -> spawn rates per second ----
// speed m/s, accel m/s^2 (negative = slowing), slip = largest tyre slip angle in radians.
export function vehicleRates({speed=0,accel=0,electric=false,heavy=false,wet=false,rain=0,slip=0,running=true}={}){
 const pull=clamp(accel/2.2);
 const exhaust=electric||!running?0:(speed<.5?2.2:4.5+pull*24)*(heavy?1.5:1);
 const spray=wet?clamp((speed-2)/13)*70*(.6+.4*clamp(rain)):0;
 const dust=wet?0:(clamp((-accel-3.2)/4.5)+clamp((slip-.14)/.3))*clamp(speed/6)*38+clamp((speed-7)/20)*3;
 return {exhaust,spray,dust,strain:pull};
}
// hour 0..24, cloud/rain 0..1. Shares of the full ambient population, 0..1.
export function ambientLevels({hour=12,cloud=0,rain=0,wet=false}={}){
 const sun=Math.max(0,Math.sin((hour-5.5)/13.5*Math.PI)),dry=(1-clamp(rain/.15))*(wet?.35:1),afternoon=Math.exp(-((hour-15)**2)/8);
 const night=hour>=19.2||hour<5?1:hour>=18?(hour-18)/1.2:hour<5.8?(5.8-hour)/.8:0;
 const bump=(h,w)=>Math.exp(-((hour-h)**2)/w);
 return {
  motes:clamp(sun*(1-.7*cloud)*dry*(.55+.45*afternoon)),
  haze:clamp(sun*(1-.5*cloud)*dry*(.35+.65*afternoon)),
  leaves:clamp((.3+.7*Math.min(1,sun*2))*(1-.5*clamp(rain))),
  insects:clamp(night*(1-clamp(rain/.2))),
  cooking:clamp(.4*Math.min(1,sun*3)+bump(7.5,2.5)+bump(19,3))*(hour>=23||hour<4.5?0:1),
  open:hour>=5.5&&hour<21.5?1:0, // the stalls pack up for the night
  night,
 };
}

// ---- Where things are on the hand-built street ----
// Mirrors the lamp, tree and stall loops in drive.js (same spacing and the same junction gaps); `quarter` is
// the wider town from asan-city.js, whose roofs carry the cooking smoke.
export function streetSites(quarter=null){
 const lamps=[],trees=[],sources=[];
 for(let z=-20;z<135;z+=18){if(junction(z))continue;for(const s of [-1,1])lamps.push({x:s*6.04,y:4.3,z});}
 for(let z=-23,i=0;z<130;z+=20){if(junction(z))continue;trees.push({x:(i++%2?1:-1)*7.15,y:3.1,z,r:.9});}
 for(const [x,z] of quarter?.trees??[])trees.push({x,y:4.4,z,r:1.8});
 // The stall by the tea room (economy.js: 'tea-room', east side, z 13) and the one under the MITHO MOMO board.
 sources.push({kind:'steam',x:7.58,y:1.5,z:11.5,rate:9,range:45,prop:'kettle'},{kind:'steam',x:-7.58,y:1.62,z:28.7,rate:13,range:45,scale:1.25,prop:'steamer'});
 const list=quarter?.buildings??[];
 list.forEach((b,i)=>{
  if(hash2(i,7,31)>.24)return;
  const cx=b.p.reduce((s,q)=>s+q[0],0)/b.p.length,cz=b.p.reduce((s,q)=>s+q[1],0)/b.p.length;
  sources.push({kind:'smoke',x:cx+(hash2(i,1,5)-.5)*2,y:b.h+.45,z:cz+(hash2(i,2,5)-.5)*2,rate:2.6,range:120,cook:true});
 });
 return {lamps,trees,sources};
}
// A mapped district: chimneys on a share of the smaller roofs, incense in front of every landmark.
export function placeSites(place,height=()=>0){
 const sources=[];
 (place?.buildings??[]).forEach((b,i)=>{
  if(!(b.h>0)||b.h>16||hash2(i,3,57)>.12)return;
  const cx=b.p.reduce((s,q)=>s+q[0],0)/b.p.length,cz=b.p.reduce((s,q)=>s+q[1],0)/b.p.length;
  sources.push({kind:'smoke',x:cx,y:height(cx,cz)+b.h+(b.hs??0)+.9,z:cz,rate:2.6,range:130,cook:true});
 });
 for(const l of place?.landmarks??[]){
  const R=(l.R??l.size/2)+1.2,n=l.type==='stupa'?8:4;
  for(let i=0;i<n;i++){const a=(l.yaw??0)+i*2*Math.PI/n+Math.PI/n,x=l.x+Math.sin(a)*R,z=l.z+Math.cos(a)*R;sources.push({kind:'incense',x,y:height(x,z)+.95,z,rate:7,range:45,prop:'burner'});}
 }
 return sources;
}

// ---- Sprite atlas ----
// 2 x 2 cells: soft lumpy puff, round dot, leaf, spatter of droplets. RGB = shading, A = cover. Every cell
// fades to nothing before its edge, so no quad ever shows its corners.
export function bakeSprites(cell=64){
 const size=cell*2,out=new Uint8Array(size*size*4),rnd=seeded(77),drops=[];
 for(let i=0;i<11;i++){const a=rnd()*6.283,d=Math.sqrt(rnd())*.62;drops.push([Math.cos(a)*d,Math.sin(a)*d,.05+rnd()*.12]);}
 const edge=r=>1-smooth(clamp((r-.72)/.26));
 const shapes=[
  (x,y,u,v)=>{const r=Math.hypot(x,y),lump=fbm(u*3,v*3,3,3,41,3)-.5,body=1-smooth(clamp((r+lump*.55-.12)/.78));return [.8+.2*fbm(u*5,v*5,5,5,43,2),Math.pow(body,1.25)*edge(r)];},
  (x,y)=>{const r=Math.hypot(x,y);return [1,Math.exp(-r*r*7)*edge(r)];},
  (x,y,u,v)=>{const w=.46*Math.pow(Math.max(0,1-y*y/.85),.8)*(1-.22*y),ax=Math.abs(x),rib=ax<.035||Math.abs((ax*1.6+y*.9)%.34-.17)<.018;
   return [(rib?.62:.9)+.1*fbm(u*6,v*6,6,6,47,2),Math.abs(y)<.92?clamp((w-ax)/.07):0];},
  (x,y)=>{let a=0;for(const [dx,dy,rad] of drops){const d=Math.hypot(x-dx,y-dy)/rad;a=Math.max(a,Math.exp(-d*d*1.6));}return [1,a*edge(Math.hypot(x,y))];},
 ];
 for(let s=0;s<4;s++){
  const ox=(s%2)*cell,oy=(s>>1)*cell;
  for(let j=0;j<cell;j++)for(let i=0;i<cell;i++){
   const u=(i+.5)/cell,v=(j+.5)/cell,[shade,a]=shapes[s](u*2-1,v*2-1,u,v),q=((oy+j)*size+ox+i)*4,g=Math.round(clamp(shade)*255);
   out[q]=out[q+1]=out[q+2]=g;out[q+3]=Math.round(clamp(a)*255);
  }
 }
 return {size,cell,data:out};
}

// ================= Three.js side =================
const VERT=`
attribute vec4 iPos;attribute vec4 iA;attribute vec4 iC;
uniform float uPx;uniform vec2 uFar;
varying vec2 vUv;varying vec4 vC;varying float vAlpha;varying float vSprite;varying float vDist;
void main(){
 vec4 mv=viewMatrix*vec4(iPos.xyz,1.);
 float d=max(.05,-mv.z),s=min(iA.x,d*.55);            // never wider than about half the view
 float px=s*uPx/d,grow=max(1.,1.6/max(px,.001));       // hold at least 1.6 px and dim instead: no shimmer
 float cs=cos(iA.z),sn=sin(iA.z);vec2 q=position.xy*vec2(iPos.w,1.);
 mv.xy+=vec2(q.x*cs-q.y*sn,q.x*sn+q.y*cs)*s*grow;
 gl_Position=projectionMatrix*mv;
 vUv=position.xy+.5;vC=iC;vSprite=iA.w;vDist=d;
 // fades out as the camera moves into it, and again at the far edge of where sources are kept alive
 vAlpha=iA.y/(grow*grow)*smoothstep(0.,1.,(d-.25)/(iA.x*1.8+.35))*(1.-smoothstep(uFar.x,uFar.y,d));
 if(vAlpha<.004)gl_Position=vec4(2.,2.,2.,1.);          // nothing to see: give the rasteriser nothing to fill
}`;
const FRAG=`
uniform sampler2D uAtlas;uniform vec3 uLight;uniform vec3 uFogColor;uniform vec4 uFog;
varying vec2 vUv;varying vec4 vC;varying float vAlpha;varying float vSprite;varying float vDist;
void main(){
 vec2 cell=vec2(mod(vSprite,2.),floor(vSprite*.5));
 vec4 t=texture2D(uAtlas,(cell+clamp(vUv,.01,.99))*.5);
 float a=t.a*vAlpha;if(a<.002)discard;
 vec3 col=vC.rgb*t.r*mix(uLight,vec3(1.),vC.a);
 float f=uFog.w>.5?smoothstep(uFog.y,uFog.z,vDist):1.-exp(-uFog.x*uFog.x*vDist*vDist);
 col=mix(col,uFogColor,f*(1.-vC.a*.6));
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 gl_FragColor=vec4(gl_FragColor.rgb*a,a*(1.-vC.a));     // premultiplied: glowing kinds add, the rest cover
}`;

const HEAVY=new Set(['bus','van','tempo']),SMALL=new Set(['motorcycle','rickshaw','tempo']);
const LEAF_TINTS=[[.36,.48,.18],[.5,.52,.16],[.72,.6,.18],[.62,.4,.16],[.45,.3,.14]];

// state(): {car, snap, driving, walk:{x,y,z}|null, walkImpact, vehicles[], place, weather:{rain,cloud}, wet, minutes}
export function createParticles({T,scene,group=scene,camera,renderer,gfx,sunlight,hemi,quarter=null,presets=null,state,query=''}){
 const asked=new URLSearchParams(query).get('gfxpart'),boost=Math.max(0,Number(asked)||1),tally=asked!==null; // tally: the report also counts each kind
 let pool=null,mesh=null,geo=null,mat=null,atlas=null,props=null,buffers=null,failed=null;
 const hot=[];   // the steam and smoke sources emitting this frame
 let last=0,clock=0,frameNo=0,reportAt=0,district=null,sites={lamps:[],trees:[],sources:[]},rescanAt=0,markerCount=-1,density=1,emitters=0;
 let oldSplash=null,lastImpacts=-1,lastWalkImpacts=-1,lastWalkPhase='',walkLast=null,walkDist=0,kettle=null,kettleRoom=null,kettleAt=0;
 const tracks=new Map(),wind={x:0,z:0},fwd=new T.Vector3(),tmp=new T.Vector3(),m4=new T.Matrix4(),size=new T.Vector2(),col=new T.Color();
 const ambient={motes:{},haze:{},leaves:{},insects:{},drips:{}},rnd=seeded(9001),R=(a,b)=>a+(b-a)*rnd();

 function build(){
  const cap=BUDGET.cinematic;pool=createPool(cap,2024);
  const s=bakeSprites(64);atlas=new T.DataTexture(s.data,s.size,s.size,T.RGBAFormat);atlas.magFilter=atlas.minFilter=T.LinearFilter;atlas.needsUpdate=true;
  geo=new T.InstancedBufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(new Float32Array([-.5,-.5,0,.5,-.5,0,.5,.5,0,-.5,.5,0]),3));geo.setIndex([0,1,2,0,2,3]);
  buffers=['iPos','iA','iC'].map(name=>{const attr=new T.InstancedBufferAttribute(new Float32Array(cap*4),4);attr.setUsage(T.DynamicDrawUsage);geo.setAttribute(name,attr);return attr;});
  geo.instanceCount=0;
  mat=new T.ShaderMaterial({vertexShader:VERT,fragmentShader:FRAG,transparent:true,depthWrite:false,depthTest:true,fog:false,
   blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,blendSrcAlpha:T.OneFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor,
   uniforms:{uAtlas:{value:atlas},uLight:{value:new T.Vector3(1,1,1)},uFogColor:{value:new T.Vector3(.7,.7,.7)},uFog:{value:new T.Vector4(0,1,1000,0)},uPx:{value:700},uFar:{value:new T.Vector2(135,165)}}});
  mesh=new T.Mesh(geo,mat);mesh.name='gfx-particles';mesh.frustumCulled=false;mesh.renderOrder=8;mesh.castShadow=mesh.receiveShadow=false;
  mesh.userData.noReflect=true; // a mirror pass can leave these out: they are too small to read in a wet road
  group.add(mesh);
  // The pots the street steam rises from, so it has a source to belong to.
  props=new T.Group();props.name='gfx-particle-props';scene.add(props);
 }
 function dispose(){
  if(mesh)group.remove(mesh);geo?.dispose();mat?.dispose();atlas?.dispose();clearProps();if(props)scene.remove(props);
  pool=mesh=geo=mat=atlas=props=buffers=null;tracks.clear();district=null;
 }
 function clearProps(){if(!props)return;for(const o of [...props.children]){props.remove(o);o.geometry?.dispose();o.material?.dispose();}}
 function addProp(s,ground){
  const metal=(c,r=.45)=>new T.MeshStandardMaterial({color:c,roughness:r,metalness:.7});
  const put=(g,m,x,y,z)=>{const o=new T.Mesh(g,m);o.position.set(x,y,z);o.castShadow=true;props.add(o);return o;};
  if(s.prop==='kettle'){put(new T.CylinderGeometry(.17,.2,.1,12),metal(0x2b2b2d,.8),s.x,s.y-.38,s.z);put(new T.CylinderGeometry(.1,.15,.2,12),metal(0xb9a06a),s.x,s.y-.23,s.z);put(new T.ConeGeometry(.1,.08,12),metal(0xb9a06a),s.x,s.y-.09,s.z);}
  else if(s.prop==='steamer'){put(new T.CylinderGeometry(.2,.22,.1,12),metal(0x2b2b2d,.8),s.x,s.y-.5,s.z);for(let i=0;i<3;i++)put(new T.CylinderGeometry(.24,.24,.12,16),metal(0xc9ccd0,.35),s.x,s.y-.39+i*.125,s.z);put(new T.ConeGeometry(.25,.07,16),metal(0xc9ccd0,.35),s.x,s.y-.02,s.z);}
  else if(s.prop==='burner'){put(new T.CylinderGeometry(.09,.13,.75,8),new T.MeshStandardMaterial({color:0x6c6a64,roughness:.9}),s.x,ground+.38,s.z);put(new T.CylinderGeometry(.16,.1,.14,10),metal(0x9a7a3a,.5),s.x,ground+.82,s.z);}
 }

 // Rebuild the list of places things come from whenever the district changes; the pool is emptied with it.
 function survey(S){
  const id=S.place?S.place.place.id:'street';
  if(id!==district){
   district=id;pool.clear();tracks.clear();clearProps();walkLast=null;markerCount=-1;rescanAt=0;
   for(const a of Object.values(ambient))a.carry=0;
   if(S.place){
    const h=S.place.terrain?(x,z)=>S.place.terrain.height(x,z):()=>0;
    sites={lamps:[],trees:[],sources:placeSites(S.place.place,h),fixed:0};sites.fixed=sites.sources.length;
    // Read the lamps and trees that were really built, not the map data they came from.
    scene.traverse(o=>{
     if(!o.isInstancedMesh||!(o.name==='lamp-heads'||o.name.startsWith('trees-')))return;
     const lamp=o.name==='lamp-heads',palm=o.name==='trees-palm',n=Math.min(o.count,lamp?500:700);
     for(let i=0;i<n;i++){o.getMatrixAt(i,m4);const e=m4.elements,sc=Math.hypot(e[4],e[5],e[6]);if(lamp)sites.lamps.push({x:e[12],y:e[13]-.1,z:e[14]});else sites.trees.push({x:e[12],y:e[13]+(palm?6:4.2)*sc,z:e[14],r:1.6*sc});}
    });
    for(const s of sites.sources)if(s.prop)addProp(s,s.y-.95);
   }else{sites=streetSites(quarter);sites.fixed=sites.sources.length;for(const s of sites.sources)if(s.prop)addProp(s,0);}
  }
  props.visible=true; // entering a district hides every loose object in the scene, these included
  // Mapped cafes get their door markers later, as the player nears them: kitchen steam drifts out above the door.
  if(S.place&&clock>rescanAt){
   rescanAt=clock+2;const markers=scene.getObjectByName('mapped-places');
   if(markers&&markers.children.length!==markerCount){
    markerCount=markers.children.length;sites.sources.length=sites.fixed;
    for(const g of markers.children){const v=g.userData?.venue,ring=g.userData?.ring;if(ring&&v?.kind==='cafe')sites.sources.push({kind:'steam',x:ring.position.x,y:ring.position.y+2.25,z:ring.position.z,rate:5,range:38,scale:1.3,cook:true});}
   }
  }
 }

 function vehicles(dt,S,env){
  const cam=camera.position,rangeSq=58*58;
  const one=(v,player)=>{
   const dx=v.x-cam.x,dz=v.z-cam.z;if(dx*dx+dz*dz>rangeSq)return;
   let tr=tracks.get(v.id);if(!tr){tr={speed:v.speed,acc:0,ex:{},sp:{},du:{}};tracks.set(v.id,tr);}
   tr.acc+=((v.speed-tr.speed)/dt-tr.acc)*Math.min(1,dt*5);tr.speed=v.speed;tr.seen=frameNo;
   const type=v.type,spec=presets?.[type],rate=vehicleRates({speed:v.speed,accel:tr.acc,electric:!!spec?.electric||/^ev-/.test(type??''),heavy:HEAVY.has(type),wet:env.wet,rain:env.rain,slip:v.slip??0,running:v.running!==false});
   if(v.air)rate.spray=rate.dust=0; // wheels off the ground lift nothing
   const share=player?1:.45,sh=Math.sin(v.heading),ch=Math.cos(v.heading),L=v.length??4.2,W=v.width??1.8,gy=v.gy??env.ground(v.x,v.z),vx=sh*v.speed*(v.dir??1),vz=ch*v.speed*(v.dir??1);
   const at=(lx,lz)=>{tmp.set(v.x+lx*ch+lz*sh,0,v.z-lx*sh+lz*ch);return tmp;};
   let n=due(tr.ex,rate.exhaust*boost,dt);
   if(n){emitters++;const small=SMALL.has(type),dark=HEAVY.has(type)?.62:1;
    for(;n>0;n--){at(small?W*.3:-W*.3,-L/2-.05);const i=pool.spawn('exhaust',tmp.x,gy+(small?.32:.3),tmp.z,vx*.5-sh*R(.5,1.1),R(.1,.35),vz*.5-ch*R(.5,1.1),gy,(small?.7:1)*(1+rate.strain*.6),.5+rate.strain);
     if(i>=0){pool.cr[i]*=dark;pool.cg[i]*=dark;pool.cb[i]*=small?dark*1.08:dark;}}}
   n=due(tr.sp,rate.spray*share*boost,dt);
   if(n){emitters++;const k=clamp(v.speed/14);
    for(;n>0;n--){at((rnd()<.5?-1:1)*W*.4+R(-.1,.1),-L*.3-R(0,.4));pool.spawn('spray',tmp.x,gy+.12,tmp.z,vx*.45+R(-.5,.5),R(.7,1.6)+k*1.6,vz*.45+R(-.5,.5),gy,.6+k*.8,.5+k*.5);
     if(n%2===0)pool.spawn('mist',tmp.x,gy+.25,tmp.z,vx*.35,R(.3,.8),vz*.35,gy,.6+k*.7,.4+k*.6);}} // the fine haze a wet tyre lifts
   n=due(tr.du,rate.dust*share*boost,dt);
   if(n){emitters++;
    for(;n>0;n--){at((rnd()<.5?-1:1)*W*.4,rnd()<.7?-L*.3:L*.3);pool.spawn('dust',tmp.x+R(-.2,.2),gy+.12,tmp.z+R(-.2,.2),vx*.18+R(-.4,.4),R(.1,.5),vz*.18+R(-.4,.4),gy,.8,rate.dust>6?1:.45);}}
  };
  for(const v of S.vehicles??[]){if(!Number.isFinite(v?.x)||!Number.isFinite(v.speed))continue;one({...v,dir:1,running:v.reason!=='parked'&&v.occupied!==false,gy:Number.isFinite(v.groundY)?v.groundY:undefined},false);}
  const snap=S.snap,car=S.car;
  if(snap?.position&&car){
   fwd.set(0,0,1).applyQuaternion(car.quaternion);const heading=Math.atan2(fwd.x,fwd.z),dim=snap.dimensions??{},wheels=snap.wheels??[];
   let slip=0,gy=Infinity;for(const w of wheels){if(w.contact&&snap.speedMps>3)slip=Math.max(slip,Math.abs(w.slipAngleRad??0));gy=Math.min(gy,(w.position?.y??1e9)-(w.radius??.35));}
   if(!Number.isFinite(gy)||gy>1e8)gy=env.ground(car.position.x,car.position.z);
   const grounded=wheels.some(w=>w.contact);
   one({id:'player',type:snap.preset,x:car.position.x,z:car.position.z,heading,speed:snap.speedMps,air:!grounded,dir:Math.sign(snap.forwardSpeedMps)||1,length:dim.length,width:dim.width,slip,gy,running:S.driving&&!snap.damage?.breakdown},true);
   // A crash throws sparks and a puff of grit from the side that was hit.
   const count=snap.damage?.impactCount??0;
   if(lastImpacts>=0&&count>lastImpacts){
    const hit=snap.damage.lastImpact??{},sev=clamp((hit.severity??20)/60,.15,1),zone=String(hit.zone??''),L=dim.length??4.2,W=dim.width??1.8,sh=Math.sin(heading),ch=Math.cos(heading);
    const lz=zone==='front'?L/2:zone==='rear'?-L/2:0,lx=zone==='right'?W/2:zone==='left'?-W/2:0,x=car.position.x+lx*ch+lz*sh,z=car.position.z-lx*sh+lz*ch,y=gy+.55;
    for(let i=Math.round(6+26*sev);i>0;i--){const a=R(0,6.283),sp=R(1.5,3+5*sev);pool.spawn('spark',x,y,z,Math.cos(a)*sp,R(.5,3.5),Math.sin(a)*sp,gy);}
    for(let i=Math.round(3+7*sev);i>0;i--)pool.spawn('dust',x+R(-.3,.3),y-.2,z+R(-.3,.3),R(-1,1),R(.2,.9),R(-1,1),gy,.8,.8);
    emitters++;
   }
   lastImpacts=count;
  }
 }

 function onFoot(dt,S,env){
  const w=S.walk;if(!w){walkLast=null;lastWalkImpacts=-1;return;}
  const gy=w.y??env.ground(w.x,w.z),step=walkLast?Math.hypot(w.x-walkLast.x,w.z-walkLast.z):0;
  if(!env.indoors&&step<2){ // a jump in position is a door or a respawn, not a stride
   walkDist+=step;
   if(walkDist>.72){walkDist=0;emitters++;
    if(env.wet)for(let i=0;i<5;i++){const a=R(0,6.283);pool.spawn('splash',w.x+Math.cos(a)*.08,gy+.04,w.z+Math.sin(a)*.08,Math.cos(a)*R(.4,1.1),R(.8,1.7),Math.sin(a)*R(.4,1.1),gy);}
    else for(let i=0;i<3;i++)pool.spawn('dust',w.x+R(-.1,.1),gy+.07,w.z+R(-.1,.1),R(-.25,.25),R(.05,.2),R(-.25,.25),gy,.42,.6);
   }
  }
  walkLast={x:w.x,z:w.z};
  // Knocked down by a car, or thrown to the ground in a fight: grit kicked up where the body lands.
  const hit=S.walkImpact;
  if(hit&&!env.indoors){
   const burst=(n,sc)=>{emitters++;for(let i=0;i<n;i++){const a=R(0,6.283);if(env.wet)pool.spawn('splash',w.x,gy+.05,w.z,Math.cos(a)*R(.6,1.6),R(.8,2),Math.sin(a)*R(.6,1.6),gy);else pool.spawn('dust',w.x+Math.cos(a)*.3,gy+.1,w.z+Math.sin(a)*.3,Math.cos(a)*R(.4,1.2),R(.1,.4),Math.sin(a)*R(.4,1.2),gy,sc,.8);}};
   if(lastWalkImpacts>=0&&hit.impactCount>lastWalkImpacts)burst(5,.5);
   if(hit.phase==='down'&&lastWalkPhase&&lastWalkPhase!=='down')burst(10,.7);
   lastWalkImpacts=hit.impactCount??0;lastWalkPhase=hit.phase??'';
  }
 }

 function air(dt,env,lv){
  if(env.indoors)return;
  const cam=camera.position;camera.getWorldDirection(fwd);const fl=Math.hypot(fwd.x,fwd.z)||1,fx=fwd.x/fl,fz=fwd.z/fl;
  const ahead=(near,far,side)=>{const d=R(near,far),s=R(-side,side);tmp.set(cam.x+fx*d-fz*s,0,cam.z+fz*d+fx*s);return tmp;};
  let n=due(ambient.motes,lv.motes*420*density/7*boost,dt);
  for(;n>0;n--){ahead(1.2,15,8);const gy=env.ground(tmp.x,tmp.z);pool.spawn('mote',tmp.x,gy+R(.25,4.5),tmp.z,R(-.1,.1),R(-.04,.04),R(-.1,.1),gy);}
  n=due(ambient.haze,lv.haze*22*density/11.5*boost,dt);
  for(;n>0;n--){ahead(12,46,22);const gy=env.ground(tmp.x,tmp.z);pool.spawn('haze',tmp.x,gy+R(1,3.2),tmp.z,wind.x*.5,0,wind.z*.5,gy);}
  // Rain striking the road: small crowns of droplets (these stand in for weather.js's square splash points).
  n=due(ambient.drips,clamp((env.rain-.08)*1.4)*240*density*boost,dt);
  for(;n>0;n--){ahead(.5,24,15);const gy=env.ground(tmp.x,tmp.z);pool.spawn('drip',tmp.x,gy+.05,tmp.z,0,R(.5,1),0,gy,R(.6,1.3));}
  // Leaves come off the trees near the camera; a gust brings more of them down at once.
  const near=[],lamps=[];
  for(const t of sites.trees){const dx=t.x-cam.x,dz=t.z-cam.z;if(dx*dx+dz*dz<46*46)near.push(t);}
  if(near.length&&lv.leaves>0){
   n=due(ambient.leaves,Math.min(near.length,8)*.34*lv.leaves*(.6+env.gust*1.6)*boost,dt);
   for(;n>0;n--){const t=near[Math.floor(rnd()*near.length)],a=R(0,6.283),d=R(0,t.r),x=t.x+Math.cos(a)*d,z=t.z+Math.sin(a)*d,gy=env.ground(x,z),i=pool.spawn('leaf',x,t.y+R(-.4,.5),z,wind.x*.4,R(-.3,0),wind.z*.4,gy,R(.8,1.3));
    if(i>=0){const c=LEAF_TINTS[Math.floor(rnd()*LEAF_TINTS.length)];pool.cr[i]=c[0];pool.cg[i]=c[1];pool.cb[i]=c[2];}}
   emitters++;
  }
  if(lv.insects>.05){
   for(const l of sites.lamps){const dx=l.x-cam.x,dz=l.z-cam.z;if(dx*dx+dz*dz<42*42)lamps.push(l);}
   for(const l of lamps){
    l.src??={};n=due(l.src,13*lv.insects/5.5*boost,dt);emitters++;
    for(;n>0;n--){const a=R(0,6.283),i=pool.spawn('insect',l.x+Math.cos(a)*R(.1,.5),l.y+R(-.5,.1),l.z+Math.sin(a)*R(.1,.5),R(-1,1),R(-1,1),R(-1,1));
     if(i>=0){pool.hx[i]=l.x+R(-.25,.25);pool.hy[i]=l.y-R(.1,.45);pool.hz[i]=l.z+R(-.25,.25);}}
   }
  }
 }

 function sources(dt,env,lv){
  const cam=camera.position;
  if(env.indoors){
   // The brass kettle on the tea-room counter keeps steaming while you are inside.
   if(clock>kettleAt){kettleAt=clock+1;kettleRoom=scene.getObjectByName('room-tea-room')??null;}
   if(kettle&&kettleRoom?.visible){emitters++;for(let n=due(kettle,7*boost,dt);n>0;n--)pool.spawn('steam',kettle.x+R(-.04,.04),kettle.y,kettle.z+R(-.04,.04),R(-.05,.05),R(.25,.5),R(-.05,.05),-1e6,.55,.9);}
   return;
  }
  for(const s of sites.sources){
   const dx=s.x-cam.x,dz=s.z-cam.z;if(dx*dx+dz*dz>s.range*s.range)continue;
   const rate=s.rate*(s.cook?lv.cooking:s.prop&&s.kind==='steam'?lv.open:1)*(s.kind==='incense'?1-.7*clamp(env.rain):1)*(s.kind==='smoke'?density:1);if(rate<=0)continue;
   s.src??={};emitters++;if(s.kind==='steam'||s.kind==='smoke')hot.push(s); // gfx-lens.js: the air over these shimmers
   for(let n=due(s.src,rate*boost,dt);n>0;n--)pool.spawn(s.kind,s.x+R(-.06,.06),s.y,s.z+R(-.06,.06),R(-.08,.08),s.kind==='smoke'?R(.5,.9):R(.2,.5),R(-.08,.08),-1e6,s.scale??1);
  }
 }

 function light(env){
  const u=mat.uniforms;
  if(env.indoors)u.uLight.value.set(.42,.37,.3); // the rooms are lit by their own warm lamps, not the sky
  else{
   const hi=hemi.intensity*.5/Math.PI,si=sunlight.intensity*.55/Math.PI;
   col.copy(hemi.color).lerp(hemi.groundColor,.35);u.uLight.value.set(col.r*hi+sunlight.color.r*si,col.g*hi+sunlight.color.g*si,col.b*hi+sunlight.color.b*si);
  }
  const fog=scene.fog;
  if(fog&&!env.indoors){u.uFogColor.value.set(fog.color.r,fog.color.g,fog.color.b);if(fog.isFogExp2)u.uFog.value.set(fog.density,0,1,0);else u.uFog.value.set(0,fog.near,fog.far,1);}
  else u.uFog.value.set(0,1e5,1e6,1);
  renderer.getDrawingBufferSize(size);u.uPx.value=size.y*camera.projectionMatrix.elements[5]*.5;
 }

 // Called once per presented frame, so it stops with the game: menus, door cuts and a hidden tab all pause it.
 function frame(){
  if(!mesh)return;
  const now=performance.now(),gap=last?(now-last)/1000:0;last=now;
  const dt=gap>.25?0:Math.min(gap,.05); // a long gap was a pause, not a frame: do not fast-forward through it
  try{
   const S=state();frameNo++;clock+=dt;emitters=0;hot.length=0;
   oldSplash??=group.children.find(o=>o.isPoints&&o.material?.isPointsMaterial)??null;if(oldSplash)oldSplash.visible=false; // weather.js switches it back on by itself when this system is off
   survey(S);
   const cam=camera.position,terrain=S.place?.terrain,indoors=cam.y<(terrain?terrain.height(cam.x,cam.z):0)-15,rain=S.weather?.rain??0,hour=(S.minutes??720)/60;
   const env={indoors,wet:!!S.wet,rain,gust:0,ground:indoors?()=>cam.y-9:terrain?(x,z)=>terrain.height(x,z):()=>0};
   env.gust=clamp(.5+.5*Math.sin(clock*.23)+.3*Math.sin(clock*.71))*(.5+rain);
   const a=clock*.05+Math.sin(clock*.013)*2,sp=.25+.55*env.gust+rain*1.1;wind.x=indoors?0:Math.cos(a)*sp;wind.z=indoors?0:Math.sin(a)*sp;
   if(dt>0){
    const lv=ambientLevels({hour,cloud:S.weather?.cloud??0,rain,wet:env.wet});
    if(!indoors)vehicles(dt,S,env);
    onFoot(dt,S,env);air(dt,env,lv);sources(dt,env,lv);
    pool.step(dt,wind);
    if(frameNo%240===0)for(const [id,tr] of tracks)if(tr.seen<frameNo-200)tracks.delete(id);
   }
   const n=pool.write(buffers[0].array,buffers[1].array,buffers[2].array);
   for(const b of buffers){b.clearUpdateRanges();b.addUpdateRange(0,n*4);b.needsUpdate=true;}
   geo.instanceCount=n;mesh.visible=n>0;light(env);
   if(now>reportAt){reportAt=now+500;const info={ready:true,alive:n,budget:pool.budget,emitters,drawCalls:n?1:0};
    if(tally){info.kinds={};for(let i=0;i<n;i++){const k=KIND_LIST[pool.kind[i]];info.kinds[k]=(info.kinds[k]??0)+1;}info.sites={lamps:sites.lamps.length,trees:sites.trees.length,sources:sites.sources.length};}
    gfx.report('particles',info);}
  }catch(err){
   // Never let a bad frame here stop the game drawing: switch the effect off and say why.
   failed=String(err?.message??err);console.warn('Particles stopped',err);dispose();gfx.report('particles',{ready:false,why:failed,alive:0,drawCalls:0});
  }
 }

 function sync(){
  const on=gfx.on('particles')&&!failed;
  if(on&&!mesh){try{build();}catch(err){failed=String(err?.message??err);dispose();gfx.report('particles',{ready:false,why:failed});return;}}
  if(!on&&mesh)dispose();
  if(mesh){pool.setBudget(budgetFor(gfx.level));density=DENSITY[gfx.level]??1;gfx.report('particles',{ready:true,alive:pool.alive,budget:pool.budget,emitters:0,drawCalls:1});}
  else if(!failed)gfx.report('particles',{ready:false,alive:0,budget:0,emitters:0,drawCalls:0});
 }
 const off=gfx.onLevel(sync);sync();
 // The kettle's place comes from the room layout itself, so it follows the furniture if that moves.
 Promise.all([import('./interiors.js'),import('./economy.js')]).then(([rooms,econ])=>{
  const built=rooms.buildRoom(econ.venueById('tea-room')),pot=built.pieces.find(p=>p.color===0xb08a3c&&p.y>=1);
  if(pot)kettle={x:pot.x,y:built.floorY+pot.y+pot.h+.04,z:pot.z};
 }).catch(()=>{});
 return {frame,dispose(){off();dispose();},get pool(){return pool;},get hot(){return hot;}};
}
