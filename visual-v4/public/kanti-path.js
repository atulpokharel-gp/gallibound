// Original scenery for the eastern approach to Thamel. Use the local OSM
// Kanti Path centreline as a survey axis. +u faces east, +v runs south.
// All dimensions and street furniture are artistic approximations.
export function kantiJunction(place){
 if(place.id!=='kathmandu-thamel')return null;
 const road=place.roads.find(r=>r.n==='Kanti Path'&&r.p.length>=2);
 if(!road)return null;
 const [x,z]=road.p.at(-1),[sx,sz]=road.p.at(-2);
 const yaw=Math.atan2(sx-x,sz-z),c=Math.cos(yaw),s=Math.sin(yaw);
 const point=(u,v)=>({x:x+c*u+s*v,z:z-s*u+c*v});
 const spawn={...point(1.95,-2.4),heading:yaw,road:'Kanti Path',scenic:true};
 const boxes=[],parts=[],trees=[],lights=[];
 const solid=(u,v,width,depth,height,turn=0)=>boxes.push({...point(u,v),width,depth,height,y:height/2,yaw:yaw+turn});
 let base=null;
 const add=(u,v,y,w,h,d,color,turn=0,type='box',tilt=0)=>parts.push({...point(u,v),y,w,h,d,color,yaw:yaw+turn,type,tilt,base});
 const cream=0xe5c5a5,wine=0x923c33,stone=0xc6b4a3,iron=0x384249,white=0xe4e0ce;
 // Sidewalk slabs are short enough to follow the DEM. Keep side streets open.
 function pavement(u,v,end,width,side){
  const n=Math.ceil((end-v)/2),step=(end-v)/n;
  for(let i=0;i<n;i++){
   const t=v+(i+.5)*step;
   add(u+side*width/2,t,.025,width,.13,step+.01,stone);
   add(u+side*.09,t,.075,.18,.13,step-.02,i%2?0xddd8c9:0x676363);
  }
 }
 for(const side of [-1,1]){
  pavement(side*7.14,7,side>0?43:46,3.8,side);
  pavement(side*7.65,-40,-7,3.25,side);
 }
 // Each wall has a matching collision strip. Railings leave a clear walking
 // lane between the street and the grounds, with gaps at the crossing.
 function boundary(u,v,length,turn,fence=false){
  const n=Math.ceil(length/3),step=length/n;
  const at=(t,y,w,h,d,tint)=>add(u+Math.sin(turn)*t,v+Math.cos(turn)*t,y,w,h,d,tint,turn);
  solid(u,v,.32,length,fence?4:2.85,turn);
  for(let i=0;i<n;i++){
   const t=(i+.5)*step-length/2;
   at(t,.32,.34,.96,step+.02,fence?0x9b7c69:wine);
   at(t,2.85,.41,.13,step+.02,fence?iron:0x73504a);
   if(fence){
    at(t,2.22,.16,3.35,.15,0x92b3b2);
    at(t,3.84,.08,.08,step+.03,iron);
    for(let j=0;j<10;j++)at(t+step*(j-4.5)/10,2.3,.052,3.08,.048,0x617078);
   }else at(t,1.79,.31,2,step+.01,cream);
  }
 }
 boundary(11.1,25.5,36,0);
 boundary(34,7.5,46,Math.PI/2-.022);
 boundary(11.1,-24,33,0,true);
 boundary(37,-7.45,52,Math.PI/2-.022,true);
 boundary(-11.1,-31,21,0);
 boundary(-11.1,-11,7,0);
 boundary(-29,-7.9,36,Math.PI/2-.025);
 for(const side of [-1,1])for(const v of [-37,-32,-27,14,19,24,29,34]){
  if(side<0&&v>0)continue;
  const u=side*(v<0?7.8:7.34);
  solid(u,v,.11,5,1);
  for(const t of [-2.5,0,2.5])add(u,v+t,.53,.084,1,.084,white);
  for(const y of [.45,.97])add(u,v,y,.07,.072,5.04,white);
 }
 // Cream gatehouse with an open central arch and a red tiled cornice.
 for(const offset of [-2.9,2.9]){
  const v=-17.5+offset;
  solid(-11.18,v,1.1,1.5,4.45);
  add(-11.18,v,2.14,1.1,4.44,1.5,cream);
  for(const y of [.58,3.5,4.42])add(-11.18,v,y,1.32,.18,1.73,wine);
  add(-11.18,v,4.71,1.22,.48,1.47,0x63463b,0,'cap');
 }
 for(let i=0;i<=18;i++){
  const a=Math.PI*i/18;
  add(-11.16,-17.5+2.32*Math.cos(a),2.5+2.32*Math.sin(a),.98,.55,.45,cream,Math.PI/2, 'box',Math.PI/2-a);
 }
 // Blue-green traffic shelter beside the southeast corner.
 solid(10,11,1.6,2.4,2.8);
 add(10,11,.69,1.64,1.35,2.44,0x255454);
 for(const u of [9.25,10.75])for(const v of [9.88,12.12])add(u,v,1.94,.075,1.43,.075,iron);
 add(10,11,2.59,2.2,.13,3,iron);
 add(10,11,2.96,2.2,.65,3,0x42474b,0,'cap');
 // Corner plaza with ribbon windows and a recessed arcade.
 const plaza=0x945f52;
 base=point(-20,17);
 solid(-20,17,16,15,21);
 add(-20,17,9.96,16,21.8,15,plaza);
 for(let k=0;k<5;k++){
  const y=5.45+k*3.21;
  add(-20,17,y,16.07,1.86,15.08,0x384650,0,'glass');
  add(-20,17,y-.96,16.32,.15,15.31,0xcda689);
  for(let j=0;j<8;j++){
   add(-11.94,10.4+j*1.87,y,.09,1.86,.075,iron);
   add(-27+j*2,9.44,y,.075,1.86,.09,iron);
  }
 }
 add(-11.94,17,1.73,.18,3.55,13,0x344045,0,'glass');
 for(let j=0;j<12;j++)add(-11.83,11.14+j*1.05,1.76,.042,3.5,.045,iron);
 for(let j=0;j<5;j++)add(-11.57,10.5+j*3.24,1.83,.74,3.7,.54,plaza);
 add(-11.53,17,3.78,1.5,.33,14,0xbc9781);
 add(-20,17,20.94,16.48,.32,15.5,0xbd8b72);
 base=null;
 // Narayanhiti crossing and faded stop line clear of the Kanti Path lanes.
 for(let j=-4;j<=4;j++)add(15,j+.32,.057,3.2,.025,.5,0xe2ddcc,-.022);
 add(17.6,2.55,.057,.26,.025,4.05,0xd8d4ca);
 for(const side of [-1,1])for(const v of [-35,-10,9,33,66,91]){
  const u=side*(v<0?7.67:7.15);
  if(v>44&&side<0)continue;
  add(u,v,3.45,.137,6.95,.137,0x808789,0,'pole');
  for(let i=0;i<7;i++){
   const a=(i+.5)*Math.PI/14;
   add(u-side*1.48*(1-Math.cos(a)),v,6.9+1.48*Math.sin(a),.098,.38,.098,0x838b8b,0,'pole',side*a);
  }
  add(u-side*1.71,v,8.37,.72,.14,.3,iron);
  add(u-side*1.72,v,8.29,.57,.08,.23,0xffedc7,0,'light');
  lights.push(point(u-side*1.72,v));
 }
 for(let j=0;j<8;j++){
  trees.push(point(14+j*5.4,-12-j%3*2),point(-17-j*4,-13-j%3*2),point(15+j*5.4,11+j%2*3));
 }
 for(const v of [13,17,22,27,32,37,42])trees.push(point(11.87,v));
 for(const v of [-38,-31,-24,-17])trees.push(point(14,v),point(-15,v));
 return {spawn,point,yaw,parts,boxes,trees,lights};
}

