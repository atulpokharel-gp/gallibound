// Three.js builder for an OSM place (see places.js). Photographed CC0 PBR materials (ambientCG), HDRI sky (Poly Haven CC0).
import {roadFinish,lightAt} from './cinematic.js';
import * as T from '/vendor/three.module.js';
import {mergeGeometries} from '/vendor/utils/BufferGeometryUtils.js';

import {buildJunction} from './kanti-path.js';
import {drape} from './place-terrain.js';
import {buildFlora} from './place-flora.js';
import {createRoofKit} from './place-roofs.js';
const CHUNK=96,STOREY=3.2,TILE_W=8;
const rng=seed=>{let s=seed>>>0||1;return()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};};
const hashStr=str=>{let h=2166136261;for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}return h>>>0;};

export async function loadMaterialSet(names,{loader=new T.TextureLoader(),anisotropy=4}={}){
 const load=url=>new Promise((res,rej)=>loader.load(url,res,undefined,()=>rej(Error('texture failed: '+url))));
 const sets={};
 await Promise.all(names.flatMap(n=>['color','normal','rough'].map(async k=>{const t=await load(`/assets/pbr/${n}.${k}.jpg`);t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=anisotropy;if(k==='color')t.colorSpace=T.SRGBColorSpace;(sets[n]??={})[k]=t;})));
 return sets;
}
const tiled=(tex,rx,ry)=>{const t=tex.clone();t.needsUpdate=true;t.repeat.set(rx,ry);return t;};

// Each elevation repeats whole bays. The glass and frame masks follow
// the architectural layout, independent of the wall's stone normal map.
function facadeTexture(photo,{kind,tint,variant}){
 const W=768,H=308,shop=kind==='shop',rand=rng(271+variant);
 function layer(){
  const c=document.createElement('canvas');c.width=W;c.height=H;
  const ctx=c.getContext('2d');ctx.scale(W/512,H/205);return ctx;
 }
 const g=layer(),lights=layer(),glass=layer();
 function rect(ctx,color,x,y,w,h){ctx.fillStyle=color;ctx.fillRect(x,y,w,h);}
 function shade(ctx,x,y,w,h,a,b){
  const f=ctx.createLinearGradient(0,y,0,y+h);f.addColorStop(0,a);f.addColorStop(1,b);
  rect(ctx,f,x,y,w,h);
 }
 const ink='#211e1b',frame=['#50362a','#41251b','#344346','#3c4439','#542f24'][variant];
 rect(lights,'black',0,0,512,205);rect(glass,'black',0,0,512,205);
 g.drawImage(photo.image,0,0,512,205);
 g.globalCompositeOperation='multiply';rect(g,tint,0,0,512,205);g.globalCompositeOperation='source-over';
 shade(g,0,0,512,37,'#150c08a3','#22160e00');
 shade(g,0,166,512,39,'#1d160800',shop?'#150f0aaf':'#1d160831');
 for(let j=0;j<220;j++)shade(g,rand()*512,0,rand()*2+.4,rand()*85,'#371f1330','#15131000');
 rect(g,'#fff8dd66',0,200,512,2);rect(g,frame,0,202,512,3);
 function pane(x,y,w,h,lit){
  shade(g,x,y,w,h,'#698392','#172d34');
  rect(glass,'white',x,y,w,h);
  if(lit)shade(lights,x,y,w,h,'#ffe0a5','#8a4922');
  // Curtains, blinds, back wall and merchandise behind the shop glazing.
  if(shop){
   for(let shelf=0;shelf<3;shelf++){
    const base=y+h*(.51+shelf*.195);
    for(let a=3;a<w-5;a+=7){
     const b=3+rand()*12;
     rect(g,['#cfa669','#8a6850','#bf7146','#596351'][Math.floor(rand()*4)],x+a,base-b,5,b);
     rect(lights,'#291d14',x+a,base-b,5,b);
    }
    rect(g,ink,x,base,w,3);rect(lights,ink,x,base,w,3);
   }
  }else{
   for(let a=2;a<w*.33;a+=3){
    rect(g,'#ccbba066',x+a,y,2,h);rect(lights,'#4b321f99',x+a,y,2,h);
   }
   rect(g,'#140f0e77',x,y,w,5);
  }
 }
 if(shop){
  const colors=['#1c544d','#692e26','#244354','#685333','#35544c'];
  const names=['TEA HOUSE','MOMO KITCHEN','MOTOR WORKS','HILL BAKERY','PROVISIONS'];
  for(let b=0;b<2;b++){
   const x=12+b*252;
   rect(g,ink,x,20,236,177);
   rect(g,colors[(variant+b)%5],x+2,21,232,31);
   rect(g,'#e7bd83',x+4,22,228,1);
   for(const ctx of [g,lights]){
    ctx.fillStyle=ctx===g?'#ffeecc':'#ffdc93';ctx.font='bold 15px Georgia';ctx.textAlign='center';
    ctx.fillText(names[(variant+b)%5],x+118,42);
   }
   rect(g,'#987656',x+1,51,234,3);
   if((variant+b)%4===2||variant===4&&b===1){
    shade(g,x+6,62,224,132,'#262e31','#7d817a');
    for(let j=64;j<193;j+=4)rect(g,'#121c22aa',x+6,j,224,1.5);
   }else{
    for(let i=0;i<4;i++){
     const px=x+7+i*56;
     if(variant===3||variant===1&&b===0){
      shade(g,px,61,52,130,'#637e87','#221d18');
      rect(glass,'white',px,61,52,130);
      shade(lights,px,61,52,130,'#f7d49a','#4f311c');
      rect(g,ink,px,77,52,4);rect(lights,'black',px,77,52,4);
      for(let a=0;a<5;a++){
       rect(g,'#37291372',px+a*3,82,2,84);rect(lights,'#452f25a6',px+a*3,82,2,84);
      }
     }else pane(px,61,52,i===2?131:105,b===0||variant===0);
    }
    rect(g,frame,x+6,166,110,26);rect(g,frame,x+175,166,50,26);
    rect(g,'#cfb792',x+123,128,2,16);
   }
   shade(g,x,54,236,35,'#160b04c0','#130c0600');
   rect(g,'#ae9b80',x-2,195,240,4);
  }
 }else{
  const count=variant%2?3:2;
  for(let i=0;i<count;i++){
   const w=count===3?93:131,x=(i+.5)*512/count-w/2,y=32+variant*2;
   shade(g,x-12,y+111,w+24,28,'#24150895','#24150800');
   rect(g,ink,x-6,y-7,w+12,117);
   rect(g,frame,x-4,y-5,w+8,114);
   rect(g,'#dbc4a0',x-10,y-10,w+20,4);
   for(let j=0;j<3;j++){
    const a=x+3+j*w/3,lit=(i+variant)%2===0;
    pane(a,y+3,w/3-5,24,lit);pane(a,y+32,w/3-5,70,lit);
   }
   rect(g,'#c5b29c',x-10,y+110,w+20,5);rect(g,frame,x-10,y+115,w+20,4);
  }
 }
 const tex=(ctx,color)=>{
  const t=new T.CanvasTexture(ctx.canvas);
  if(color)t.colorSpace=T.SRGBColorSpace;
  t.wrapS=T.RepeatWrapping;t.wrapT=shop?T.ClampToEdgeWrapping:T.RepeatWrapping;t.anisotropy=4;return t;
 };
 return {color:tex(g,true),emissive:tex(lights,true),glass:tex(glass,false)};
}

