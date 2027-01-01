// Trees for OSM places: three species (broadleaf, conifer, palm) chosen by region, merged per species and instanced.
// All procedural, original geometry; vertex colours carry the shading so no texture licences are involved.
import * as T from '/vendor/three.module.js';
import {mergeGeometries} from '/vendor/utils/BufferGeometryUtils.js';

const col=(g,hex,shade=true)=>{ // flat colour + darker underside, as non-indexed position/normal/color only
 const c=new T.Color(hex),n=g.index?g.toNonIndexed():g;n.deleteAttribute('uv');
 const p=n.attributes.position;let lo=1e9,hi=-1e9;for(let i=0;i<p.count;i++){lo=Math.min(lo,p.getY(i));hi=Math.max(hi,p.getY(i));}
 const a=new Float32Array(p.count*3);for(let i=0;i<p.count;i++){const k=shade?.62+.38*((p.getY(i)-lo)/Math.max(1e-6,hi-lo)):1;a[3*i]=c.r*k;a[3*i+1]=c.g*k;a[3*i+2]=c.b*k;}
 n.setAttribute('color',new T.BufferAttribute(a,3));return n;
};
const lumpy=(g,seed,amount)=>{ // deterministic radial noise so each blob is not a perfect sphere
 const p=g.attributes.position,v=new T.Vector3();
 for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i);const k=1+amount*Math.sin(v.x*5.1+seed)*Math.cos(v.y*4.3+seed*1.7)*Math.sin(v.z*4.7+seed*.6);p.setXYZ(i,v.x*k,v.y*k,v.z*k);}
 g.computeVertexNormals();return g;
};
const at=(g,x,y,z,sx=1,sy=1,sz=1,ry=0,rz=0)=>{g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(x,y,z),new T.Quaternion().setFromEuler(new T.Euler(0,ry,rz)),new T.Vector3(sx,sy,sz)));return g;};

function broadleaf(){
 const parts=[col(at(new T.CylinderGeometry(.13,.24,3,7),0,1.5,0),0x4b3b2b,false)];
 const blobs=[[0,4.6,0,1.9],[1.1,3.9,.5,1.4],[-1.0,4.0,-.6,1.45],[.3,5.5,-.3,1.3],[-.4,3.8,1.1,1.2],[.9,4.7,-1,1.15]];
 const greens=[0x4f7436,0x5c8240,0x44692f,0x628a45,0x4a6f35,0x56793a];
 blobs.forEach(([x,y,z,r],i)=>parts.push(col(at(lumpy(new T.IcosahedronGeometry(1,2),i*2.3,.16),x,y,z,r,r*.86,r),greens[i%greens.length])));
 return mergeGeometries(parts);
}
function conifer(){
 const parts=[col(at(new T.CylinderGeometry(.1,.2,1.6,6),0,.8,0),0x4a3a2b,false)];
 [[1.9,2.6,1.4],[1.55,2.4,3],[1.2,2.2,4.5],[.8,2,5.9]].forEach(([r,h,y],i)=>parts.push(col(at(new T.ConeGeometry(r,h,9,1),0,y,0,1,1,1,i),[0x2f4f2d,0x35572f,0x2c4a2a,0x3a5d33][i])));
 return mergeGeometries(parts);
}
function palm(){
 const parts=[];
 for(let i=0;i<6;i++)parts.push(col(at(new T.CylinderGeometry(.13-.008*i,.15-.008*i,1.35,6),Math.sin(i*.5)*.18,.68+i*1.3,0,1,1,1,0,-.05*i),0x8a7a62,false));
 const top=7.9;
 for(let i=0;i<9;i++){const a=i/9*Math.PI*2,f=at(new T.ConeGeometry(.42,3.6,4,1),0,0,0);f.rotateZ(-Math.PI/2+.0);f.translate(1.8,0,0);
  f.rotateZ(-.55);f.rotateY(a);f.translate(.3,top,0);parts.push(col(f,i%2?0x4f7a34:0x5d8a3c,false));}
 parts.push(col(at(new T.IcosahedronGeometry(.35,1),.3,top,0),0x6b5a3c,false));
 return mergeGeometries(parts);
}

// region: 'hills' (conifer + broadleaf), 'plains' (palm + broadleaf). Returns {group, dispose, counts}.
export function buildFlora(trees,{height=()=>0,rand,region='plains',cap=700}={}){
 const group=new T.Group();group.name='flora';
 const kinds={broadleaf:{make:broadleaf,list:[]},conifer:{make:conifer,list:[]},palm:{make:palm,list:[]}};
 const pConifer=region==='hills'?.5:region==='terai'?.02:.04,pPalm=region==='plains'?.22:region==='terai'?.1:.01;
 for(const t of trees.slice(0,cap)){const r=rand();kinds[t[2]==='garden'?'broadleaf':r<pConifer?'conifer':r<pConifer+pPalm?'palm':'broadleaf'].list.push(t);}
 const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.95,metalness:0}),disposables=[mat],m=new T.Matrix4(),q=new T.Quaternion(),e=new T.Euler(),s=new T.Vector3(),p=new T.Vector3(),c=new T.Color(),counts={};
 for(const [name,{make,list}] of Object.entries(kinds)){
  counts[name]=list.length;if(!list.length)continue;
  const geo=make(),mesh=new T.InstancedMesh(geo,mat,list.length);mesh.name='trees-'+name;mesh.castShadow=true;mesh.receiveShadow=false;
  list.forEach((t,i)=>{const sc=(t[2]==='garden'?1.39:name==='palm'?.8:.75)+rand()*.7;e.set((rand()-.5)*.06,rand()*Math.PI*2,(rand()-.5)*.06);q.setFromEuler(e);
   m.compose(p.set(t[0],height(t[0],t[1]),t[1]),q,s.set(sc*(.9+rand()*.2),sc,sc*(.9+rand()*.2)));mesh.setMatrixAt(i,m);
   mesh.setColorAt(i,c.setRGB(1+.18*(rand()-.5),1+.14*(rand()-.5),1+.18*(rand()-.5)));});
  mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  group.add(mesh);disposables.push(geo);
 }
 return {group,counts,dispose:()=>disposables.forEach(d=>d.dispose())};
}
