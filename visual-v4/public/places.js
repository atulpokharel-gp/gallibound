// Places layer: pure geometry for OSM-derived maps (no DOM, no Three). Coordinates: x east, z south, origin = place centre.
// Collision uses mapped buildings and labelled generated infill. Ground is flat; water is visual only.
export const MAX_COLLIDERS=3600,PLACE_GROUND=2*600; // vehicle-physics accepts groundSize 20..2000
export const CAR_CLEARANCE=2.6; // metres from a spawn to any building edge

const isPt=p=>Array.isArray(p)&&p.length===2&&Number.isFinite(p[0])&&Number.isFinite(p[1]);
const isPoly=(p,min)=>Array.isArray(p)&&p.length>=min&&p.every(isPt);
export function validatePlace(place){
 if(!place||place.schemaVersion!==2)throw Error('Unsupported place schema');
 if(!/^[a-z0-9-]{3,48}$/.test(place.id))throw Error('Bad place id');
 if(!place.source||place.source.license!=='ODbL 1.0'||!/OpenStreetMap contributors/.test(place.source.attribution||''))throw Error('Place lacks OSM/ODbL attribution');
 return validateGeometry(place);
}

// Authored districts share the geometry checks without claiming OSM provenance.
export function validateGeometry(place){
 if(!Number.isFinite(place.half)||place.half<50||place.half>600)throw Error('Bad place extent');
 for(const k of ['roads','paths','buildings','water','waterways','green','trees'])if(!Array.isArray(place[k]))throw Error('Missing '+k);
 const H=place.half+1;
 const inside=p=>Math.abs(p[0])<=H&&Math.abs(p[1])<=H;
 for(const r of place.roads){if(!isPoly(r.p,2)||!(r.w>0&&r.w<=20)||!r.p.every(inside))throw Error('Bad road');}
 for(const b of place.buildings){if(!isPoly(b.p,3)||!(b.h>=2&&b.h<=300))throw Error('Bad building');}
 for(const w of place.water)if(!isPoly(w.p,3))throw Error('Bad water');
 if(!place.roads.length||!place.buildings.length)throw Error('Place has no roads or no buildings');
 return place;
}

// Minimum-area oriented rectangle of a polygon (rotating over convex-hull edges).
export function convexHull(pts){const p=[...pts].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);if(p.length<3)return p;const cr=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);const lo=[];for(const q of p){while(lo.length>1&&cr(lo.at(-2),lo.at(-1),q)<=0)lo.pop();lo.push(q);}const up=[];for(const q of p.reverse()){while(up.length>1&&cr(up.at(-2),up.at(-1),q)<=0)up.pop();up.push(q);}return lo.slice(0,-1).concat(up.slice(0,-1));}
export function orientedBox(poly){
 const hull=convexHull(poly);let best=null;
 for(let i=0;i<hull.length;i++){const a=hull[i],b=hull[(i+1)%hull.length],L=Math.hypot(b[0]-a[0],b[1]-a[1]);if(L<1e-6)continue;const ux=(b[0]-a[0])/L,uz=(b[1]-a[1])/L,vx=-uz,vz=ux;
  let u0=Infinity,u1=-Infinity,v0=Infinity,v1=-Infinity;for(const q of hull){const u=q[0]*ux+q[1]*uz,v=q[0]*vx+q[1]*vz;if(u<u0)u0=u;if(u>u1)u1=u;if(v<v0)v0=v;if(v>v1)v1=v;}
  const A=(u1-u0)*(v1-v0);if(!best||A<best.A){const cu=(u0+u1)/2,cv=(v0+v1)/2;best={A,x:cu*ux+cv*vx,z:cu*uz+cv*vz,w:u1-u0,d:v1-v0,ux,uz};}}
 if(!best)return null;
 // Rapier rotates local +x to (cosθ,0,-sinθ), so θ = -atan2(uz,ux).
 return {x:best.x,z:best.z,width:Math.max(.5,best.w),depth:Math.max(.5,best.d),yaw:-Math.atan2(best.uz,best.ux)};
}

