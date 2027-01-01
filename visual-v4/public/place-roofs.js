// Roofs for OSM buildings: pitched tile/tin on small houses (hill and Newar style), flat concrete with water tank elsewhere.
import * as T from '/vendor/three.module.js';
import {mergeGeometries} from '/vendor/utils/BufferGeometryUtils.js';
import {orientedBox} from './places.js';
import {dress,vary} from '/gfx-surface.js';

const area=p=>Math.abs(p.reduce((v,q,i)=>{const n=p[(i+1)%p.length];return v+q[0]*n[1]-n[0]*q[1];},0))/2;
const inside=(x,y,poly)=>{let c=false;for(let a=0,b=poly.length-1;a<poly.length;b=a++){const P=poly[a],Q=poly[b];if((P[1]>y)!==(Q[1]>y)&&x<(Q[0]-P[0])*(y-P[1])/(Q[1]-P[1])+P[0])c=!c;}return c;};

function stripes(){ // corrugated tin, drawn once
 const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d');
 for(let x=0;x<64;x++){const k=.5+.5*Math.sin(x/64*Math.PI*8);g.fillStyle=`rgb(${Math.round(150+80*k)},${Math.round(150+80*k)},${Math.round(150+80*k)})`;g.fillRect(x,0,1,64);}
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;return t;
}

// Gabled prism over an oriented box. Ridge runs along the longer side; slight eave overhang.
function gable(box,rise,over=.45){
 const w=box.width/2+over,d=box.depth/2+over,alongX=w>=d,hx=w,hz=d,r=rise;
 const A=[-hx,0,-hz],B=[hx,0,-hz],C=[hx,0,hz],D=[-hx,0,hz];
 const R1=alongX?[-hx,r,0]:[0,r,-hz],R2=alongX?[hx,r,0]:[0,r,hz];
 const tris=alongX?[[A,B,R2],[A,R2,R1],[D,R1,R2],[D,R2,C],[A,R1,D],[B,C,R2]]:[[A,R1,R2],[A,R2,D],[B,C,R2],[B,R2,R1],[A,B,R1],[D,R2,C]];
 const pos=[],uv=[];for(const t of tris)for(const v of t){pos.push(...v);uv.push(v[0]/2,v[2]/2);}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals();
 return g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(box.x,0,box.z),new T.Quaternion().setFromEuler(new T.Euler(0,box.yaw,0)),new T.Vector3(1,1,1)));
}

export function createRoofKit({sets,region,rand}){
 const disposables=[],buckets=new Map(),tanks=[],tin=stripes();disposables.push(tin);
 const tile=(color)=>{const m=new T.MeshStandardMaterial({map:sets.Bricks105.color.clone(),normalMap:sets.Bricks105.normal.clone(),roughness:.9,color,side:T.DoubleSide});
  for(const k of ['map','normalMap']){m[k].wrapS=m[k].wrapT=T.RepeatWrapping;m[k].repeat.set(.7,.7);m[k].needsUpdate=true;}m.map.colorSpace=T.SRGBColorSpace;return vary(dress(m,'brickwear',{normal:0}),{tone:.13,damp:.3});};
 const sheet=color=>{const m=new T.MeshStandardMaterial({map:tin,color,roughness:.45,metalness:.55,side:T.DoubleSide});return vary(dress(m,'metal',{normal:.5}),{tone:.12,damp:.35});};
 const mats={terracotta:tile(0xd98a62),slate:tile(0x9a8f88),tinGrey:sheet(0xb8bcbc),tinBlue:sheet(0x5f86b0),tinRed:sheet(0xb5543f)};
 disposables.push(...Object.values(mats));
 const pickPitched=()=>{const r=rand();return region==='hills'?(r<.55?'terracotta':r<.75?'slate':r<.9?'tinRed':'tinBlue'):(r<.4?'terracotta':r<.7?'tinGrey':r<.85?'tinBlue':'tinRed');};
 const tankGeo=new T.CylinderGeometry(.55,.55,1.1,10);tankGeo.translate(0,.55+.35,0);
 const standGeo=new T.BoxGeometry(.9,.35,.9);standGeo.translate(0,.175,0);
 return {
  // Returns true when the roof was handled as a pitched roof (caller skips the flat cap).
  add(b,base,h){
   const A=area(b.p),n=b.p.length;
   if(n>=4&&n<=10&&A>=14&&A<=260&&h<=11&&rand()<(region==='hills'?.8:.38)){
    const box=orientedBox(b.p);if(box&&Math.min(box.width,box.depth)>2.5){
     const key=pickPitched(),g=gable(box,Math.min(box.width,box.depth)*(key.startsWith('tin')?.2:.3),key.startsWith('tin')?.3:.5);g.translate(0,base+h,0);
     (buckets.get(key)??buckets.set(key,[]).get(key)).push(g);return true;}
   }
   if(A>30&&rand()<(region==='hills'?.3:.65)){let cx=0,cz=0;for(const p of b.p){cx+=p[0];cz+=p[1];}cx/=n;cz/=n;
    if(inside(cx,cz,b.p))tanks.push([cx,base+h+.02,cz,rand()<.8?0:1]);}
   return false;
  },
  finish(root){
   for(const [key,geos] of buckets){const m=new T.Mesh(mergeGeometries(geos),mats[key]);m.name='pitched-roofs:'+key;m.castShadow=m.receiveShadow=true;root.add(m);geos.forEach(g=>g.dispose());}
   if(tanks.length){
    const tm=new T.MeshStandardMaterial({color:0xffffff,roughness:.55}),sm=new T.MeshStandardMaterial({color:0x6b6a65,roughness:.9});disposables.push(tm,sm,tankGeo,standGeo);dress(sm,'concrete');
    const tk=new T.InstancedMesh(tankGeo,tm,tanks.length),st=new T.InstancedMesh(standGeo,sm,tanks.length),m=new T.Matrix4(),c=new T.Color();
    tanks.forEach(([x,y,z,blue],i)=>{m.makeTranslation(x,y,z);tk.setMatrixAt(i,m);st.setMatrixAt(i,m);tk.setColorAt(i,c.set(blue?0x2f6fa8:0x1c2022));});
    tk.name='roof-tanks';tk.castShadow=true;st.name='roof-tank-stands';root.add(tk,st);
   }
  },
  dispose(){disposables.forEach(d=>d.dispose());}
 };
}
