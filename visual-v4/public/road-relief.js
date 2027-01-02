// What the road surface is, as numbers: potholes, heaves, repair patches and oil stains placed along the roads,
// the water that collects on them, and the tyre marks left on them. Pure: no Three.js and no DOM, so node:test
// and the physics (vehicle-physics.js) use the same code the shader's data comes from. gfx-road.js draws it.
//
// One height function serves both sides. The features live in a grid of CELL-metre cells, one feature a cell and
// each wholly inside its cell, so a lookup is one cell read: reliefAt() here for the wheels, RELIEF_GLSL in the
// shader for the picture, both from the same Float32Array.
import {hash2,fbm,worley,warp} from './gfx-noise.js';
import {occlusionField,footprintMask} from './gfx-ao.js';

export const CELL=4;
// Depths in metres. Gentle on purpose: a raycast wheel takes these without bottoming out (travel is .19 m).
export const RELIEF={pothole:[.028,.06],potholeR:[.34,.8],heave:[.016,.03],heaveR:[.9,1.45],wobble:1.3,floor:.28,clear:10};
const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v,smooth=t=>t*t*(3-2*t),mix=(a,b,t)=>a+(b-a)*t,fract=v=>v-Math.floor(v);

// ---- Height ----
// cell = [cx, cz, r, v]. v < .5: relief, v metres deep (negative) or high. 1 <= v < 2: a repair patch, half
// length r, turned (v-1)*pi. 2 <= v < 3: an oil stain of radius r and strength v-2. r = 0: nothing.
// The rim is not a circle: its radius swells and shrinks with the direction, by an amount read off the centre
// itself, so no two holes share an outline and nothing beyond the four numbers has to be stored.
export function cellHeight(cx,cz,r,v,x,z){
 if(!(r>0)||v>=.5)return 0;
 const dx=x-cx,dz=z-cz,l=Math.hypot(dx,dz);if(l>=r*RELIEF.wobble)return 0;
 const k=1/Math.max(l,1e-5),ux=dx*k,uz=dz*k,a=fract(cx*.731+cz*.317),b=fract(cx*.419-cz*.887);
 const re=r*(1+.16*(ux*(4*ux*ux-3)*(2*a-1)+uz*(3-4*uz*uz)*(2*b-1))+.08*(ux*ux-uz*uz)*(2*fract(a*7.3)-1));
 const t=clamp(1-l/re),s=v<0?Math.min(1,t/RELIEF.floor):t; // a pothole has a flat floor, a heave is a plain mound
 return v*smooth(s);
}
// The same function, as the fragment shader runs it: c = the cell, p = the point, g = the slope (out).
// Written with plain numbers only, so the test can run this very text as JavaScript against cellHeight().
export const RELIEF_BODY=`
 g.x=0.;g.y=0.;if(c.z<=0.||c.w>=.5)return 0.;
 float dx=p.x-c.x,dy=p.y-c.y,l=sqrt(dx*dx+dy*dy);if(l>=c.z*${RELIEF.wobble.toFixed(2)})return 0.;
 float k=1./max(l,1e-5),ux=dx*k,uy=dy*k,a=fract(c.x*.731+c.y*.317),b=fract(c.x*.419-c.y*.887);
 float re=c.z*(1.+.16*(ux*(4.*ux*ux-3.)*(2.*a-1.)+uy*(3.-4.*uy*uy)*(2.*b-1.))+.08*(ux*ux-uy*uy)*(2.*fract(a*7.3)-1.));
 float t=clamp(1.-l/re,0.,1.),w=c.w<0.?${RELIEF.floor.toFixed(2)}:1.,s=min(1.,t/w),e=-c.w*6.*s*(1.-s)/(re*w);
 g.x=ux*e;g.y=uy*e;
 return c.w*s*s*(3.-2.*s);`;
// roadG = half, 1/CELL, cells a side, 1 when relief is on.
export const RELIEF_GLSL=`
vec4 roadCellAt(vec2 p){vec2 c=floor((p+roadG.x)*roadG.y);if(c.x<0.||c.y<0.||c.x>=roadG.z||c.y>=roadG.z)return vec4(0.);return texelFetch(roadGrid,ivec2(c),0);}
float roadHeight(vec4 c,vec2 p,out vec2 g){${RELIEF_BODY}
}`;

