import * as T from '/vendor/three.module.js';
import {VILLAGE} from './pipal-danda.js';
import {gatesFor,gateScale,along} from './road-network.js';

const timber=0x4b211c,red=0xa33020,brass=0xe7a745,slate=0x283940;
const flags=[0x267ec1,0xfff9df,0xe04a32,0x39a669,0xf9be35];

// Batch the eaves, lanterns and roof tiles into two draws per scene, and the pennants into a third: they are
// thin cloth, named so that gfx-sss.js lets the sun through them.
function build(group){
 const blocks=[],lights=[],pennants=[],dummy=new T.Object3D();
 function box(color,x,y,z,w,h,d,roll=0,yaw=0,lit=false){
  dummy.position.set(x,y,z);dummy.rotation.set(0,yaw,roll);dummy.scale.set(w,h,d);dummy.updateMatrix();
  (lit==='cloth'?pennants:lit?lights:blocks).push([dummy.matrix.clone(),new T.Color(color)]);
 }
 function roof(x,y,z,w,d,steps){
  box(timber,x,y-.14,z,w,.26,d);
  box(brass,x,y-.03,z,w+.09,.065,d+.09);
  for(let i=0;i<steps;i++){
   const k=i/steps;
   box(i%2?slate:0x3d5257,x,y+.07+i*.135,z,w*(1-.68*k),.15,d*(1-.76*k));
  }
  box(brass,x,y+.1+steps*.135,z,w*.38,.15,.24);
 }
 function finish(){
  for(const parts of [blocks,lights,pennants]){
   if(!parts.length)continue;
   const mat=parts===lights?new T.MeshBasicMaterial({toneMapped:false}):new T.MeshLambertMaterial();if(parts===pennants)mat.name='prayer-flags';
   const mesh=new T.InstancedMesh(new T.BoxGeometry(),mat,parts.length);
   parts.forEach(([matrix,color],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color);});
   mesh.receiveShadow=true;group.add(mesh);
  }
 }
 return {box,roof,finish};
}

function nameplate(gate){
 const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=192;
 const ctx=canvas.getContext('2d');
 ctx.fillStyle='#103839';ctx.fillRect(0,0,1024,192);
 ctx.strokeStyle='#f1bc63';ctx.lineWidth=9;ctx.strokeRect(5,5,1014,182);
 ctx.textAlign='center';ctx.font='bold 86px Arial';ctx.fillStyle='#fff7dc';
 ctx.fillText(gate.label.toUpperCase(),512,94,765);
 ctx.font='bold 56px sans-serif';ctx.fillStyle='#ffd991';ctx.fillText(gate.local,512,161);
 for(const x of [75,949]){
  ctx.beginPath();ctx.moveTo(x,142);ctx.lineTo(x,55);ctx.moveTo(x-30,87);ctx.lineTo(x,54);ctx.lineTo(x+30,87);ctx.stroke();
 }
 const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
 const plate=new T.Mesh(new T.PlaneGeometry(7.9,1.48),new T.MeshBasicMaterial({map,toneMapped:false}));
 plate.rotation.y=Math.PI;
 plate.position.set(0,5.55,-.56);
 return plate;
}