export function buildJunction(T,plan,root,height,disposables){
 const group=new T.Group();group.name='Kanti Path · Tridevi Sadak';root.add(group);
 const material=new T.MeshStandardMaterial({roughness:.78});
 const lamp=new T.MeshStandardMaterial({emissive:0xffdaa1,emissiveIntensity:0});
 const glass=new T.MeshStandardMaterial({roughness:.15,metalness:.52,envMapIntensity:1.3});
 disposables.push(material,lamp,glass);
 const cap=new T.ConeGeometry(Math.SQRT1_2,1,4).rotateY(Math.PI/4);
 const obj=new T.Object3D(),color=new T.Color();
 for(const [type,geometry] of Object.entries({box:new T.BoxGeometry(),glass:new T.BoxGeometry(),pole:new T.CylinderGeometry(.5,.5,1,8),cap,light:new T.BoxGeometry()})){
  const items=plan.parts.filter(p=>p.type===type);
  const mesh=new T.InstancedMesh(geometry,type==='light'?lamp:type==='glass'?glass:material,items.length);
  mesh.castShadow=type!=='light';mesh.receiveShadow=true;
  for(const [i,p] of items.entries()){
   const anchor=p.base??p;
   obj.position.set(p.x,height(anchor.x,anchor.z)+p.y,p.z);
   obj.rotation.set(0,p.yaw,p.tilt,'YXZ');obj.scale.set(p.w,p.h,p.d);obj.updateMatrix();
   // Slope long surfaces with the street while keeping uprights vertical.
   if(type==='box'&&!p.base&&p.tilt===0&&Math.max(p.w,p.d)>1.6){
    const e=obj.matrix.elements;
    for(const k of [0,8]){
     const a=e[k]/2,b=e[k+2]/2;
     e[k+1]=height(p.x+a,p.z+b)-height(p.x-a,p.z-b);
    }
   }
   mesh.setMatrixAt(i,obj.matrix);mesh.setColorAt(i,color.setHex(p.color));
  }
  group.add(mesh);disposables.push(mesh);
 }
 function sign(u,v,y,width,text,bg,face,anchor=null){
  const canvas=document.createElement('canvas');canvas.width=768;canvas.height=112;
  const ctx=canvas.getContext('2d');ctx.fillStyle=bg;ctx.fillRect(0,0,768,112);
  ctx.strokeStyle=ctx.fillStyle='#ffeaca';ctx.lineWidth=3;ctx.strokeRect(6,6,756,100);
  ctx.font='bold 58px Arial';ctx.textAlign='center';ctx.fillText(text,384,78,710);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  const mat=new T.MeshStandardMaterial({map,roughness:.66,emissiveMap:map,emissive:0xffffff,emissiveIntensity:.18});
  const m=new T.Mesh(new T.PlaneGeometry(width,width*112/768),mat);
  const p=plan.point(u,v);m.position.set(p.x,height(anchor?.x??p.x,anchor?.z??p.z)+y,p.z);m.rotation.y=plan.yaw+face;
  group.add(m);disposables.push(mat);
 }
 sign(-10.625,-17.5,4.51,4.9,'GARDEN OF DREAMS','#653f38',Math.PI/2);
 sign(-11.87,17,4.19,4.7,'B A R A H I   P L A Z A','#6e4840',Math.PI/2,plan.point(-20,17));
 sign(9.14,11,.94,1.99,'KANTI PATH','#225858',-Math.PI/2);
 for(const p of plan.lights)root.userData.lamps.push(new T.Vector3(p.x,height(p.x,p.z)+8.2,p.z));
 return n=>{lamp.emissiveIntensity=n*4;};
}