// ---- Placement ----
const lengthOf=p=>{let L=0;for(let i=1;i<p.length;i++)L+=Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]);return L;};
// The point `s` metres along a polyline, and the direction of travel there.
function along(p,s){
 for(let i=1;i<p.length;i++){
  const dx=p[i][0]-p[i-1][0],dz=p[i][1]-p[i-1][1],l=Math.hypot(dx,dz);
  if(s<=l||i===p.length-1){const t=l?clamp(s/l):0;return {x:p[i-1][0]+dx*t,z:p[i-1][1]+dz*t,dx:l?dx/l:0,dz:l?dz/l:1};}
  s-=l;
 }
 return {x:p[0][0],z:p[0][1],dx:0,dz:1};
}
function offRoad(p,x,z){
 let best=Infinity;
 for(let i=1;i<p.length;i++){const ax=p[i-1][0],az=p[i-1][1],dx=p[i][0]-ax,dz=p[i][1]-az,q=dx*dx+dz*dz||1,t=clamp(((x-ax)*dx+(z-az)*dz)/q);best=Math.min(best,Math.hypot(x-ax-dx*t,z-az-dz*t));}
 return best;
}
// Where two or more roads share a point: oil collects where traffic waits.
export function junctions(roads){
 const seen=new Map(),out=[];
 roads.forEach((r,i)=>{for(const [x,z] of r.p){const k=Math.round(x*2)+':'+Math.round(z*2),e=seen.get(k);if(!e)seen.set(k,{x,z,roads:new Set([i])});else e.roads.add(i);}});
 for(const e of seen.values())if(e.roads.size>1)out.push({x:e.x,z:e.z});
 return out;
}
// roads: [{p:[[x,z],…],w,h?}] in metres about the origin; half: the world reaches ±half; spawn: keep clear of
// where the car starts; avoid: [{x,z,r}] places that already have something in the road (speed humps, a
// built junction). Seeded by road index and position only, so a world always gets the same surface.
export function buildRelief({roads=[],half=250,seed=1,spawn=null,avoid=[]}={}){
 const n=Math.max(1,Math.ceil(2*half/CELL)),grid=new Float32Array(n*n*4),features=[],count={pothole:0,heave:0,patch:0,oil:0};
 const keep=spawn?[{x:spawn.x,z:spawn.z,r:RELIEF.clear},...avoid]:avoid;
 // reach: how far from its centre the feature can extend; it has to end inside its own cell.
 function put(kind,x,z,r,v,reach,road,inset){
  const i=Math.floor((x+half)/CELL),j=Math.floor((z+half)/CELL);if(i<0||j<0||i>=n||j>=n||reach>CELL/2-.02)return false;
  const k=(j*n+i)*4;if(grid[k+2]>0)return false;
  const x0=i*CELL-half,z0=j*CELL-half;x=clamp(x,x0+reach,x0+CELL-reach);z=clamp(z,z0+reach,z0+CELL-reach);
  if(road&&offRoad(road.p,x,z)>road.w/2-inset)return false;
  for(const a of keep)if(Math.hypot(x-a.x,z-a.z)<a.r+reach)return false;
  // Stored as 32-bit floats, and read back as such by both sides.
  grid[k]=x;grid[k+1]=z;grid[k+2]=r;grid[k+3]=v;features.push({kind,x:grid[k],z:grid[k+1],r:grid[k+2],v:grid[k+3]});count[kind]++;return true;
 }
 roads.forEach((road,ri)=>{
  if(!(road.w>=3.4)||road.h==='pedestrian'||road.h==='track'||!Array.isArray(road.p)||road.p.length<2)return;
  const L=lengthOf(road.p);if(L<12)return;
  const H=(k,c)=>hash2(ri*31+k,c,seed),holes=clamp(Math.round(L/55),1,6),w=road.w;
  for(let k=0;k<holes;k++){
   // Potholes sit in the wheel tracks more often than the crown.
   const r=Math.min(mix(RELIEF.potholeR[0],RELIEF.potholeR[1],H(k,1)),w*.17),q=along(road.p,mix(4,L-4,H(k,2))),side=(H(k,3)<.5?-1:1)*mix(.12,.38,H(k,4))*w;
   put('pothole',q.x-q.dz*side,q.z+q.dx*side,r,-mix(RELIEF.pothole[0],RELIEF.pothole[1],H(k,5)),r*RELIEF.wobble,road,r*.9);
  }
  for(let k=0;k<Math.ceil(holes/2);k++){
   const r=Math.min(mix(RELIEF.heaveR[0],RELIEF.heaveR[1],H(k,11)),w*.3),q=along(road.p,mix(5,L-5,H(k,12))),side=(H(k,13)-.5)*Math.max(0,w-2*r-.4);
   put('heave',q.x-q.dz*side,q.z+q.dx*side,r,mix(RELIEF.heave[0],RELIEF.heave[1],H(k,14)),r*RELIEF.wobble,road,r*.8);
  }
  for(let k=0;k<holes+1;k++){
   // A repair runs with the road. Half width is .62 of the half length (see the shader), so reach is the diagonal.
   const hl=Math.min(mix(.7,1.45,H(k,21)),w*.28),q=along(road.p,mix(3,L-3,H(k,22))),side=(H(k,23)-.5)*Math.max(0,w-2*hl*.62-.5),yaw=Math.atan2(q.dx,q.dz);
   put('patch',q.x-q.dz*side,q.z+q.dx*side,hl,1+fract(yaw/Math.PI+1)*.999,hl*1.18+.05,road,hl*.62);
  }
  // Kerbside, where cars stand: a drip every so often.
  for(let k=0;k<Math.round(L/38);k++){
   const r=mix(.3,.7,H(k,31)),q=along(road.p,mix(2,L-2,H(k,32))),side=(H(k,33)<.5?-1:1)*Math.max(0,w/2-1.05);
   put('oil',q.x-q.dz*side,q.z+q.dx*side,r,2+mix(.35,.8,H(k,34)),r+.05,road,r*.5);
  }
 });
 // The stop lines of every junction: a few stains on each approach.
 junctions(roads).forEach((J,ji)=>{
  for(let k=0;k<5;k++){
   const a=hash2(ji,k,seed+9)*Math.PI*2,d=mix(4,15,hash2(ji,k,seed+10)),r=mix(.35,.95,hash2(ji,k,seed+11)),x=J.x+Math.sin(a)*d,z=J.z+Math.cos(a)*d;
   const road=roads.find(R=>R.w>=3.4&&offRoad(R.p,x,z)<R.w/2-r*.6);
   if(road)put('oil',x,z,r,2+mix(.45,.95,hash2(ji,k,seed+12)),r+.05,road,r*.5);
  }
 });
 const cell=(x,z)=>{const i=Math.floor((x+half)/CELL),j=Math.floor((z+half)/CELL);return i<0||j<0||i>=n||j>=n?-1:(j*n+i)*4;};
 return {grid,n,half,features,count,
  height(x,z){const k=cell(x,z);return k<0?0:cellHeight(grid[k],grid[k+1],grid[k+2],grid[k+3],x,z);},
  // 0..1 inside an oil stain, for the tyres.
  oil(x,z){const k=cell(x,z);if(k<0||grid[k+3]<2)return 0;return clamp(1.6-1.6*Math.hypot(x-grid[k],z-grid[k+1])/grid[k+2])*(grid[k+3]-2);}};
}