function arch(gate){
 const group=new T.Group(),{box,roof,finish}=build(group);
 group.add(nameplate(gate));
 for(const x of [-6,6]){
  const s=Math.sign(x);
  box(slate,x,.51,0,1.35,1.02,1.65);
  box(red,x,3.38,0,.94,5.1,1.08);
  for(const h of [1,1.3,4.25,4.65,5.86])box(brass,x,h,0,1.11,.13,1.22);
  for(const a of [-1,1])box(timber,x+a*.37,3,0,.1,3.4,1.13);
  box(timber,x-s*.94,4.42,0,2.5,.32,.63,-s*.69);
  box(timber,x,5.8,0,1.63,.6,1.6);
  const lx=s*4.65;
  box(brass,lx,5,-.93,.05,1.9,.05);
  for(const z of [-.93,.93]){
   box(red,lx,4.55,z,.55,.84,.55);
   box(0xffb444,lx,4.55,z,.58,.56,.58,0,0,true);
   box(brass,lx,4,z,.07,.31,.07);
  }
 }
 box(timber,0,5.55,0,13.6,1.7,1.05);
 box(red,0,5.55,0,13,1.45,1.07);
 for(let i=-10;i<=10;i++)box(brass,i*.67,6.32,0,.24,.36,2.35);
 roof(0,6.53,0,15,3.7,7);
 roof(0,7.67,0,7,2.55,5);
 box(brass,0,8.76,0,.22,1.05,.22);
 for(let i=0;i<25;i++){
  const x=(i-12)*.43;
  box(flags[i%5],x,4.13+.019*x*x,-1.14,.36,.5,.04,x*.04,0,'cloth');
 }
 finish();
 return group;
}

function markings(gate,terrain){
 const points=[];
 function vertex(forward,side){
  const {x,z}=along(gate,-forward,side);
  points.push(x,(terrain?.height(x,z)??0)+.085,z);
 }
 function stripe(distance,a,b,thickness){
  for(const [i,j] of [[0,0],[1,0],[0,1],[1,0],[1,1],[0,1]]){
   const [u,v]=i?b:a;
   vertex(distance+u+j*thickness,v);
  }
 }
 const scale=Math.min(1,gate.width/6);
 // Sample each arrow on the heightfield so it follows uphill and banked roads.
 for(let dist=7;dist<=gate.reach;dist+=12){
  for(const s of [-1,1]){
   stripe(dist,[0,0],[1.08*scale,s*1.65*scale],.36);
   stripe(dist,[-1,s*gate.width*.43],[-1,s*(gate.width*.43-.13)],3);
  }
 }
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
 return new T.Mesh(geometry,new T.MeshBasicMaterial({color:0xffcc63,toneMapped:false,side:T.DoubleSide}));
}

function hillside(place,terrain){
 const group=new T.Group(),{box,roof,finish}=build(group);
 for(const b of place.buildings){
  const [x0,z0]=b.p[0],[x1,z1]=b.p[2],x=(x0+x1)/2,z=(z0+z1)/2;
  const y=terrain.height(x,z)+b.h;
  if(!b.pavilion){
   box(red,x,y+.15,z,x1-x0+.72,.3,z1-z0+.72);
   box(0xb64b2b,x,y+.42,z,x1-x0-.3,.3,z1-z0-.3);
   if(Math.abs(x)===16&&z>=-44){
    const side=Math.sign(x),floor=y-b.h;
    // Striped canvas shades line the market, leaving the shoulders free.
    for(let j=-6;j<=6;j++){
     const color=j%2?0xffe4ac:z<-15?0x17736b:red;
     box(color,side*9,floor+3.15,z+j*.75,2.1,.12,.75,side*.17);
     box(color,side*8,floor+2.8,z+j*.75,.1,.38,.75);
    }
    for(const dz of [-4,0,4]){
     box(timber,side*9.92,floor+1.45,z+dz,.2,2.9,.19);
     box(0xffcf70,side*9.5,floor+2.35,z+dz,.4,.54,.4,0,0,true);
    }
   }
   continue;
  }
  for(let i=0;i<3;i++){
   const h=y+i*4,w=16-i*4;
   roof(x,h,z,w,w,13-i*2);
   if(i<2){
    box(red,x,h+2.5,z,w-7,3,w-7);
    for(let j=-2;j<=2;j++)box(timber,x+j*(w-8)/4,h+2.7,z,.34,2,w-6.9);
   }
  }
  box(brass,x,y+15,z,.42,3,.42);
  // Carved timber entrance and illuminated windows over the pavilion's base.
  box(timber,x,2.45,z-6.05,12.4,5,.22);
  for(const dx of [-4.5,-1.5,1.5,4.5]){
   box(red,x+dx,2.15,z-6.22,2.7,4.2,.16);
   box(0xffae48,x+dx,2.18,z-6.35,1.95,2.83,.15,0,0,true);
   for(let j=-2;j<=2;j++)box(timber,x+dx+j*.4,2.18,z-6.46,.11,3,.14);
   for(let j=-2;j<=2;j++)box(timber,x+dx,2.18+j*.54,z-6.48,2.1,.1,.17);
  }
  for(let j=0;j<3;j++)box(slate,x,.12+j*.18,z-6.6,13-j,.23,3-j*.62);
  for(const dx of [-8,8])box(timber,x+dx,4.3,z-7.9,.15,8.6,.15);
  for(let i=-16;i<=16;i++){
   box(timber,x+i*.49,4.18+.017*i*i,z-7.9,.65,.045,.05,.067*i);
   box(flags[(i+20)%5],x+i*.49,3.85+.017*i*i,z-7.9,.43,.6,.04,.05*i,0,'cloth');
  }
 }
 // Step the tea beds across the hillside, clear of the roads and market.
 for(const side of [-1,1])for(let i=0;i<15;i++){
  const z=-125+i*3;
  box(i%2?0x718d32:0x567b2a,side*95,terrain.height(95,z)+.25,z,75,.75,1.9);
 }
 finish();
 group.add(ridges());
 return group;
}