function glazing(material,mask){
 material.onBeforeCompile=s=>{
  s.uniforms.paneMask={value:mask};
  s.fragmentShader='uniform sampler2D paneMask;\n'+s.fragmentShader
   .replace('#include <roughnessmap_fragment>',`
    #include <roughnessmap_fragment>
    float glassAmount=texture2D(paneMask,vMapUv).r;
    roughnessFactor=mix(roughnessFactor,.14,glassAmount);`)
   .replace('#include <metalnessmap_fragment>',`
    #include <metalnessmap_fragment>
    metalnessFactor=.42*glassAmount;`)
   .replace('#include <normal_fragment_maps>',`
    #include <normal_fragment_maps>
    normal=normalize(mix(normal,nonPerturbedNormal,glassAmount));`);
 };
 material.addEventListener('dispose',()=>mask.dispose());
}


export function makeWallMaterials(sets){
 const defs=[{photo:'PaintedPlaster017',tint:'#e9d9bd',kind:'upper'},{photo:'Bricks105',tint:'#f0cfae',kind:'upper'},{photo:'Concrete048',tint:'#d9d5c8',kind:'upper'},{photo:'PaintedPlaster017',tint:'#c9d6c4',kind:'upper'},{photo:'PaintedPlaster017',tint:'#dba88c',kind:'upper'}];
 const mats=[],shopMats=[];
 for(const [variant,d] of defs.entries()){const s=sets[d.photo];
  const mk=kind=>{const f=facadeTexture(s.color,{kind,tint:d.tint,variant});const m=new T.MeshStandardMaterial({map:f.color,normalMap:tiled(s.normal,TILE_W/2,STOREY/2),roughnessMap:tiled(s.rough,TILE_W/2,STOREY/2),roughness:1,metalness:0,emissive:0xffffff,emissiveMap:f.emissive,emissiveIntensity:0,normalScale:new T.Vector2(.7,.7)});glazing(m,f.glass);return m;};
  mats.push(mk('upper'));shopMats.push(mk('shop'));}
 return {upper:mats,shop:shopMats,all:[...mats,...shopMats]};
}