// ---- The ground the physics asks about ----
// vehicle-physics.js reads this every fixed step, for every wheel: height(x,z) is added to the ground under the
// wheel, grip(x,z,speed) scales its tyre friction. gfx-road.js fills it in for the world being shown and empties
// it when the feature is off, so the car never feels a hole that is not drawn.
// surface(x,z): 'asphalt' | 'paving' | 'dirt' under a wheel (road-surface.js fills it in), or null for asphalt.
export const roadGround={relief:null,water:null,surface:null,
 height(x,z){return this.relief?this.relief.height(x,z):0;},
 grip(x,z,speed=0){const d=this.water?this.water(x,z):0;return d>0?1-clamp(d/PUDDLE.deep)*(PUDDLE.slip+PUDDLE.plane*clamp(speed/25)):1;}};

// ---- Water ----
// One amount, 0 dry .. 1 soaked, for the whole street. Rain fills it; sun empties it, cloud slows that, and at
// night it lingers. gfx-reflect.js draws the wet look from this number.
export const WATER={riseBase:.012,rise:.075,manual:1/1.2,dryNight:1/260,drySun:1/55,cloudHold:.65,mudHold:.22};
export const wetTarget=rain=>clamp(rain*2.4);
export const sunAt=minutes=>Math.max(0,Math.sin((((minutes%1440)+1440)%1440/60-6)/12*Math.PI));
// Share of the water lost per second.
export function dryRate({sun=0,cloud=0,rain=0}={}){
 return (WATER.dryNight+(WATER.drySun-WATER.dryNight)*clamp(sun)*(1-WATER.cloudHold*clamp(cloud)))*(1-clamp(rain*5)); // nothing dries in drizzle
}
// state = {wet, mud}. manual: the wet-road button is on with no rain behind it, which floods the road at once.
// Mud is the damp that stays in unpaved ground after the tarmac has dried.
export function stepWater(state,dt,{rain=0,sun=0,cloud=0,manual=false}={}){
 const target=manual?1:wetTarget(rain),dry=dryRate({sun,cloud,rain});let w=state.wet;
 if(target>w)w=Math.min(target,w+dt*(manual?WATER.manual:WATER.riseBase+WATER.rise*rain));
 else w=Math.max(target,w-dt*dry);
 state.wet=w;state.mud=Math.max(w,state.mud-dt*dry*WATER.mudHold);return state;
}
// A weather picked by hand says what the day is, where the sky's own weather is a forecast that arrives and leaves
// in its own time. Picking a drier one drains the road as fast as the wet-road button floods it, and holds it
// there while the rain still in the air blends away: chosen clear, the road is dry, not damp for a quarter of a
// minute. picked: the chosen weather's rain, or null when the sky decides. Returns true when it took the step
// (stepWater must then be left out).
export function settleWater(state,dt,{picked=null,rain=0}={}){
 if(picked===null||rain<=picked+.02)return false;
 const target=wetTarget(picked);if(state.wet<=target&&state.mud<=target)return true;
 state.wet=Math.max(target,state.wet-dt*WATER.manual);state.mud=Math.max(state.wet,state.mud-dt*WATER.manual);return true;
}
// Puddles. The reflection shader floods every point whose "hollow rank" (0 lowest .. 1 highest, from its puddle
// mask) is under a line that rises with the wetness; the relief is added to that rank at `rank` per metre, so
// a pothole is under the line first and is the last to drain. Water does not stand on a hill either: the rank
// also rises with the slope (slopeRank), so by an 8% grade nothing floods. deep: water this deep costs a tyre
// all the grip standing water can cost it.
export const PUDDLE={rank:28,lo:.14,cover:.44,deep:.03,slip:.3,plane:.35,slope:300};
// gx, gz: the ground's gradient (rise over run) east and south.
export const slopeRank=(gx,gz)=>clamp((1-1/Math.hypot(1,gx,gz))*PUDDLE.slope);
export const floodLine=(wet,cover=PUDDLE.cover)=>mix(PUDDLE.lo,cover,clamp(wet));
// Metres of water over a point. rank: the puddle mask there (.5 where it is not known).
export function waterDepth(wet,relief=0,rank=.5,cover=PUDDLE.cover){
 if(!(wet>.02))return 0;
 return Math.max(0,(floodLine(wet,cover)-rank)/PUDDLE.rank-relief)*smooth(clamp(wet/.1));
}

