// Three.js builder for an OSM place (see places.js). Photographed CC0 PBR materials (ambientCG), HDRI sky (Poly Haven CC0).
import * as T from '/vendor/three.module.js';
import {mergeGeometries} from '/vendor/utils/BufferGeometryUtils.js';

import {drape} from './place-terrain.js';
import {buildFlora} from './place-flora.js';
import {createRoofKit} from './place-roofs.js';
import {shade,groundField,dress,vary,applyMaps} from '/gfx-surface.js';
import {reflective} from '/gfx-reflect.js';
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

// One tile = TILE_W metres wide x one storey tall: plaster/brick photo + window bay. Normal/roughness stay photographic.
function facadeTexture(photo,{kind,tint}){
 const W=512,H=Math.round(512*STOREY/TILE_W),c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d');
 g.drawImage(photo.image,0,0,W,H);g.fillStyle=tint;g.globalCompositeOperation='multiply';g.fillRect(0,0,W,H);g.globalCompositeOperation='source-over';
 const e=document.createElement('canvas');e.width=W;e.height=H;const eg=e.getContext('2d');eg.fillStyle='#000';eg.fillRect(0,0,W,H);
 const bays=kind==='shop'?[]:[.25,.75];
 for(const [i,cx] of bays.entries()){const w=W*.12,h=H*.52,x=W*cx-w/2,y=H*.2;
  g.fillStyle='#3b2f26';g.fillRect(x-5,y-5,w+10,h+10);g.fillStyle='#202a2e';g.fillRect(x,y,w,h);g.fillStyle='rgba(150,180,190,.35)';g.fillRect(x,y,w,h*.38);
  g.fillStyle='#5a4a3c';g.fillRect(x-7,y+h+5,w+14,7);g.strokeStyle='#17110c';g.lineWidth=3;g.beginPath();g.moveTo(x+w/2,y);g.lineTo(x+w/2,y+h);g.moveTo(x,y+h*.5);g.lineTo(x+w,y+h*.5);g.stroke();
  if(i===0){eg.fillStyle='#ffc477';eg.fillRect(x,y,w,h);}}
 if(kind==='shop'){const x=W*.12,w=W*.76,y=H*.22,h=H*.76;g.fillStyle='#2b2723';g.fillRect(x-6,y-6,w+12,h+6);
  for(let i=0;i<10;i++){g.fillStyle=i%2?'#6e6a63':'#7b776f';g.fillRect(x+i*w/10,y,w/10-1,h);}
  g.fillStyle='#b8472f';g.fillRect(x-6,y-18,w+12,14);eg.fillStyle='#ffb25a';eg.fillRect(x+w*.1,y-14,w*.2,8);}
 const color=new T.CanvasTexture(c);color.colorSpace=T.SRGBColorSpace;color.wrapS=color.wrapT=T.RepeatWrapping;color.anisotropy=4;
 const emissive=new T.CanvasTexture(e);emissive.colorSpace=T.SRGBColorSpace;emissive.wrapS=emissive.wrapT=T.RepeatWrapping;
 return {color,emissive};
}

export function makeWallMaterials(sets){
 const defs=[{photo:'PaintedPlaster017',tint:'#e9d9bd',kind:'upper'},{photo:'Bricks105',tint:'#f0cfae',kind:'upper'},{photo:'Concrete048',tint:'#d9d5c8',kind:'upper'},{photo:'PaintedPlaster017',tint:'#c9d6c4',kind:'upper'},{photo:'PaintedPlaster017',tint:'#dba88c',kind:'upper'}];
 const mats=[],shopMats=[];
 for(const d of defs){const s=sets[d.photo];
  const mk=kind=>{const f=facadeTexture(s.color,{kind,tint:d.tint});const m=new T.MeshStandardMaterial({map:f.color,normalMap:tiled(s.normal,TILE_W/2,STOREY/2),roughnessMap:tiled(s.rough,TILE_W/2,STOREY/2),roughness:1,metalness:0,emissive:0xffffff,emissiveMap:f.emissive,emissiveIntensity:0,normalScale:new T.Vector2(.7,.7)});f.color.repeat.set(1,1);return shade(vary(m,{kind:'wall',height:'uv',base:STOREY}),{kind:'wall',height:'uv',base:STOREY,reach:.8});};
  mats.push(mk('upper'));shopMats.push(mk('shop'));}
 return {upper:mats,shop:shopMats,all:[...mats,...shopMats]};
}