function wallGeometry(poly,y0,y1,uvU,uvV){ // poly is CCW-agnostic; normals point away from centroid
 const n=poly.length,pos=[],nor=[],uv=[],idx=[];let cx=0,cz=0;for(const p of poly){cx+=p[0];cz+=p[1];}cx/=n;cz/=n;
 for(let i=0;i<n;i++){const a=poly[i],b=poly[(i+1)%n],dx=b[0]-a[0],dz=b[1]-a[1],L=Math.hypot(dx,dz);if(L<.05)continue;let nx=dz/L,nz=-dx/L;if(nx*(a[0]-cx)+nz*(a[1]-cz)<0){nx=-nx;nz=-nz;}
  const o=pos.length/3;pos.push(a[0],y0,a[1],b[0],y0,b[1],b[0],y1,b[1],a[0],y1,a[1]);for(let k=0;k<4;k++)nor.push(nx,0,nz);
  const u0=0,u1=Math.max(1,Math.round(L/uvU))*(dx*nz-dz*nx>0?1:-1),v0=y0/uvV,v1=y1/uvV;uv.push(u0,v0,u1,v0,u1,v1,u0,v1);
  // winding so the face points along (nx,nz)
  const cross=dx*nz-dz*nx>0;if(cross)idx.push(o,o+1,o+2,o,o+2,o+3);else idx.push(o,o+2,o+1,o,o+3,o+2);}
 if(!pos.length)return null;const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(nor,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);return g;
}
function flatGeometry(poly,y,holes=[]){
 const contour=poly.map(p=>new T.Vector2(p[0],p[1])),tris=T.ShapeUtils.triangulateShape(contour,holes);if(!tris.length)return null;
 const pos=[],nor=[],uv=[];for(const p of poly){pos.push(p[0],y,p[1]);nor.push(0,1,0);uv.push(p[0]/4,p[1]/4);}
 const up=[];for(const t of tris){// ensure +Y facing
  const a=poly[t[0]],b=poly[t[1]],c=poly[t[2]],cr=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);up.push(...(cr<0?[t[0],t[1],t[2]]:[t[0],t[2],t[1]]));}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(nor,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(up);return g;
}
function ribbon(points,width,y,vTile){
 const pos=[],nor=[],uv=[],idx=[];let len=0;const n=points.length;
 for(let i=0;i<n;i++){const p=points[i],a=points[Math.max(0,i-1)],b=points[Math.min(n-1,i+1)];let dx=b[0]-a[0],dz=b[1]-a[1];const L=Math.hypot(dx,dz)||1;dx/=L;dz/=L;const nx=-dz,nz=dx,h=width/2;
  if(i>0)len+=Math.hypot(p[0]-points[i-1][0],p[1]-points[i-1][1]);
  pos.push(p[0]+nx*h,y,p[1]+nz*h,p[0]-nx*h,y,p[1]-nz*h);nor.push(0,1,0,0,1,0);uv.push(0,len/vTile,width/vTile,len/vTile);
  if(i>0){const o=(i-1)*2;idx.push(o,o+2,o+1,o+1,o+2,o+3);}}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(nor,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);
 return g;
}