// ---- Cracks ----
// Thin dark lines for the crack texture: the borders of a warped cell pattern, broken into runs, plus finer
// hairlines. step(ms) works for about that long and returns true once bytes is complete.
export function crackBaker(size){
 const bytes=new Uint8Array(size*size),wx=warp((x,y)=>fbm(x,y,4,4,611,2),1,4,4,612),gap=(x,y,p,seed)=>{const f1=worley(x,y,p,p,seed,.9);return worley.f2-f1;};let y=0;
 return {bytes,step(ms=Infinity){
  const t0=performance.now();
  for(;y<size;y++){
   if(performance.now()-t0>ms)return false;
   for(let x=0;x<size;x++){
    const u=x/size,v=y/size,b=.35*(wx(u*4,v*4)-.5),run=fbm(u*5,v*5,5,5,621,3);
    const wide=(1-Math.min(1,gap(u*9+b,v*9-b,9,631)/.05))*Math.min(1,Math.max(0,(run-.44)/.1)),fine=(1-Math.min(1,gap(u*23-b,v*23+b,23,641)/.09))*Math.min(1,Math.max(0,(.5-run)/.1))*.55;
    bytes[y*size+x]=Math.round(255*Math.max(0,wide,fine));
   }
  }
  return true;
 }};
}