const polyArea=p=>Math.abs(p.reduce((v,q,i)=>{const n=p[(i+1)%p.length];return v+q[0]*n[1]-n[0]*q[1];},0))/2;
function clipHalf(poly,ux,uz,c,keepLess){ // Sutherland-Hodgman against the half-plane u.p <= c (keepLess) or >= c
 const out=[],f=q=>(keepLess?c-(q[0]*ux+q[1]*uz):(q[0]*ux+q[1]*uz)-c);
 for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],fa=f(a),fb=f(b);if(fa>=0)out.push(a);if((fa>=0)!==(fb>=0)){const t=fa/(fa-fb);out.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);}}
 return out;
}
// Tight boxes for a footprint: a single oriented box when it fills the box well, otherwise split along the long axis and recurse.
// (One box around an L-shaped or very large footprint would block neighbouring roads.)
export function decomposeFootprint(poly,{minFill=.72,maxDepth=6,maxBoxes=24}={}){
 const out=[];
 const go=(pl,depth)=>{if(out.length>=maxBoxes||pl.length<3)return;const a=polyArea(pl);if(a<2)return;const box=orientedBox(pl);if(!box)return;const fill=a/(box.width*box.depth);
  if(fill>=minFill||depth>=maxDepth||a<30||out.length>=maxBoxes-1){out.push(box);return;}
  // long axis direction in world space: box yaw = -atan2(uz,ux) => u = (cos yaw, -sin yaw); width is along u.
  const alongU=box.width>=box.depth,ux=alongU?Math.cos(box.yaw):Math.sin(box.yaw),uz=alongU?-Math.sin(box.yaw):Math.cos(box.yaw);
  const cs=pl.map(q=>q[0]*ux+q[1]*uz),lo=Math.min(...cs),hi=Math.max(...cs),c=(lo+hi)/2;
  const A=clipHalf(pl,ux,uz,c,true),B=clipHalf(pl,ux,uz,c,false);if(A.length<3||B.length<3||polyArea(A)<1||polyArea(B)<1){out.push(box);return;}go(A,depth+1);go(B,depth+1);};
 go(poly,0);return out;
}
export const boxPolygon=b=>{const c=Math.cos(b.yaw),s=Math.sin(b.yaw),ux=c,uz=-s,vx=s,vz=c,hw=b.width/2,hd=b.depth/2;return [[-hw,-hd],[hw,-hd],[hw,hd],[-hw,hd]].map(([u,v])=>[b.x+ux*u+vx*v,b.z+uz*u+vz*v]);};

export function pointInPoly(x,z,poly){let c=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])c=!c;}return c;}
export function distToPoly(x,z,poly){let d=Infinity;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[j],b=poly[i],dx=b[0]-a[0],dz=b[1]-a[1],L2=dx*dx+dz*dz;let t=L2?((x-a[0])*dx+(z-a[1])*dz)/L2:0;t=Math.max(0,Math.min(1,t));d=Math.min(d,Math.hypot(x-(a[0]+t*dx),z-(a[1]+t*dz)));}return d;}
const bbox=p=>{let a=Infinity,b=Infinity,c=-Infinity,d=-Infinity;for(const q of p){if(q[0]<a)a=q[0];if(q[0]>c)c=q[0];if(q[1]<b)b=q[1];if(q[1]>d)d=q[1];}return [a,b,c,d];};

// Uniform grid over buildings for clearance queries.
export function buildingIndex(place,cell=40){
 const grid=new Map(),items=place.buildings.map(b=>({p:b.p,h:b.h,box:bbox(b.p)}));
 const key=(i,j)=>i+','+j;
 items.forEach((it,n)=>{for(let i=Math.floor(it.box[0]/cell);i<=Math.floor(it.box[2]/cell);i++)for(let j=Math.floor(it.box[1]/cell);j<=Math.floor(it.box[3]/cell);j++){const k=key(i,j);(grid.get(k)||grid.set(k,[]).get(k)).push(n);}});
 return {items,clearance(x,z,reach=12){let best=Infinity;const seen=new Set();for(let i=Math.floor((x-reach)/cell);i<=Math.floor((x+reach)/cell);i++)for(let j=Math.floor((z-reach)/cell);j<=Math.floor((z+reach)/cell);j++){for(const n of grid.get(key(i,j))??[]){if(seen.has(n))continue;seen.add(n);const it=items[n];if(pointInPoly(x,z,it.p))return 0;best=Math.min(best,distToPoly(x,z,it.p));}}return best;}};
}