// Layer broken ridgelines around the valley, with a lower forested foreground.
function ridges(){
 const coords=[],colors=[],indices=[];
 const n=180;
 for(let row=0;row<4;row++)for(let i=0;i<n;i++){
  const a=2*Math.PI*i/n,noise=Math.sin(7*a)+.6*Math.cos(15*a)+.24*Math.sin(37*a);
  const h=105+noise*31,r=[263,294,325,350][row]+Math.sin(17*a)*6;
  const y=[-20,23+noise*8,h*.68,h][row];
  const color=new T.Color([0x274b37,0x436843,0x546461,h>126?0xe2ebe6:0x70858c][row]);
  coords.push(Math.sin(a)*r,y,Math.cos(a)*r);
  colors.push(color.r,color.g,color.b);
  if(row){
   const j=row*n+i,k=row*n+(i+1)%n;
   indices.push(j-n,j,k,k,k-n,j-n);
  }
 }
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(coords,3));
 geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 geo.setIndex(indices);geo.computeVertexNormals();
 return new T.Mesh(geo,new T.MeshLambertMaterial({vertexColors:true,flatShading:true,side:T.DoubleSide}));
}

// Only the active map owns sign textures, scenery and instance buffers.
export function createRoadGate(scene,graph){
 let current;
 return function setMap(place,terrain){
  if(current){
   scene.remove(current);
   current.traverse(o=>{
    if(o.isInstancedMesh)o.dispose();
    o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose();
   });
  }
  current=new T.Group();
  const id=place?.id??'street';
  if(id==='street')current.add(ridges());
  if(id===VILLAGE.id)current.add(hillside(place,terrain));
  scene.add(current);
  return gatesFor(id).map(gate=>{
   const destination=graph.byId.get(gate.to);
   const label=gate.to==='street'?'Asan':destination.name.split(',')[0];
   const local=destination.local??(gate.to==='street'?'असन':gate.to===VILLAGE.id?'पीपल डाँडा':destination.country);
   const portal=arch({label,local});
   portal.scale.x=gateScale(gate);
   portal.position.set(gate.x,terrain?.height(gate.x,gate.z)??0,gate.z);
   if(terrain)portal.quaternion.copy(terrain.rotation(gate.x,gate.z,gate.heading));
   else portal.rotation.y=gate.heading;
   const paint=markings(gate,terrain);
   current.add(portal,paint);
   return {...gate,label,paint,portal};
  });
 };
}