// ---- Tyre marks ----
// How strongly a tyre is marking the road, 0..1: sliding sideways, spinning under power, or locked by the brakes.
export function skidStrength(wheel,speed=0,brake=0){
 if(!wheel?.contact||speed<2.5)return 0;
 const side=clamp((Math.abs(wheel.slipAngleRad??0)-.07)/.12),spin=clamp((Math.abs(wheel.rollingSlipEstimate??0)-.2)/.5),
  // A wheel that reports its own slip ratio needs no guess from the pedal: with ABS working it does not lock.
  lock=wheel.locked===undefined?clamp((brake-.75)/.25)*clamp((speed-5)/6)*.7:0;
 return clamp(Math.max(side,spin,lock))*clamp((wheel.loadN??0)/1200);
}
// A ring of quads, 4 vertices each: position xyz and (strength, time laid). The newest overwrites the oldest,
// so memory never grows. A mark is a run of quads that share their edges.
export function createSkidBuffer(segments=1536){
 const position=new Float32Array(segments*12),mark=new Float32Array(segments*8),index=new Uint32Array(segments*6);
 for(let i=0;i<segments;i++)index.set([i*4,i*4+2,i*4+1,i*4+1,i*4+2,i*4+3],i*6);
 const buf={segments,position,mark,index,head:0,laid:0,
  // a, b: the two ends, each {lx,ly,lz,rx,ry,rz,s} = its left and right edge points and strength.
  add(a,b,time){
   const i=buf.head,p=i*12,m=i*8;
   position.set([a.lx,a.ly,a.lz,a.rx,a.ry,a.rz,b.lx,b.ly,b.lz,b.rx,b.ry,b.rz],p);
   mark.set([a.s,time,a.s,time,b.s,time,b.s,time],m);
   buf.head=(i+1)%segments;buf.laid++;return i;
  },
  clear(){position.fill(0);mark.fill(0);buf.head=0;buf.laid=0;}};
 return buf;
}
// One wheel's pen. step() is given where the tyre touches the ground and which way it is moving, and lays a
// quad once it has moved far enough; a gap in the sliding, or a jump in position, lifts the pen.
export function createSkidTrack(buffer,{width=.19,minStep=.12,maxStep=2.2}={}){
 let last=null;
 return {
  step(x,y,z,strength,time){
   if(!(strength>.04)){last=null;return -1;}
   if(!last){last={x,y,z,s:0,edge:null};return -1;} // the first point only sets the start, faded in from nothing
   const dx=x-last.x,dz=z-last.z,l=Math.hypot(dx,dz);
   if(l>maxStep){last={x,y,z,s:0,edge:null};return -1;}
   if(l<minStep)return -1;
   const nx=-dz/l*width/2,nz=dx/l*width/2,b={lx:x+nx,ly:y,lz:z+nz,rx:x-nx,ry:y,rz:z-nz,s:strength};
   const a=last.edge??{lx:last.x+nx,ly:last.y,lz:last.z+nz,rx:last.x-nx,ry:last.y,rz:last.z-nz,s:last.s};
   last={x,y,z,s:strength,edge:b};return buffer.add(a,b,time);
  },
  lift(){last=null;}};
}

// Inside a road and how near its edge (first byte), and how near a road from outside it (second): one top-down
// map of the world, two bytes a texel. roads: [{w,h,p:[[x,z],…]}], half: the world's half-width in metres.
// A fifth to a third of a second for a district, which is why gfx-road-worker.js runs it.
export function bakeRoadField(roads,half,{texel=.4,fieldMax=2048,edgeReach=1.8,vergeReach=2.4}={}){
 const span=2*half,size=Math.min(fieldMax,Math.max(64,Math.ceil(span/texel))),rect={minX:-half,minZ:-half,maxX:half,maxZ:half},polys=[];
 for(const r of roads){
  if(!(r.w>0)||r.h==='pedestrian'||r.h==='track')continue;
  for(let i=1;i<r.p.length;i++){
   const [ax,az]=r.p[i-1],[bx,bz]=r.p[i],l=Math.hypot(bx-ax,bz-az);if(!l)continue;
   const dx=(bx-ax)/l,dz=(bz-az)/l,e=r.w*.25,h=r.w/2,x0=ax-dx*e,z0=az-dz*e,x1=bx+dx*e,z1=bz+dz*e;
   polys.push([[x0-dz*h,z0+dx*h],[x1-dz*h,z1+dx*h],[x1+dz*h,z1-dx*h],[x0+dz*h,z0-dx*h]]);
  }
 }
 const mask=footprintMask(polys,rect,size,size),inv=new Uint8Array(mask.length);for(let i=0;i<mask.length;i++)inv[i]=mask[i]?0:1;
 const px=size/span,edge=occlusionField(inv,size,size,edgeReach*px),verge=occlusionField(mask,size,size,vergeReach*px),bytes=new Uint8Array(size*size*2);
 for(let i=0;i<mask.length;i++){bytes[i*2]=edge[i];bytes[i*2+1]=verge[i];}
 return {bytes,size,rect,span};
}