// Spawn points: along drivable roads, heading along the road, clear of buildings, spaced apart, central first.
export function pickSpawns(place,{count=8,spacing=35,clearance=CAR_CLEARANCE,colliders=null,index=colliders?buildingIndex({buildings:colliders.filter(b=>b.height!==4||b.yaw!==0||(b.width<place.half&&b.depth<place.half)).map(b=>({p:boxPolygon(b),h:b.height}))}):buildingIndex(place)}={}){
 const cand=[];
 for(const road of place.roads){if(road.w<3.4||road.h==='pedestrian'||road.h==='track')continue;
  for(let i=1;i<road.p.length;i++){const a=road.p[i-1],b=road.p[i],L=Math.hypot(b[0]-a[0],b[1]-a[1]);if(L<6)continue;const dx=(b[0]-a[0])/L,dz=(b[1]-a[1])/L;
   for(const t of L>24?[.25,.5,.75]:[.5]){const x=a[0]+(b[0]-a[0])*t,z=a[1]+(b[1]-a[1])*t;
    // The car body is ~2 m wide and ~4.5 m long: check the centre and both ends along the road.
    const ends=[[x,z],[x+dx*2.5,z+dz*2.5],[x-dx*2.5,z-dz*2.5]];
    const c=Math.min(...ends.map(e=>index.clearance(e[0],e[1])));if(c<clearance)continue;
    if(Math.abs(x)>place.half-25||Math.abs(z)>place.half-25)continue;
    cand.push({x,z,heading:Math.atan2(dx,dz),road:road.n??road.h,d:Math.hypot(x,z)});}}}
 cand.sort((p,q)=>p.d-q.d);const out=[];
 for(const c of cand){if(out.every(o=>Math.hypot(o.x-c.x,o.z-c.z)>=spacing))out.push({x:+c.x.toFixed(2),z:+c.z.toFixed(2),heading:+c.heading.toFixed(4),road:c.road});if(out.length>=count)break;}
 return out;
}

// Mapped footprints and mapped centre lines do not always agree: a house corner can sit inside the ribbon the
// road is drawn and driven on. Trim such a corner back to the road edge (a straight cut along the road), so the
// wall, its collider and its roof all clear the carriageway. Only shallow cuts are made; a building that sits
// across the road is left alone. Returns how many footprints were trimmed.
export function clearCarriageways(place,{margin=.15,maxCut=2.6,maxLoss=.4,pad=.3,bendPad=4}={}){
 const boxes=place.buildings.map(b=>bbox(b.p));let trimmed=0;
 for(const r of place.roads){
  if(r.w<3.4||r.h==='pedestrian'||r.h==='track'||r.h==='footway')continue;
  const lim=r.w/2+margin;
  for(let i=1;i<r.p.length;i++){
   const a=r.p[i-1],b=r.p[i],L=Math.hypot(b[0]-a[0],b[1]-a[1]);if(L<1)continue;
   const ux=(b[0]-a[0])/L,uz=(b[1]-a[1])/L,nx=-uz,nz=ux;
   // Where the road runs on nearly straight, the cut may reach past this segment's end; at a corner or a road end it may not.
   const onward=(p,q)=>{if(!p||!q)return pad;const l=Math.hypot(q[0]-p[0],q[1]-p[1])||1;return ((q[0]-p[0])*ux+(q[1]-p[1])*uz)/l>.9?bendPad:pad;},pad0=onward(r.p[i-2],a),pad1=onward(b,r.p[i+1]);
   const x0=Math.min(a[0],b[0])-lim,x1=Math.max(a[0],b[0])+lim,z0=Math.min(a[1],b[1])-lim,z1=Math.max(a[1],b[1])+lim;
   place.buildings.forEach((bd,k)=>{
    const bb=boxes[k];if(bb[0]>x1||bb[2]<x0||bb[1]>z1||bb[3]<z0||bd.pavilion)return;
    let cx=0,cz=0;for(const q of bd.p){cx+=q[0];cz+=q[1];}cx/=bd.p.length;cz/=bd.p.length;
    const side=Math.sign((cx-a[0])*nx+(cz-a[1])*nz),c=a[0]*nx+a[1]*nz+side*lim;
    if(!side||Math.abs((cx-a[0])*nx+(cz-a[1])*nz)<lim)return;
    const cut=clipHalf(bd.p,nx,nz,c,side>0); // the part on the road's side of its edge
    if(cut.length<3||polyArea(cut)<.02)return;
    for(const q of cut){const t=(q[0]-a[0])*ux+(q[1]-a[1])*uz,d=side*((q[0]-a[0])*nx+(q[1]-a[1])*nz);if(t<-pad0||t>L+pad1||lim-d>maxCut)return;}
    const keep=clipHalf(bd.p,nx,nz,c,side<0),area=polyArea(bd.p);
    if(keep.length<3||polyArea(keep)<Math.max(6,area*(1-maxLoss)))return;
    bd.p=keep.map(q=>[+q[0].toFixed(2),+q[1].toFixed(2)]);boxes[k]=bbox(bd.p);trimmed++;
   });
  }
 }
 return trimmed;
}