const regionOf=terrain=>terrain&&terrain.max-terrain.min>20?'hills':'plains'; // relief decides tile roofs and conifers
// Thamel has close, mixed-use lanes. A street-facing wall can host a hanging
// sign, a striped valance and a run of lights. Nothing is baked into the map.
function nightMarket(place,root,disposables){
 const labels=[
  ['चिया','TEA ROOM','#274338','#ffda86'],['मोमो','MOMO BAR','#a22324','#ffedb4'],
  ['ठमेल','LIVE MUSIC','#251838','#ff83ba'],['यात्रा','TREKKING','#153b50','#77e6ef'],
  ['कफी','COFFEE','#40231e','#ffc387'],['हस्तकला','CRAFTS','#1e2c57','#e7dcfa'],
  ['खाजा','KITCHEN','#683926','#ffc983'],['पसल','TEXTILES','#224642','#afffd9']
 ];
 const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=1024;
 const ctx=canvas.getContext('2d');
 labels.forEach(([title,sub,bg,fg],i)=>{
  ctx.save();ctx.translate(i%4*256,Math.floor(i/4)*512);
  ctx.fillStyle=bg;ctx.fillRect(0,0,256,512);ctx.strokeStyle=fg;ctx.lineWidth=5;
  ctx.shadowColor=fg;ctx.shadowBlur=14;
  ctx.strokeRect(12,12,232,488);ctx.fillStyle=fg;ctx.textAlign='center';
  ctx.font='bold 66px "Nirmala UI", sans-serif';ctx.fillText(title,128,214,211);
  ctx.font='bold 32px Arial';ctx.fillText(sub,128,310,205);
  ctx.beginPath();ctx.moveTo(45,255);ctx.lineTo(211,255);ctx.stroke();
  for(const y of [82,420]){ctx.beginPath();ctx.arc(128,y,14,0,Math.PI*2);ctx.stroke();}
  ctx.restore();
 });
 const atlas=new T.CanvasTexture(canvas);atlas.colorSpace=T.SRGBColorSpace;atlas.anisotropy=4;
 const signMat=new T.MeshStandardMaterial({map:atlas,emissiveMap:atlas,emissive:0xffffff,roughness:.35});
 const bulbMat=new T.MeshBasicMaterial({color:0xffffff});
 const frameMat=new T.MeshLambertMaterial();
 const boxes=new T.InstancedMesh(new T.BoxGeometry(),frameMat,2400);
 const bulbs=new T.InstancedMesh(new T.IcosahedronGeometry(.063,0),bulbMat,2600);
 for(const mesh of [boxes,bulbs]){mesh.frustumCulled=false;mesh.count=0;root.add(mesh);}
 boxes.name='Thamel shop fittings';bulbs.name='Thamel festoon lights';
 disposables.push(signMat,frameMat,bulbMat,boxes,bulbs);
 const roads=new Map(),fronts=[],plates=new Map(),strings=[],cell=(x,z)=>Math.floor(x/24)+':'+Math.floor(z/24);
 for(const road of [...place.roads,...place.paths]){
  for(let i=1;i<road.p.length;i++){
   const [x,z]=road.p[i-1],[u,v]=road.p[i],steps=Math.ceil(Math.hypot(x-u,z-v)/2);
   for(let j=0;j<steps;j++){
    const a=x+(u-x)*j/steps,b=z+(v-z)*j/steps;
    const key=cell(a,b);
    if(!roads.has(key))roads.set(key,[]);
    roads.get(key).push([a,b,road.w]);
   }
  }
 }
 function frontage(b,base,variant){
  let best=null;
  for(let i=0;i<b.p.length;i++){
   const [ax,az]=b.p[i],[bx,bz]=b.p[(i+1)%b.p.length],len=Math.hypot(bx-ax,bz-az);
   if(len<3.8||len>34)continue;
   const x=(ax+bx)/2,z=(az+bz)/2,dx=(bx-ax)/len,dz=(bz-az)/len;
   for(const ox of [-12,12])for(const oz of [-12,12])for(const [u,v,w] of roads.get(cell(x+ox,z+oz))??[]){
    const lateral=(u-x)*dz-(v-z)*dx,d=Math.abs(lateral);
    if(d<1.65||d>w/2+4.5||Math.abs((u-x)*dx+(v-z)*dz)>1.5)continue;
    const score=d-w/2;
    if(best&&best.score<=score)continue;
    const side=Math.sign(lateral);
    best={x,z,dx,dz,nx:dz*side,nz:-dx*side,base,len,variant,score};
   }
  }
  if(!best)return;
  const {x,z,nx,nz,dx,dz,len}=best;
  fronts.push(best);
  const key=cell(x,z);
  if(!plates.has(key))plates.set(key,{p:[],uv:[],idx:[],x,z});
  const {p,uv,idx}=plates.get(key);
  const row=1-Math.floor(variant/4),col=variant%4;
  const ox=x+dx*len*.28,oz=z+dz*len*.28;
  const direction=Math.sign(nx*dz-nz*dx);
  for(const side of [-1,1]){
   const n=p.length/3;
   for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
    const offset=.95+(u-.5)*side*.86;
    p.push(ox+nx*offset+dx*.059*side*direction,base+2.86+v*1.72,oz+nz*offset+dz*.059*side*direction);
    uv.push((col+u)/4,(row+v)/2);
   }
   idx.push(n,n+1,n+2,n,n+2,n+3);
  }
 }
 const batch=[],matrix=new T.Matrix4(),color=new T.Color();
 function finish(){
  for(const {p,uv,idx,x,z} of plates.values()){
   const g=new T.BufferGeometry();
   g.setAttribute('position',new T.Float32BufferAttribute(p,3));
   g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();
   const mesh=new T.Mesh(g,signMat);mesh.name='Thamel shop signs';root.add(mesh);batch.push({mesh,x,z});
  }
  // Suspend wires between opposing buildings so both ends have a real anchor.
  const wire=[],paired=new Set();
  for(const a of fronts){
   if(paired.has(a))continue;
   let best=null,cost=Infinity;
   for(const b of fronts){
    const x=b.x-a.x,z=b.z-a.z;
    if(Math.abs(x)>21||Math.abs(z)>21||a.nx*b.nx+a.nz*b.nz>-.6)continue;
    const width=x*a.nx+z*a.nz,skew=Math.abs(x*a.dx+z*a.dz);
    if(width<4||width>20||skew>width*.65||paired.has(b))continue;
    if(width+skew<cost){cost=width+skew;best=b;}
   }
   if(!best)continue;
   paired.add(a);paired.add(best);
   const count=Math.ceil(cost/.67);
   for(const drop of [0,.33]){
    let last;
    for(let j=0;j<=count;j++){
     const t=j/count;
     const p=[a.x+(best.x-a.x)*t,4.78+a.base+(best.base-a.base)*t-(.46+drop)*4*t*(1-t),a.z+(best.z-a.z)*t];
     if(last)wire.push(...last,...p);
     if(drop&&j&&j<count)strings.push(p);
     last=p;
    }
   }
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(wire,3));
  const mat=new T.LineBasicMaterial({color:0x211d24});
  root.add(new T.LineSegments(geo,mat));disposables.push(mat);
  roads.clear();plates.clear();
 }
 let lastX=Infinity,lastZ=Infinity;
 function update({x,z}){
  if((x-lastX)**2+(z-lastZ)**2<36)return;
  lastX=x;lastZ=z;
  for(const b of batch)b.mesh.visible=(x-b.x)**2+(z-b.z)**2<145**2;
  boxes.count=bulbs.count=0;
  for(const [u,y,v] of strings){
   if((u-x)**2+(v-z)**2>82**2||bulbs.count>=bulbs.instanceMatrix.count)continue;
   bulbs.setMatrixAt(bulbs.count,matrix.makeTranslation(u,y-.055,v));
   bulbs.setColorAt(bulbs.count++,color.setHex(0xffc17d));
  }
  const nearby=fronts.filter(f=>(x-f.x)**2+(z-f.z)**2<87**2);
  for(const f of nearby){
   const {dx,dz,nx,nz,base,len,variant}=f,angle=Math.atan2(-dz,dx);
   function put(mesh,along,out,h,w,d,l,tint){
    if(mesh.count>=mesh.instanceMatrix.count)return;
    matrix.makeRotationY(angle).scale(new T.Vector3(w,d,l));
    matrix.setPosition(f.x+along*dx+nx*out,base+h,f.z+along*dz+nz*out);
    mesh.setMatrixAt(mesh.count,matrix);mesh.setColorAt(mesh.count++,color.set(tint));
   }
   put(boxes,len*.28,.95,3.72,.105,1.77,.91,0x27242a);
   put(boxes,len*.28,.68,4.56,.08,.09,1.39,0x292329);
   // Folded scarves and hanging textiles along the recessed side of the awning.
   if(variant===7||variant===3||variant===1){
    put(boxes,-.65,.29,2.06,2.14,.04,.05,0x42332a);
    const cloth=[0xaa273f,0xca7e18,0x315395,0x339189,0x922456,0xe1bf79,0x7b372a];
    for(let j=0;j<7;j++){
     const along=-1.5+j*.285,h=.94+.12*((j+variant)%4);
     put(boxes,along,.29,2.05-h/2,.273,h,.089,cloth[(j+variant)%7]);
     put(boxes,along,.29,2.14-h,.281,.045,.093,0xedd98d);
    }
   }
   const span=Math.min(len-.45,9.5),stripes=Math.ceil(span/.44);
   for(let j=0;j<stripes;j++){
    const s=((j+.5)/stripes-.5)*span;
    put(boxes,s,.55,2.39,span/stripes,.096,1.12,j%2?0xe2c49c:labels[variant][2]);
    put(bulbs,s,1.08,2.26-.10*Math.sin(Math.PI*(j+.5)/stripes),1,1,1,j%5?0xffbe67:0xffead2);
   }
  }
  for(const m of [boxes,bulbs]){m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;}
 }
 function addLightSources(lamps){
  for(const f of fronts){
   const source=new T.Vector3(f.x+f.nx*1.55,f.base+2.65,f.z+f.nz*1.55);
   source.shopColor=[0xffb96c,0xffac81,0xff799c,0x95dbff][f.variant%4];
   lamps.push(source);
  }
 }
 return {frontage,finish,update,addLightSources,night(n){signMat.emissiveIntensity=.13+1.75*n;bulbMat.color.setScalar(.38+4*n);}};
}