function wallGeometry(poly,y0,y1,uvU,uvV){ // poly is CCW-agnostic; normals point away from centroid
 const n=poly.length,pos=[],nor=[],uv=[],idx=[];let cx=0,cz=0;for(const p of poly){cx+=p[0];cz+=p[1];}cx/=n;cz/=n;let u=0;
 for(let i=0;i<n;i++){const a=poly[i],b=poly[(i+1)%n],dx=b[0]-a[0],dz=b[1]-a[1],L=Math.hypot(dx,dz);if(L<.05)continue;let nx=dz/L,nz=-dx/L;if(nx*(a[0]-cx)+nz*(a[1]-cz)<0){nx=-nx;nz=-nz;}
  const o=pos.length/3;pos.push(a[0],y0,a[1],b[0],y0,b[1],b[0],y1,b[1],a[0],y1,a[1]);for(let k=0;k<4;k++)nor.push(nx,0,nz);
  const u0=u/uvU,u1=(u+L)/uvU,v0=y0/uvV,v1=y1/uvV;uv.push(u0,v0,u1,v0,u1,v1,u0,v1);
  // winding so the face points along (nx,nz)
  const cross=dx*nz-dz*nx>0;if(cross)idx.push(o,o+1,o+2,o,o+2,o+3);else idx.push(o,o+2,o+1,o,o+3,o+2);u+=L;}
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
export function buildPlaceWorld(place,sets,{lamps=true,terrain=null,satellite=null}={}){
 const height=terrain?.height??(()=>0);
 const root=new T.Group();root.name='place:'+place.id;const H=place.half,disposables=[];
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
 vary(groundMat,{tone:.12,damp:.5,scale:37}); // after the satellite patch, which it keeps
 // Contact shade: the ground, roads and paths darken beside every footprint (gfx-surface.js).
 const field=groundField({minX:-H-40,minZ:-H-40,maxX:H+40,maxZ:H+40},()=>place.buildings.map(b=>b.p));disposables.push(field);shade(groundMat,{kind:'ground',field});
 let groundGeometry;
 if(terrain){
  groundGeometry=new T.BufferGeometry();
  groundGeometry.setAttribute('position',new T.BufferAttribute(terrain.vertices,3));
  groundGeometry.setIndex(new T.BufferAttribute(terrain.indices,1));
  const uv=[];
  for(let i=0;i<terrain.vertices.length;i+=3)uv.push(.5+terrain.vertices[i]/(2*terrain.half),.5-terrain.vertices[i+2]/(2*terrain.half));
  groundGeometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  groundGeometry.computeVertexNormals();
 }else groundGeometry=new T.PlaneGeometry(2*H+80,2*H+80).rotateX(-Math.PI/2);
 const ground=new T.Mesh(groundGeometry,groundMat);ground.name='ground';ground.receiveShadow=true;root.add(ground);disposables.push(groundMat);
 // Roads
 const asph=new T.MeshStandardMaterial({map:tiled(sets.Asphalt033.color,2,2),normalMap:tiled(sets.Asphalt033.normal,2,2),roughnessMap:tiled(sets.Asphalt033.rough,2,2),roughness:1,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
 const walk=new T.MeshStandardMaterial({map:tiled(sets.Concrete048.color,2,2),normalMap:tiled(sets.Concrete048.normal,2,2),roughnessMap:tiled(sets.Concrete048.rough,2,2),roughness:1,color:0xd2cdc0,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
 disposables.push(asph,walk);shade(vary(asph,{tone:.14,damp:.7}),{kind:'ground',field});shade(vary(walk,{tone:.13,damp:.5}),{kind:'ground',field});
 const roadGeos=[],pathGeos=[],edgeGeos=[];
 // Ribbon UVs are metres/4 on both axes; texture repeat 2 => one photo tile per 2 m.
 place.paths.forEach((r,i)=>{pathGeos.push(ribbon(r.p,r.w,.018+(i%40)*.0003,4));});
 place.roads.forEach((r,i)=>{const y=.024+(i%60)*.0003;roadGeos.push(ribbon(r.p,r.w,y,4));edgeGeos.push(ribbon(r.p,r.w+1.4,y-.004,4));});
 const mkMesh=(geos,mat,name)=>{const g=geos.filter(Boolean);if(!g.length)return;const merged=mergeGeometries(g);const m=new T.Mesh(terrain?drape(merged,terrain):merged,mat);m.name=name;m.receiveShadow=true;root.add(m);g.forEach(x=>x.dispose());};
 mkMesh(pathGeos,walk,'paths');mkMesh(edgeGeos,walk,'road-shoulders');mkMesh(roadGeos,asph,'roads');
 // Centre lines on wide two-way roads
 const lineGeos=[];for(const r of place.roads){if(r.w>=6&&!r.o){for(let i=1;i<r.p.length;i++){const a=r.p[i-1],b=r.p[i],L=Math.hypot(b[0]-a[0],b[1]-a[1]);if(L<4)continue;const dx=(b[0]-a[0])/L,dz=(b[1]-a[1])/L;for(let s=1;s+2.2<L;s+=6){lineGeos.push(ribbon([[a[0]+dx*s,a[1]+dz*s],[a[0]+dx*(s+2.2),a[1]+dz*(s+2.2)]],.14,.046,4));}}}}
 const lineMat=new T.MeshStandardMaterial({color:0xe8e2cf,roughness:.7,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});disposables.push(lineMat);mkMesh(lineGeos,lineMat,'road-lines');
 // Green + water
 const grass=new T.MeshStandardMaterial({color:0x66813f,roughness:1}),forest=new T.MeshStandardMaterial({color:0x3f5f31,roughness:1}),waterMat=new T.MeshStandardMaterial({color:0x35575f,roughness:.06,metalness:.1,envMapIntensity:1.4});disposables.push(grass,forest,waterMat);
 // Flat-shape UVs are metres/4, so these take ordinary maps: one grass tile per 2.4 m, a broader one under trees.
 vary(applyMaps(grass,'grass',{repeat:[1.67,1.67]}),{tone:.2,damp:0});vary(applyMaps(forest,'grass',{repeat:[1.1,1.1],normalScale:1.3}),{tone:.22,damp:0});applyMaps(waterMat,'water',{repeat:[.66,.66],normalScale:.45});
 const gGeo={grass:[],wood:[]};for(const z of place.green){const g=flatGeometry(z.p,.012);if(g)gGeo[z.k==='wood'?'wood':'grass'].push(g);}
 mkMesh(gGeo.grass,grass,'green');mkMesh(gGeo.wood,forest,'wood');
 // Wet roads and paths mirror the street in their puddles; a pond mirrors its banks (gfx-reflect.js).
 reflective(asph);reflective(walk,{cover:.3,tile:9,damp:.7});reflective(waterMat,{kind:'water',bodies:place.water.map(w=>w.p),height});
 const wGeo=place.water.map(w=>flatGeometry(w.p,.02)).filter(Boolean);for(const w of place.waterways)wGeo.push(ribbon(w.p,w.w,.02,6));mkMesh(wGeo,waterMat,'water');
 // Buildings: chunked, per-material merged. Ground storey = shopfront, upper storeys = window bays.
 const buckets=new Map();
 const add=(cx,cz,matKey,geo)=>{if(!geo)return;const k=Math.floor(cx/CHUNK)+':'+Math.floor(cz/CHUNK)+':'+matKey;(buckets.get(k)??buckets.set(k,[]).get(k)).push(geo);};
 const roofKit=createRoofKit({sets,region:regionOf(terrain),rand:rng(hashStr(place.id)^0x2f1e)});disposables.push({dispose:()=>roofKit.dispose()});
 const roofGeos=[];const roofMat=new T.MeshStandardMaterial({map:tiled(sets.Concrete048.color,1,1),color:0xa59c90,roughness:.95,normalMap:tiled(sets.Concrete048.normal,1,1),normalScale:new T.Vector2(.6,.6)});disposables.push(roofMat);vary(applyMaps(roofMat,'concrete',{repeat:[2,2]}),{tone:.12,damp:.6});
 place.buildings.forEach((b,bi)=>{const r=rng(hashStr(place.id)+bi*7919),mi=Math.floor(r()*walls.upper.length),h=b.h,floors=Math.max(1,Math.round(h/STOREY)),gh=Math.min(h,STOREY);
  const cx=b.p[0][0],cz=b.p[0][1];
  const levels=b.p.map(([x,z])=>height(x,z)),base=Math.max(...levels);
  const ground=wallGeometry(b.p,Math.min(...levels)-(terrain?.25:0),gh+base,TILE_W,STOREY);
  if(ground)for(let i=0;i<ground.attributes.uv.count;i++)ground.attributes.uv.array[2*i+1]-=base/STOREY;add(cx,cz,'s'+mi,ground);
  if(h>gh+.5){add(cx,cz,'u'+mi,wallGeometry(b.p,gh,h,TILE_W,STOREY)?.translate(0,base,0));}
  if(roofKit.add(b,base,h))return;
  const roof=flatGeometry(b.p,base+h+.02);if(roof){roofGeos.push(roof);}
  if(h>=5){const rim=wallGeometry(b.p,base+h,base+h+.7,4,4);if(rim)roofGeos.push(rim);} });
 roofKit.finish(root);
 for(const [k,geos] of buckets){const [,,tag]=k.split(':'),i=Number(tag.slice(1)),m=new T.Mesh(mergeGeometries(geos),tag[0]==='s'?walls.shop[i]:walls.upper[i]);m.castShadow=m.receiveShadow=true;m.name='buildings:'+k;m.userData.wall=true;root.add(m);geos.forEach(g=>g.dispose());}
 if(roofGeos.length){for(let i=0;i<roofGeos.length;i+=800){const m=new T.Mesh(mergeGeometries(roofGeos.slice(i,i+800)),roofMat);m.name='roofs';m.receiveShadow=true;root.add(m);}roofGeos.forEach(g=>g.dispose());}
 // Trees (OSM nodes + seeded scatter inside wooded areas)
 const trees=[...place.trees];const tr=rng(hashStr(place.id)^0x5bd1);
 for(const z of place.green){if(z.k!=='wood'&&z.p.length<4)continue;let minx=1e9,maxx=-1e9,minz=1e9,maxz=-1e9;for(const p of z.p){minx=Math.min(minx,p[0]);maxx=Math.max(maxx,p[0]);minz=Math.min(minz,p[1]);maxz=Math.max(maxz,p[1]);}
  const tries=Math.min(60,Math.floor((maxx-minx)*(maxz-minz)/(z.k==='wood'?60:300)));for(let i=0;i<tries&&trees.length<700;i++){const x=minx+tr()*(maxx-minx),y=minz+tr()*(maxz-minz);let c=false;for(let a=0,b=z.p.length-1;a<z.p.length;b=a++){const P=z.p[a],Q=z.p[b];if((P[1]>y)!==(Q[1]>y)&&x<(Q[0]-P[0])*(y-P[1])/(Q[1]-P[1])+P[0])c=!c;}if(c)trees.push([x,y]);}}
 const nearRoad=(x,z)=>{for(const r of place.roads){const lim=r.w/2+.9;for(let i=1;i<r.p.length;i++){const A=r.p[i-1],B=r.p[i],dx=B[0]-A[0],dz=B[1]-A[1],L2=dx*dx+dz*dz||1,t=Math.max(0,Math.min(1,((x-A[0])*dx+(z-A[1])*dz)/L2));if(Math.hypot(x-A[0]-t*dx,z-A[1]-t*dz)<lim)return true;}}return false;};
 for(let i=trees.length-1;i>=0;i--)if(nearRoad(trees[i][0],trees[i][1]))trees.splice(i,1); // OSM tree nodes are sometimes snapped onto the carriageway
 if(trees.length){const flora=buildFlora(trees,{height,rand:tr,region:regionOf(terrain)});root.add(flora.group);disposables.push({dispose:flora.dispose});}
 // Street lamps on drivable roads (pole + emissive head), every ~34 m
 let lampHeads=null;
 if(lamps){const spots=[];for(const r of place.roads){if(r.w<5)continue;let acc=0;for(let i=1;i<r.p.length;i++){const a=r.p[i-1],b=r.p[i],L=Math.hypot(b[0]-a[0],b[1]-a[1]);if(!L)continue;const dx=(b[0]-a[0])/L,dz=(b[1]-a[1])/L;for(let s=acc?34-acc:6;s<L;s+=34){spots.push([a[0]+dx*s-dz*(r.w/2+.8),a[1]+dz*s+dx*(r.w/2+.8)]);}acc=(acc+L)%34;}}
  const list=spots.filter(p=>Math.abs(p[0])<H-3&&Math.abs(p[1])<H-3).slice(0,500);
  if(list.length){const poles=new T.InstancedMesh(new T.CylinderGeometry(.06,.09,6,6),new T.MeshStandardMaterial({color:0x3b3f42,roughness:.6,metalness:.5}),list.length);lampHeads=new T.InstancedMesh(new T.SphereGeometry(.28,8,6),new T.MeshStandardMaterial({color:0xfff2d0,emissive:0xffd9a0,emissiveIntensity:0,roughness:.4}),list.length);const m=new T.Matrix4();
   list.forEach((p,i)=>{m.makeTranslation(p[0],height(...p)+3,p[1]);poles.setMatrixAt(i,m);m.makeTranslation(p[0],height(...p)+6.1,p[1]);lampHeads.setMatrixAt(i,m);});dress(poles.material,'metal');poles.name='lamp-poles';lampHeads.name='lamp-heads';root.add(poles,lampHeads);disposables.push(poles.material,poles.geometry,lampHeads.material,lampHeads.geometry);}}
 // Night/day: windows and lamps glow after dusk. minutes = clock minutes.
 const setNight=minutes=>{const h=minutes/60,n=h>=19.2||h<5.3?1:h>=18?(h-18)/1.2:h<6.5?1-(h-5.3)/1.2:0;for(const m of walls.all)m.emissiveIntensity=n*.9;if(lampHeads)lampHeads.material.emissiveIntensity=n*3;return n;};
 root.userData.setNight=setNight;
 root.userData.dispose=()=>{root.traverse(o=>{if(o.geometry&&!disposables.includes(o.geometry))o.geometry.dispose();});for(const d of disposables){for(const key of ['map','emissiveMap','normalMap','roughnessMap'])d[key]?.dispose();d.dispose?.();}};
 return root;
}

export async function loadEnvironment(renderer,url){
 const {HDRLoader}=await import('/vendor/loaders/HDRLoader.js'),tex=await new HDRLoader().loadAsync(url);tex.mapping=T.EquirectangularReflectionMapping;
 const pm=new T.PMREMGenerator(renderer),env=pm.fromEquirectangular(tex).texture;tex.dispose();pm.dispose();return env;
}