// Static colliders for the physics world: OSM building footprints (nearest drivable roads first) + a perimeter wall.
export function buildColliders(place,{max=MAX_COLLIDERS,minArea=12}={}){
 const road=[];for(const r of place.roads)for(let i=0;i<r.p.length;i++){road.push(r.p[i]);if(i>0)road.push([(r.p[i][0]+r.p[i-1][0])/2,(r.p[i][1]+r.p[i-1][1])/2]);}
 const ranked=[];for(const b of place.buildings){for(const box of decomposeFootprint(b.p)){if(box.width*box.depth<minArea)continue;
  let d=Infinity;for(const q of road){const e=Math.hypot(q[0]-box.x,q[1]-box.z);if(e<d)d=e;if(d<4)break;}ranked.push({d,box,h:b.h});}}
 ranked.sort((a,b)=>a.d-b.d);const kept=ranked.slice(0,Math.max(0,max-4));
 const boxes=kept.map(({box,h})=>{const hh=Math.min(h,40);return {x:+box.x.toFixed(2),y:hh/2,z:+box.z.toFixed(2),width:+box.width.toFixed(2),height:hh,depth:+box.depth.toFixed(2),yaw:+box.yaw.toFixed(4)};});
 const H=place.half+2,T=2;for(const [x,z,w,d] of [[0,-H,2*H,T],[0,H,2*H,T],[-H,0,T,2*H],[H,0,T,2*H]])boxes.push({x,y:2,z,width:w,height:4,depth:d,yaw:0});
 return {boxes,dropped:ranked.length-kept.length,total:ranked.length};
}

export function nearestRoadName(place,x,z){let best=null,bd=Infinity;for(const r of place.roads){for(let i=1;i<r.p.length;i++){const a=r.p[i-1],b=r.p[i],dx=b[0]-a[0],dz=b[1]-a[1],L2=dx*dx+dz*dz;let t=L2?((x-a[0])*dx+(z-a[1])*dz)/L2:0;t=Math.max(0,Math.min(1,t));const d=Math.hypot(x-(a[0]+t*dx),z-(a[1]+t*dz));if(d<bd){bd=d;best=r;}}}return best&&bd<Math.max(8,best.w)?(best.n||best.h.replace(/_/g,' ')+' road'):'off road';}

// Minimap transform: place metres -> canvas pixels (north up, x east, z south = canvas y down).
export function mapTransform(place,w,h,margin=6){const s=Math.min((w-2*margin)/(2*place.half),(h-2*margin)/(2*place.half));return {scale:s,x:x=>w/2+x*s,y:z=>h/2+z*s};}

export function placeSummary(place,colliders){const gen=place.buildings.filter(b=>b.inf).length;return `${place.name} · ${place.buildings.length-gen} mapped buildings${gen?` + ${gen} generated infill (not real footprints)`:''} · ${colliders.boxes.length} colliders${colliders.dropped?` (${colliders.dropped} far buildings visual-only)`:''}`;}