export function buildPlaceWorld(place,sets,{lamps=true,terrain=null,satellite=null,junction=null}={}){
 const height=terrain?.height??(()=>0);
 const root=new T.Group();root.name='place:'+place.id;const H=place.half,disposables=[];
 const market=place.id==='kathmandu-thamel'?nightMarket(place,root,disposables):null;
 const walls=makeWallMaterials(sets);disposables.push(...walls.all);
 // Ground
 const groundMat=new T.MeshStandardMaterial({map:tiled(sets.Ground111.color,H/6,H/6),normalMap:tiled(sets.Ground111.normal,H/6,H/6),roughnessMap:tiled(sets.Ground111.rough,H/6,H/6),color:0xa09584,roughness:1});
 if(satellite){ // Real land colour (Sentinel-2) under a photographed soil detail layer. Display only; geometry stays OSM/DEM.
  satellite.colorSpace=T.SRGBColorSpace;satellite.anisotropy=4;satellite.wrapS=satellite.wrapT=T.ClampToEdgeWrapping;
  const detail=tiled(sets.Ground111.color,H/6,H/6);detail.colorSpace=T.SRGBColorSpace;
  groundMat.map=satellite;groundMat.color.set(0xffffff);groundMat.userData.detail=detail;
  groundMat.onBeforeCompile=sh=>{sh.uniforms.detailMap={value:detail};
   sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D detailMap;')
    .replace('#include <map_fragment>','#include <map_fragment>\n diffuseColor.rgb*=mix(vec3(1.),texture2D(detailMap,vMapUv*'+(H/6).toFixed(2)+').rgb*1.9,.55);');};
  disposables.push(satellite,detail);
 }
 let groundGeometry;
 if(terrain){
  groundGeometry=new T.BufferGeometry();
  groundGeometry.setAttribute('position',new T.BufferAttribute(terrain.vertices,3));
  groundGeometry.setIndex(new T.BufferAttribute(terrain.indices,1));
  const uv=[];
  // The satellite crop covers the play area, excluding the DEM safety margin.
  const span=2*(satellite?H:terrain.half);
  for(let i=0;i<terrain.vertices.length;i+=3)uv.push(.5+terrain.vertices[i]/span,.5-terrain.vertices[i+2]/span);
  groundGeometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  groundGeometry.computeVertexNormals();
 }else groundGeometry=new T.PlaneGeometry(2*H+80,2*H+80).rotateX(-Math.PI/2);
 const ground=new T.Mesh(groundGeometry,groundMat);ground.name='ground';ground.receiveShadow=true;root.add(ground);disposables.push(groundMat);
 // Roads
 const asph=new T.MeshStandardMaterial({color:0xadaeb1,map:tiled(sets.Asphalt033.color,2,2),normalMap:tiled(sets.Asphalt033.normal,2,2),roughnessMap:tiled(sets.Asphalt033.rough,2,2),roughness:1,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
 const walk=new T.MeshStandardMaterial({map:tiled(sets.Concrete048.color,2,2),normalMap:tiled(sets.Concrete048.normal,2,2),roughnessMap:tiled(sets.Concrete048.rough,2,2),roughness:1,color:0xd2cdc0,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
 const wetRoad=roadFinish(asph);
 root.userData.setWet=wet=>{wetRoad(wet);walk.roughness=wet?.62:1;};
 disposables.push(asph,walk);
 const roadGeos=[],pathGeos=[],edgeGeos=[];
 // Ribbon UVs are metres/4 on both axes; texture repeat 2 => one photo tile per 2 m.
 place.paths.forEach((r,i)=>{pathGeos.push(ribbon(r.p,r.w,.018+(i%40)*.0003,4));});
 place.roads.forEach((r,i)=>{const y=.024+(i%60)*.0003;roadGeos.push(ribbon(r.p,r.w,y,4));edgeGeos.push(ribbon(r.p,r.w+1.4,y-.004,4));});
 const mkMesh=(geos,mat,name)=>{const g=geos.filter(Boolean);if(!g.length)return;const merged=mergeGeometries(g);const m=new T.Mesh(terrain?drape(merged,terrain):merged,mat);m.name=name;m.receiveShadow=true;root.add(m);g.forEach(x=>x.dispose());};
 mkMesh(pathGeos,walk,'paths');mkMesh(edgeGeos,walk,'road-shoulders');mkMesh(roadGeos,asph,'roads');
 // Centre lines on wide two-way roads
 const lineGeos=[];for(const r of place.roads){if(r.w>=6&&!r.o){for(let i=1;i<r.p.length;i++){const a=r.p[i-1],b=r.p[i],L=Math.hypot(b[0]-a[0],b[1]-a[1]);if(L<4)continue;const dx=(b[0]-a[0])/L,dz=(b[1]-a[1])/L;for(let s=1;s+2.2<L;s+=6){
  if(junction&&Math.hypot(a[0]+dx*s-junction.spawn.x,a[1]+dz*s-junction.spawn.z)<22)continue;
  lineGeos.push(ribbon([[a[0]+dx*s,a[1]+dz*s],[a[0]+dx*(s+2.2),a[1]+dz*(s+2.2)]],.14,.046,4));}}}}
 const lineMat=new T.MeshStandardMaterial({color:0xe8e2cf,roughness:.7,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});disposables.push(lineMat);mkMesh(lineGeos,lineMat,'road-lines');
 // Green + water
 const grass=new T.MeshStandardMaterial({color:0x66813f,roughness:1}),forest=new T.MeshStandardMaterial({color:0x3f5f31,roughness:1}),waterMat=new T.MeshStandardMaterial({color:0x35575f,roughness:.06,metalness:.1,envMapIntensity:1.4});disposables.push(grass,forest,waterMat);
 const gGeo={grass:[],wood:[]};for(const z of place.green){const g=flatGeometry(z.p,.012);if(g)gGeo[z.k==='wood'?'wood':'grass'].push(g);}
 mkMesh(gGeo.grass,grass,'green');mkMesh(gGeo.wood,forest,'wood');
 const wGeo=place.water.map(w=>flatGeometry(w.p,.02)).filter(Boolean);for(const w of place.waterways)wGeo.push(ribbon(w.p,w.w,.02,6));mkMesh(wGeo,waterMat,'water');
 // Buildings: chunked, per-material merged. Ground storey = shopfront, upper storeys = window bays.
 const buckets=new Map();
 const add=(cx,cz,matKey,geo)=>{if(!geo)return;const k=Math.floor(cx/CHUNK)+':'+Math.floor(cz/CHUNK)+':'+matKey;(buckets.get(k)??buckets.set(k,[]).get(k)).push(geo);};
 const roofKit=createRoofKit({sets,region:regionOf(terrain),rand:rng(hashStr(place.id)^0x2f1e)});disposables.push({dispose:()=>roofKit.dispose()});
 // Projecting shop canopies and ledges share one draw per district.
 const trim=[],matrix=new T.Matrix4();
 function ledges(b,base,h,mi){
  const poly=b.p;
  for(let i=0;i<poly.length;i++){
   const [x,z]=poly[i],[u,v]=poly[(i+1)%poly.length],len=Math.hypot(x-u,z-v);
   if(len<3.6||h<3.1)continue;
   matrix.makeRotationY(Math.atan2(z-v,u-x));
   matrix.scale(new T.Vector3(len-.12,.14,mi===2?.44:1.14));
   matrix.setPosition((x+u)*.5,base+2.32,(z+v)*.5);
   trim.push([matrix.clone(),[0x295952,0x713026,0x414953,0xa07748,0x325449][mi]]);
   if(h>5){
    matrix.makeRotationY(Math.atan2(z-v,u-x)).scale(new T.Vector3(len+.16,.17,.44));
    matrix.setPosition((x+u)*.5,base+3.19,(z+v)*.5);
    trim.push([matrix.clone(),0xc4b59e]);
   }
  }
 }
 const roofGeos=[];const roofMat=new T.MeshStandardMaterial({map:tiled(sets.Concrete048.color,1,1),color:0xa59c90,roughness:.95,normalMap:tiled(sets.Concrete048.normal,1,1),normalScale:new T.Vector2(.6,.6)});disposables.push(roofMat);
 place.buildings.forEach((b,bi)=>{const r=rng(hashStr(place.id)+bi*7919),mi=Math.floor(r()*walls.upper.length),h=b.h,floors=Math.max(1,Math.round(h/STOREY)),gh=Math.min(h,STOREY);
  const cx=b.p[0][0],cz=b.p[0][1];
  const levels=b.p.map(([x,z])=>height(x,z)),base=Math.max(...levels);
  ledges(b,base,h,mi);
  if(h>4.8)market?.frontage(b,base,(bi+mi*3)%8);
  const ground=wallGeometry(b.p,Math.min(...levels)-(terrain?.25:0),gh+base,TILE_W,STOREY);
  if(ground){
   const uv=ground.attributes.uv;
   for(let i=0;i<uv.count;i++)uv.setY(i,1+(uv.getY(i)*STOREY-base-gh)/gh);
   add(cx,cz,'s'+mi,ground);
  }
  if(h>gh+.5){
   const upper=wallGeometry(b.p,gh,h,TILE_W,STOREY);
   if(upper){
    const uv=upper.attributes.uv;
    for(let i=0;i<uv.count;i++)uv.setY(i,i%4<2?0:Math.max(1,floors-1));
    add(cx,cz,'u'+mi,upper.translate(0,base,0));
   }
  }
  if(roofKit.add(b,base,h))return;
  const roof=flatGeometry(b.p,base+h+.02);if(roof){roofGeos.push(roof);}
  if(h>=5){const rim=wallGeometry(b.p,base+h,base+h+.7,4,4);if(rim)roofGeos.push(rim);} });
 if(trim.length){
  const details=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshLambertMaterial(),trim.length);
  // Submit only nearby trim. Distant wall textures retain the storey lines.
  let lastX=Infinity,lastZ=Infinity;
  const color=new T.Color();
  details.frustumCulled=false;details.count=0;
  root.userData.updateTrim=({x,z})=>{
   if((x-lastX)**2+(z-lastZ)**2<100)return;
   lastX=x;lastZ=z;let count=0;
   for(const [pose,col] of trim){
    const e=pose.elements;
    if((x-e[12])**2+(z-e[14])**2>85**2)continue;
    details.setMatrixAt(count,pose);details.setColorAt(count++,color.set(col));
   }
   details.count=count;details.instanceMatrix.needsUpdate=true;
   if(details.instanceColor)details.instanceColor.needsUpdate=true;
  };
  details.name='shop-canopies';details.castShadow=details.receiveShadow=true;
  root.add(details);disposables.push(details,details.material);
 }
 market?.finish();
 roofKit.finish(root);
 for(const [k,geos] of buckets){const [,,tag]=k.split(':'),i=Number(tag.slice(1)),m=new T.Mesh(mergeGeometries(geos),tag[0]==='s'?walls.shop[i]:walls.upper[i]);m.castShadow=m.receiveShadow=true;m.name='buildings:'+k;m.userData.wall=true;root.add(m);geos.forEach(g=>g.dispose());}
 if(roofGeos.length){for(let i=0;i<roofGeos.length;i+=800){const m=new T.Mesh(mergeGeometries(roofGeos.slice(i,i+800)),roofMat);m.name='roofs';m.receiveShadow=true;root.add(m);}roofGeos.forEach(g=>g.dispose());}
 // Trees (OSM nodes + seeded scatter inside wooded areas)
 const trees=[...(junction?.trees.map(t=>[t.x,t.z,'garden'])??[]),...place.trees];const tr=rng(hashStr(place.id)^0x5bd1);
 for(const z of place.green){if(z.k!=='wood'&&z.p.length<4)continue;let minx=1e9,maxx=-1e9,minz=1e9,maxz=-1e9;for(const p of z.p){minx=Math.min(minx,p[0]);maxx=Math.max(maxx,p[0]);minz=Math.min(minz,p[1]);maxz=Math.max(maxz,p[1]);}
  const tries=Math.min(60,Math.floor((maxx-minx)*(maxz-minz)/(z.k==='wood'?60:300)));for(let i=0;i<tries&&trees.length<700;i++){const x=minx+tr()*(maxx-minx),y=minz+tr()*(maxz-minz);let c=false;for(let a=0,b=z.p.length-1;a<z.p.length;b=a++){const P=z.p[a],Q=z.p[b];if((P[1]>y)!==(Q[1]>y)&&x<(Q[0]-P[0])*(y-P[1])/(Q[1]-P[1])+P[0])c=!c;}if(c)trees.push([x,y]);}}
 const nearRoad=(x,z)=>{for(const r of place.roads){const lim=r.w/2+.9;for(let i=1;i<r.p.length;i++){const A=r.p[i-1],B=r.p[i],dx=B[0]-A[0],dz=B[1]-A[1],L2=dx*dx+dz*dz||1,t=Math.max(0,Math.min(1,((x-A[0])*dx+(z-A[1])*dz)/L2));if(Math.hypot(x-A[0]-t*dx,z-A[1]-t*dz)<lim)return true;}}return false;};
 for(let i=trees.length-1;i>=0;i--)if(nearRoad(trees[i][0],trees[i][1]))trees.splice(i,1); // OSM tree nodes are sometimes snapped onto the carriageway
 if(trees.length){const flora=buildFlora(trees,{height,rand:tr,region:regionOf(terrain)});root.add(flora.group);disposables.push({dispose:flora.dispose});}
 // Street lamps on drivable roads (pole + emissive head), every ~34 m
 let lampHeads=null;root.userData.lamps=[];
 if(lamps){const spots=[];for(const r of place.roads){if(r.w<5)continue;let acc=0;for(let i=1;i<r.p.length;i++){const a=r.p[i-1],b=r.p[i],L=Math.hypot(b[0]-a[0],b[1]-a[1]);if(!L)continue;const dx=(b[0]-a[0])/L,dz=(b[1]-a[1])/L;for(let s=acc?34-acc:6;s<L;s+=34){spots.push([a[0]+dx*s-dz*(r.w/2+.8),a[1]+dz*s+dx*(r.w/2+.8)]);}acc=(acc+L)%34;}}
  const list=spots.filter(p=>Math.abs(p[0])<H-3&&Math.abs(p[1])<H-3&&(!junction||Math.hypot(p[0]-junction.spawn.x,p[1]-junction.spawn.z)>56)).slice(0,500);
  if(list.length){const poles=new T.InstancedMesh(new T.CylinderGeometry(.06,.09,6,6),new T.MeshStandardMaterial({color:0x3b3f42,roughness:.6,metalness:.5}),list.length);lampHeads=new T.InstancedMesh(new T.SphereGeometry(.28,8,6),new T.MeshStandardMaterial({color:0xfff2d0,emissive:0xffd9a0,emissiveIntensity:0,roughness:.4}),list.length);const m=new T.Matrix4();
   list.forEach((p,i)=>{root.userData.lamps.push(new T.Vector3(p[0],height(...p)+5.7,p[1]));m.makeTranslation(p[0],height(...p)+3,p[1]);poles.setMatrixAt(i,m);m.makeTranslation(p[0],height(...p)+6.1,p[1]);lampHeads.setMatrixAt(i,m);});poles.name='lamp-poles';lampHeads.name='lamp-heads';root.add(poles,lampHeads);disposables.push(poles.material,poles.geometry,lampHeads.material,lampHeads.geometry);}}
 market?.addLightSources(root.userData.lamps);
 const junctionLights=junction&&buildJunction(T,junction,root,height,disposables);
 // Night/day: windows and lamps glow after dusk. minutes = clock minutes.
 let lastMinute=-1;
 const setNight=minutes=>{
  const minute=Math.floor(minutes);
  if(minute===lastMinute)return;
  lastMinute=minute;
  const n=lightAt(minutes).lamps;market?.night(n);junctionLights?.(n);
  for(const m of walls.upper)m.emissiveIntensity=n*1.05;
  for(const m of walls.shop)m.emissiveIntensity=.02+n*(market?1.05:.54);
  if(lampHeads)lampHeads.material.emissiveIntensity=n*4.2;
 };
 if(market){
  // Keep distant blocks out of the draw list once they are lost in the haze.
  const blocks=root.children.filter(o=>o.userData.wall);
  for(const m of blocks)m.geometry.computeBoundingSphere();
  const trimUpdate=root.userData.updateTrim;
  root.userData.updateTrim=p=>{
   trimUpdate?.(p);market.update(p);
   for(const mesh of blocks){
    const {center,radius}=mesh.geometry.boundingSphere;
    mesh.visible=(center.x-p.x)**2+(center.z-p.z)**2<(315+radius)**2;
   }
  };
 }
 root.userData.setNight=setNight;
 root.userData.dispose=()=>{root.traverse(o=>{if(o.geometry&&!disposables.includes(o.geometry))o.geometry.dispose();});for(const d of disposables){for(const key of ['map','emissiveMap','normalMap','roughnessMap'])d[key]?.dispose();d.dispose?.();}};
 return root;
}

export async function loadEnvironment(){
 const {HDRLoader}=await import('/vendor/loaders/HDRLoader.js');
 const sky=await new HDRLoader().loadAsync('/assets/sky/kloofendal_48d_partly_cloudy_puresky_1k.hdr');
 sky.mapping=T.EquirectangularReflectionMapping;
 // Three caches the prefiltered environment generated from this same sky.
 return sky;
}
