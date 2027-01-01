import * as T from '/vendor/three.module.js';
const colors=[0x904b37,0xe0d8be,0xd6a22e,0x325a70,0xdee0da,0x733c3c,0x356b78,0x267a52,0xb99142,0xe5e2db,0x42617d,0xb83d33,0x252f3d,0x8c9995,0xb46e36];
// Paint detail comes from gfx-surface.js. Loaded on demand so this module still works on its own (tests, no renderer).
const surface=import('/gfx-surface.js').catch(()=>null);
// Finishes and weathering come from gfx-paint.js, loaded the same way.
let coatApi=null;const coating=import('/gfx-paint.js').then(m=>coatApi=m).catch(()=>null),coated=(m,kind)=>{coating.then(p=>p?.coat(m,kind));return m;};
export function createTrafficRenderer(scene,maxCars=18,vehicleParent=scene){
 const box=new T.BoxGeometry(1,1,1);
 function profileGeometry(points,bevel=.025){const shape=new T.Shape();shape.moveTo(...points[0]);for(const p of points.slice(1))shape.lineTo(...p);shape.closePath();const g=new T.ExtrudeGeometry(shape,{depth:1-2*bevel,bevelEnabled:true,bevelSegments:1,steps:1,bevelSize:bevel,bevelThickness:bevel,curveSegments:1});g.translate(0,0,-.5+bevel);g.rotateY(-Math.PI/2);g.computeVertexNormals();return g;}
 // Rounded longitudinal cross-sections make the original body art taper in all three axes.
 // The rings are clockwise viewed from +Z; winding and normals are built explicitly.
 function loft(stations){
   const pos=[],idx=[],N=12;
   for(const [z,w,lo,hi] of stations){
     const mid=(lo+hi)/2,dy=(hi-lo)/2;
     // Superellipse: broad flat panels, softened shoulder, nose and rear corners.
     for(let j=0;j<N;j++){const a=-Math.PI/2-j*2*Math.PI/N,cs=Math.cos(a),sn=Math.sin(a);
       pos.push(w*Math.sign(cs)*Math.pow(Math.abs(cs),.54),mid+dy*Math.sign(sn)*Math.pow(Math.abs(sn),.55),z);}
   }
   for(let i=0;i<stations.length-1;i++)for(let j=0;j<N;j++){
     const a=i*N+j,b=i*N+(j+1)%N,c=(i+1)*N+j,d=(i+1)*N+(j+1)%N;
     idx.push(a,c,b,b,c,d);
   }
   const end=(stations.length-1)*N;
   for(let j=1;j<N-1;j++){idx.push(0,j,j+1,end,end+j+1,end+j);}
   const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();return g;
 }
 // z increases towards the headlights. Tapered vehicle ends, rounded lower sills, and sloping hood/deck.
 // Exact geometric split: insert longitudinal stations at the door seam, then move
 // those side triangles into a separate mesh. The open shell no longer contains them.
 function splitLoft(stations,start,end,side){
   const inRange=z=>z>stations[0][0]+1e-7&&z<stations.at(-1)[0]-1e-7;
   start=Math.max(stations[0][0],start);end=Math.min(stations.at(-1)[0],end);
   const all=stations.map(s=>[...s]);
   for(const z of [start,end])if(inRange(z)&&!all.some(s=>Math.abs(s[0]-z)<1e-7)){
     const i=all.findIndex(s=>s[0]>z),a=all[i-1],b=all[i],t=(z-a[0])/(b[0]-a[0]);
     all.splice(i,0,[z,...a.slice(1).map((x,k)=>x+(b[k+1]-x)*t)]);
   }
   const source=loft(all),indices=source.index.array,keep=[],part=[];
   const pos=source.attributes.position;
   for(let i=0;i<indices.length;i+=3){
     const tri=[indices[i],indices[i+1],indices[i+2]];
     const cut=tri.every(j=>pos.getZ(j)>=start-1e-6&&pos.getZ(j)<=end+1e-6&&side*pos.getX(j)>.18)&&
       tri.some(j=>side*pos.getX(j)>.30);
     (cut?part:keep).push(...tri);
   }
   const make=ix=>{const g=source.clone();g.setIndex(ix);g.computeVertexNormals();return g;};
   const out={shell:make(keep),door:make(part)};source.dispose();return out;
 }
 const bodyStations=[[-.49,.34,-.30,.13],[-.46,.43,-.41,.29],[-.34,.48,-.46,.37],[-.12,.50,-.45,.43],[.16,.50,-.45,.43],[.32,.47,-.45,.34],[.46,.40,-.35,.18],[.49,.32,-.27,.07]];
 const utilityStations=[[-.49,.41,-.34,.32],[-.46,.47,-.43,.43],[-.29,.50,-.45,.46],[.12,.50,-.45,.44],[.27,.48,-.43,.34],[.46,.43,-.38,.25],[.49,.34,-.28,.10]];
 const cabinStations=[[-.49,.32,-.43,-.26],[-.38,.39,-.43,.08],[-.22,.42,-.43,.43],[.15,.42,-.43,.45],[.33,.41,-.43,.13],[.49,.37,-.43,-.26]];
 const busStations=[[-.49,.38,-.42,.42],[-.47,.48,-.48,.48],[-.32,.50,-.48,.48],[.12,.50,-.48,.48],[.26,.50,-.48,.48],[.43,.49,-.48,.48],[.48,.44,-.44,.44]];
 const bodyGeo=loft(bodyStations),utilityGeo=loft(utilityStations),cabinGeo=loft(cabinStations);
 // Four original silhouette families, designed here rather than copying any production car.
 // A long EV fastback and crossover use clean tapered noses; sports is a wedge, luxury upright.
 const modern={
 'ev-sedan':{r:.34,wheelbase:2.88,body:.40,cabin:.61,offset:-.075,roof:.72,bodyStations:[[-.49,.40,-.33,.13],[-.43,.46,-.43,.30],[-.24,.49,-.46,.38],[.04,.50,-.45,.45],[.28,.48,-.42,.35],[.43,.42,-.31,.13],[.49,.35,-.21,-.02]],cabinStations:[[-.49,.32,-.43,-.27],[-.32,.39,-.43,.04],[-.12,.42,-.43,.41],[.13,.42,-.43,.45],[.32,.39,-.43,.18],[.49,.33,-.43,-.27]]},
 'ev-suv':{r:.36,wheelbase:2.96,body:.43,cabin:.67,offset:-.06,roof:.74,bodyStations:[[-.49,.38,-.29,.33],[-.44,.48,-.44,.43],[-.24,.50,-.46,.45],[.08,.50,-.45,.44],[.32,.48,-.40,.33],[.45,.42,-.35,.15],[.49,.35,-.26,.02]],cabinStations:[[-.49,.36,-.43,-.12],[-.33,.42,-.43,.42],[-.10,.43,-.43,.45],[.14,.43,-.43,.43],[.37,.40,-.43,.20],[.49,.34,-.43,-.27]]},
 sports:{r:.32,wheelbase:2.62,body:.42,cabin:.46,offset:-.12,roof:.72,bodyStations:[[-.49,.42,-.30,.23],[-.44,.50,-.41,.46],[-.25,.50,-.45,.46],[-.06,.46,-.43,.40],[.18,.49,-.41,.30],[.40,.46,-.35,.15],[.49,.35,-.23,-.09]],cabinStations:[[-.49,.32,-.43,-.31],[-.32,.39,-.43,.04],[-.16,.40,-.43,.39],[.08,.40,-.43,.45],[.31,.37,-.43,.13],[.49,.31,-.43,-.30]]},
 luxury:{r:.35,wheelbase:3.04,body:.43,cabin:.47,offset:-.08,roof:.75,bodyStations:[[-.49,.39,-.29,.27],[-.45,.47,-.44,.37],[-.30,.49,-.47,.43],[-.08,.50,-.46,.44],[.16,.50,-.46,.43],[.33,.48,-.42,.40],[.47,.43,-.36,.30],[.49,.37,-.28,.19]],cabinStations:[[-.49,.36,-.43,-.22],[-.33,.40,-.43,.32],[-.18,.42,-.43,.45],[.19,.42,-.43,.45],[.36,.40,-.43,.28],[.49,.35,-.43,-.22]]}
 };


 // Rounded tire sidewalls and narrower contact patch; axial profile is rotated to wheel-local X.
 const tireGeo=new T.LatheGeometry([
   new T.Vector2(.62,-.50),new T.Vector2(.82,-.50),new T.Vector2(.94,-.43),
   new T.Vector2(1,-.32),new T.Vector2(1,.32),new T.Vector2(.94,.43),
   new T.Vector2(.82,.50),new T.Vector2(.62,.50)
 ],16);tireGeo.rotateZ(Math.PI/2);
 const rimGeo=new T.CylinderGeometry(1,1,1,16);rimGeo.rotateZ(Math.PI/2);
 const archGeo=new T.RingGeometry(.92,1.09,16,1,0,Math.PI);archGeo.rotateY(Math.PI/2);
 const panelGeo=profileGeometry([[-.47,-.44],[-.48,.38],[-.42,.47],[.42,.47],[.48,.38],[.47,-.44]],.018);
 const sphere=new T.SphereGeometry(1,10,7);
 const mk=(geometry,material,n)=>{const mesh=new T.InstancedMesh(geometry,material,n);mesh.count=0;mesh.frustumCulled=false;vehicleParent.add(mesh);return {mesh,n:0};};
 const plain=(color,roughness=.7,metalness=0)=>new T.MeshStandardMaterial({color,roughness,metalness});
 // Material-batched detail: all vehicle types use the same small set of draw calls.
 const automotive=()=>{const m=new T.MeshPhysicalMaterial({color:0xffffff,roughness:.255,metalness:.39,clearcoat:.92,clearcoatRoughness:.13,envMapIntensity:1.28});surface.then(s=>s?.dress(m,'paint',{space:'local'}));return coated(m,'paint');};
 const glassMat=coated(new T.MeshPhysicalMaterial({color:0x263e4a,roughness:.095,metalness:.32,envMapIntensity:1.4,clearcoat:.9,clearcoatRoughness:.10}),'glass');
 const lamp=(color,emissive,intensity)=>coated(new T.MeshStandardMaterial({color,roughness:.18,metalness:.2,emissive,emissiveIntensity:intensity}),'lens');
 const paint=mk(bodyGeo,automotive(),maxCars*4),utility=mk(utilityGeo,automotive(),maxCars*2),
 panel=mk(panelGeo,automotive(),maxCars*28),glass=mk(cabinGeo,glassMat,maxCars*2),
 trim=mk(box,coated(plain(0xffffff,.53,.13),'trim'),maxCars*72),
 tire=mk(tireGeo,coated(plain(0x171d20,.94,0),'plain'),maxCars*6),
 hub=mk(rimGeo,coated(plain(0xb9b7ad,.27,.7),'chrome'),maxCars*6),
 spoke=mk(box,coated(plain(0x38424c,.27,.64),'plain'),maxCars*24),
 arch=mk(archGeo,coated(new T.MeshStandardMaterial({color:0x283135,roughness:.82,side:T.DoubleSide}),'plain'),maxCars*4),
 head=mk(box,lamp(0xece8dc,0xffeac1,.34),maxCars*2),
 tail=mk(box,lamp(0x9e2825,0x981917,.22),maxCars*3),
 brake=mk(box,lamp(0xe83e29,0xff2710,2.45),maxCars*3),
 marker=mk(box,lamp(0xc48c32,0x9e4b05,.13),maxCars*6),
 round=mk(sphere,plain(0xffffff,.57,.14),maxCars*12);
 // Small procedural contact shadow: 32x32 alpha gradient; no image download or shadow-map pass.
 const shadowData=new Uint8Array(32*32*4);
 for(let y=0;y<32;y++)for(let x=0;x<32;x++){const i=4*(y*32+x),r=Math.hypot((x-15.5)/15.5,(y-15.5)/15.5);
   shadowData[i]=shadowData[i+1]=shadowData[i+2]=4;shadowData[i+3]=Math.round(Math.max(0,1-r*r)**1.5*200);}
 const shadowTex=new T.DataTexture(shadowData,32,32);shadowTex.needsUpdate=true;
 shadowTex.magFilter=T.LinearFilter;shadowTex.minFilter=T.LinearFilter;
 const shadowGeo=new T.PlaneGeometry(1,1);shadowGeo.rotateX(-Math.PI/2);
 const contact=mk(shadowGeo,new T.MeshBasicMaterial({map:shadowTex,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}),maxCars);
 const batches=[paint,utility,panel,glass,trim,tire,hub,spoke,arch,head,tail,brake,marker,round,contact],c=new T.Color(),d=new T.Object3D();
 const q=new T.Quaternion(),a=new T.Quaternion(),baseQ=new T.Quaternion(),local=new T.Vector3(),qY=new T.Vector3(0,1,0),qX=new T.Vector3(1,0,0),qZ=new T.Vector3(0,0,1);
 let droppedParts=0,worn=null; // worn: the weathering of the vehicle being drawn (gfx-paint.js), or null
 function put(batch,v,x,y,z,w,h,l,color,spin=0,steer=0,tilt=0){
   if(batch.n>=batch.mesh.instanceMatrix.count){droppedParts++;return;}
   const co=Math.cos(v.heading),si=Math.sin(v.heading);
   const rotation=batch===contact?v.groundRotation:v.rotation,physical=rotation&&['x','y','z','w'].every(k=>Number.isFinite(rotation[k]));
   if(physical){
     baseQ.set(rotation.x,rotation.y,rotation.z,rotation.w).normalize();const restY=batch===contact?0:Number.isFinite(v.restY)?v.restY:v.height*.5;
     local.set(x,y-restY,z).applyQuaternion(baseQ);d.position.set(v.x+local.x,restY+(batch===contact?v.groundY:Number.isFinite(v.yOffset)?v.yOffset:0)+local.y,v.z+local.z);
     q.copy(baseQ).multiply(a.setFromAxisAngle(qY,steer));
   }else{d.position.set(v.x+x*co+z*si,y+(batch!==contact&&Number.isFinite(v.yOffset)?v.yOffset:0),v.z-x*si+z*co);q.setFromAxisAngle(qY,v.heading+steer);}
   q.multiply(a.setFromAxisAngle(qZ,tilt));q.multiply(a.setFromAxisAngle(qX,spin));
   d.quaternion.copy(q);d.scale.set(w,h,l);d.updateMatrix();batch.mesh.setMatrixAt(batch.n,d.matrix);
   if(color!==undefined)batch.mesh.setColorAt(batch.n,c.set(color));if(worn&&batch.mesh.material.userData.coat)coatApi.stamp(batch.mesh,batch.n,worn);batch.n++;
 }
 const doorCache=new Map();
 let visibleDoors=[];
 function doorData(v,start,end,hingeX){
   const fraction=Number.isFinite(v.doorOpen)?Math.max(0,Math.min(1,v.doorOpen)):0;
   if(fraction<=.0001)return null;
   const side=v.doorSide===-1?-1:1,angle=-side*fraction*1.18;
   const item={id:v.id??null,type:v.type,side,fraction,angle,hingeX:side*hingeX,hingeZ:end,start};
   visibleDoors.push({...item});return item;
 }
 function hinged(batch,v,door,x,y,z,w,h,l,color){
   const u=x-door.hingeX,t=z-door.hingeZ,C=Math.cos(door.angle),S=Math.sin(door.angle);
   put(batch,v,door.hingeX+u*C+t*S,y,door.hingeZ-u*S+t*C,w,h,l,color,0,door.angle);
 }
 function strip(batch,v,door,x,y,z,w,h,l,color){
   if(!door){put(batch,v,x,y,z,w,h,l,color);return;}
   const start=z-l/2,end=z+l/2,a=Math.max(start,door.start),b=Math.min(end,door.hingeZ);
   if(b<=a){put(batch,v,x,y,z,w,h,l,color);return;}
   if(a>start)put(batch,v,x,y,(start+a)/2,w,h,a-start,color);
   hinged(batch,v,door,x,y,(a+b)/2,w,h,b-a,color);
   if(end>b)put(batch,v,x,y,(b+end)/2,w,h,end-b,color);
 }
 let busWhole=null;
 const modernCache=new Map();
 function modernGeometry(type){
   let cached=modernCache.get(type);if(cached)return cached;
   const shape=modern[type],body=mk(loft(shape.bodyStations),automotive(),maxCars),canopy=mk(loft(shape.cabinStations),glass.mesh.material,maxCars);
   body.mesh.name='modern-body-'+type;canopy.mesh.name='modern-cabin-'+type;
   cached={...shape,bodyBatch:body,canopy};modernCache.set(type,cached);batches.push(body,canopy);return cached;
 }

 function splitBatches(key,stations,z0,z1,side,material){
   let cached=doorCache.get(key);
   if(!cached){
     const {shell,door}=splitLoft(stations,z0,z1,side);
     const mat=material.clone();mat.side=T.DoubleSide;
     cached={shell:mk(shell,material,maxCars),door:mk(door,mat,maxCars)};
     cached.shell.mesh.name='door-shell-'+key;cached.door.mesh.name='door-panel-'+key;
     batches.push(cached.shell,cached.door);doorCache.set(key,cached);
   }
   return cached;
 }
 // Use the same interpolated axle poses as the driven chassis. AI cars
 // without a suspension simulation use their accumulated travel.
 function rollingWheel(v,x,front,r){
   const n=v.wheelPoses?.length;
   const index=n===2?Number(!front):n===3?(front?0:1+Number(x>0)):(front?0:2)+Number(x>0);
   const pose=v.wheelPoses?.[index];
   const height=v.restY+v.wheelMountY-pose?.suspensionLength;
   return {y:Number.isFinite(height)?height:r,spin:pose?.rotation??(v.travel??v.distance??0)/r,
     steer:pose?.steering??(front?(Number.isFinite(v.wheelSteer)?v.wheelSteer:v.reason==='turn'?-.34:0):0)};
 }
 function wheel(v,x,z,r,width,front=false){
   const {y,spin,steer}=rollingWheel(v,x,front,r);
   put(tire,v,x,y,z,width,r,r,undefined,spin,steer);
   const isModern=!!modern[v.type],sport=v.type==='sports',lux=v.type==='luxury',ev=v.type.startsWith('ev-');
   const rimScale=isModern?(sport?.79:lux?.72:.68):.62;
   put(hub,v,x,y,z,width*1.06,r*rimScale,r*rimScale,undefined,spin,steer);
   // Model-specific rim slots (old 3, EV 4 aero, luxury/sports 5 spokes), all rotate with travel.
   const n=sport||lux?5:ev?4:3;for(let j=0;j<n;j++)put(spoke,v,x,y,z,width*1.075,r*(sport?1.24:lux?1.12:1.03),r*(ev?.16:sport?.073:.095),undefined,spin+j*Math.PI/n,steer);
 }
 function lights(v,frontY,frontX,backY,backX){
   const lamp=v.braking?brake:tail;
   for(const side of [-1,1]){
     // Dark lamp bezels frame lenses; the inserts have differing roughness/emissive response.
     put(trim,v,side*frontX,frontY,v.length*.47,v.width*.212,.125,.095,0x202a2c);
     put(head,v,side*frontX,frontY,v.length*.481,v.width*(v.type.startsWith('ev-')?.24:v.type==='sports'?.21:.19),v.type.startsWith('ev-')?.055:v.type==='sports'?.073:.106,.045);
     put(trim,v,side*backX,backY,-v.length*.47,v.width*.216,.128,.09,0x29282a);
     put(lamp,v,side*backX,backY,-v.length*.481,v.width*(v.type.startsWith('ev-')?.29:v.type==='luxury'?.23:.18),v.type.startsWith('ev-')?.045:.074,.042);
     put(marker,v,side*backX*1.19,backY,-v.length*.485,.036,.066,.029);
     put(marker,v,side*v.width*.41,frontY-.11,v.length*.467,v.width*.075,.045,.028);
   }
 }
 function modernNose(v,bodyY,w,l,color){
   const ev=v.type.startsWith('ev-'),lux=v.type==='luxury',sport=v.type==='sports';
   if(ev){
     // Closed electric nose with flush slim lamps and a lower cooling intake, no badge.
     put(panel,v,0,bodyY+.04,l*.464,w*.67,.17,.055,color);
     put(trim,v,0,bodyY-.155,l*.487,w*.74,.082,.037,0x27343a);
     put(trim,v,0,bodyY-.05,-l*.491,w*.75,.042,.034,0x9b202b);
   }else if(lux){
     put(trim,v,0,bodyY+.02,l*.495,w*.62,.23,.045,0x27343a);
     for(let j=-3;j<=3;j++)put(trim,v,j*w*.065,bodyY+.025,l*.501,w*.016,.19,.018,0xc0bdb0);
     put(trim,v,0,bodyY+.145,l*.501,w*.59,.024,.023,0xd3d2ca);
     put(trim,v,0,bodyY-.105,l*.501,w*.59,.023,.023,0xa8aaa1);
   }else if(sport){
     put(trim,v,0,bodyY-.11,l*.495,w*.76,.11,.042,0x141e22);
     for(const x of [-1,1])put(trim,v,x*w*.32,bodyY-.015,l*.463,w*.16,.14,.059,0x1a2327);
     put(panel,v,0,bodyY+.15,-l*.42,w*.67,.045,.18,0x242b31);
   }
 }
 function passengerCar(v,color){
   const {length:l,width:w,height:h}=v,van=v.type==='van',suv=v.type==='suv',hatch=v.type==='hatchback';
   const m=modern[v.type]?modernGeometry(v.type):null,r=m?.r??(van||suv?.34:.29),bodyH=h*(m?.body??(van?.46:.44)),bodyY=r+bodyH*.35,cabinL=l*(m?.cabin??(van?.72:suv||hatch?.59:.48)),cabinZ=l*(m?.offset??-(van?.055:hatch?.12:.07));
   const roofY=h-.07,cabinH=Math.max(.28,roofY-(bodyY+bodyH*.4));
   const base=m?.bodyBatch??(van||suv?utility:paint),canopy=m?.canopy??glass,door=doorData(v,-l*.12,l*.17,w*.46);
   if(door){
     const bodyParts=splitBatches((m?v.type:(van||suv?'utility':'car'))+'-'+door.side,m?.bodyStations??(van||suv?utilityStations:bodyStations),door.start/(l*.98),door.hingeZ/(l*.98),door.side,base.mesh.material);
     put(bodyParts.shell,v,0,bodyY,0,w,bodyH,l*.98,color);hinged(bodyParts.door,v,door,0,bodyY,0,w,bodyH,l*.98,color);
     const glassParts=splitBatches(v.type+'-glass-'+door.side,m?.cabinStations??cabinStations,(door.start-cabinZ)/cabinL,(door.hingeZ-cabinZ)/cabinL,door.side,glass.mesh.material);
     put(glassParts.shell,v,0,roofY-cabinH*.43,cabinZ,w*.88,cabinH,cabinL);
     hinged(glassParts.door,v,door,0,roofY-cabinH*.43,cabinZ,w*.88,cabinH,cabinL);
     // Interior seat/footwell and actual inside trim, attached to separate hinge.
     put(trim,v,door.side*w*.22,bodyY+.07,-l*.075,w*.30,.13,l*.20,0x30373b);
     put(trim,v,door.side*w*.22,bodyY+.30,-l*.15,w*.30,.41,.12,0x394348);
     put(trim,v,0,bodyY-.20,0,w*.73,.055,l*.51,0x293236);
     hinged(trim,v,door,door.side*w*.43,bodyY,-l*.005,.035,bodyH*.56,l*.25,0x2b3135);
   }else{put(base,v,0,bodyY,0,w,bodyH,l*.98,color);put(canopy,v,0,roofY-cabinH*.43,cabinZ,w*.88,cabinH,cabinL);}
   // Follow the curved top of the greenhouse, including its tapered ends.
   put(paint,v,0,roofY-.026,cabinZ-cabinL*.023,w*(m?.roof??.71),.139,cabinL*(van?.67:.566),v.type.startsWith('ev-')?0x293c46:color);
   put(v.braking?brake:tail,v,0,roofY-.07,cabinZ-cabinL*.296,w*.24,.025,.031);
   if(suv||van)for(const x of [-1,1])put(trim,v,x*w*.25,h+.018,cabinZ,.048,.045,cabinL*.70,0x3c4245);
   for(const x of [-1,1]){
     // B-pillars, sills, mirrors and door handles in their actual side positions.
     const sideDoor=door&&x===door.side?door:null;
     put(trim,v,x*w*.369,roofY-cabinH*.44,-l*.12,w*.031,cabinH*.84,.061,0x202a30);
     // Sloping painted rear pillars and the dark window surround.
     const rise=cabinH*.77,run=cabinL*.21;
     put(trim,v,x*w*.333,roofY-cabinH*.46,cabinZ-cabinL*.344,.075,Math.hypot(rise,run),.097,color,Math.atan2(run,rise));
     put(trim,v,x*w*.34,roofY-cabinH*.458,cabinZ+cabinL*.30,.052,Math.hypot(rise,run),.045,0x202830,-Math.atan2(run,rise));
     if(v.type==='ev-suv'||v.type==='sports')put(trim,v,x*w*.492,bodyY-.15,.02*l,.048,.13,l*.65,0x242d31);
     if(v.type==='luxury')strip(trim,v,sideDoor,x*w*.504,bodyY+.18,0,.021,.033,l*.76,0xb4b4aa);
     strip(trim,v,sideDoor,x*w*.376,roofY-cabinH*.836,cabinZ,.034,.028,cabinL*.815,0x879599);
     strip(trim,v,sideDoor,x*w*.494,bodyY-.06,0,.026,.043,l*.60,0x43474a);
     for(const seam of [-.12,.17])put(trim,v,x*w*.495,bodyY+.045,seam*l,.012,bodyH*.63,.022,0x363e40);
     put(trim,v,x*w*.495,bodyY-.14,0,.055,.12,l*.54,0x333b3b);
     put(trim,v,x*w*.506,bodyY+.16,-l*.24,.035,.035,.18,0x282e31);
     if(sideDoor)hinged(trim,v,sideDoor,x*w*.506,bodyY+.16,-l*.075,.035,.035,.18,0x282e31);else put(trim,v,x*w*.506,bodyY+.16,-l*.075,.035,.035,.18,0x282e31);
     if(door&&x===door.side)hinged(panel,v,door,x*w*.523,roofY-cabinH*.58,l*.15,w*.12,.12,.19,color);else put(panel,v,x*w*.523,roofY-cabinH*.58,l*.15,w*.12,.12,.19,color);
     for(const z of [-1,1]){const wz=z*(m?m.wheelbase*.5:l*.31);wheel(v,x*(w*.44),wz,r,.20,z>0);put(arch,v,x*w*.505,r,wz,1,r,r);}

   }
   if(m)modernNose(v,bodyY,w,l,color);else{
     put(trim,v,0,bodyY-.02,l*.484,w*.56,.155,.075,0x232b30);
     for(const y of [-.052,.005,.06])put(trim,v,0,bodyY+y,l*.524-.035,w*.50,.016,.023,0x8a9699);
   }
   put(trim,v,0,bodyY-.22,l*.47,w*.70,.075,.045,0x252d2e);
   put(trim,v,0,bodyY-.075,-l*.482,.45,.14,.033,0x202832);
   put(trim,v,0,bodyY-.075,-l*.489,.35,.096,.024,0xd7d8c9);
   put(trim,v,0,bodyY-.075,-l*.493,.215,.035,.012,0x43505a);
   for(const side of [-1,1]){
     put(trim,v,side*w*.32,bodyY-.162,-l*.466,w*.142,.036,.046,0xaf2924);
     if(!v.type.startsWith('ev-'))put(trim,v,side*w*.265,bodyY-.234,-l*.472,.14,.056,.068,0x727c83);
   }
   put(trim,v,0,bodyY-.17,-l*.485,w*.71,.09,.04,0x29343a);
   lights(v,bodyY+.08,w*.31,bodyY+.07,w*.31);
   if(v.type==='taxi')put(panel,v,0,h+.045,cabinZ,.43,.10,.25,0xf5ca48);
 }
 function bus(v,color){
   const {width:w,length:l,height:h}=v,r=.34,bodyY=(h+.43)/2;
   const door=doorData(v,l*.24,l*.43,w*.47);
   if(door){const busParts=splitBatches('bus-'+door.side,busStations,door.start/(l*.96),door.hingeZ/(l*.96),door.side,panel.mesh.material);
     put(busParts.shell,v,0,bodyY,0,w*.98,h-.43,l*.96,color);hinged(busParts.door,v,door,0,bodyY,0,w*.98,h-.43,l*.96,color);
     put(trim,v,door.side*w*.23,h*.37,l*.30,w*.31,.18,.45,0x30383a);put(trim,v,door.side*w*.23,h*.48,l*.215,w*.31,.50,.12,0x404a4d);
     hinged(trim,v,door,door.side*w*.44,h*.51,l*.337,.045,h*.67,l*.16,0x303b3e);
   }else{
     if(!busWhole){busWhole=mk(loft(busStations),panel.mesh.material,maxCars);busWhole.mesh.name='bus-closed-shell';batches.push(busWhole);}
     put(busWhole,v,0,bodyY,0,w*.98,h-.43,l*.96,color);
   }
   put(trim,v,0,h*.32,l*.494,w*.70,.16,.055,0x263235);
   for(const y of [0,.065,.13])put(trim,v,0,h*.275+y,l*.503,w*.60,.017,.022,0x9ca6a2);
   put(panel,v,0,h-.08,0,w,.16,l*.96,0xe9d5ac);
   put(trim,v,0,.46,0,w,.45,l*.97,0x333d3d);
   put(trim,v,0,h*.72,l*.489,w*.88,h*.27,.043,0x263f46);
   put(trim,v,0,h*.72,-l*.489,w*.8,h*.24,.043,0x29434a);
   put(trim,v,0,h*.91,l*.496,w*.76,.21,.043,0xe3b64b);
   for(const x of [-1,1]){
     const sideDoor=door&&x===door.side?door:null;
     strip(panel,v,sideDoor,x*w*.497,h*.50,0,.03,.15,l*.96,0xdebc62);
     for(let j=0;j<4;j++){const z=(-.35+j*.22)*l;strip(trim,v,sideDoor,x*w*.502,h*.73,z,.032,h*.245,l*.193,0x243e47);
       strip(trim,v,sideDoor,x*w*.514,h*.62,z,.021,.025,l*.193,0xb3b8ac);strip(trim,v,sideDoor,x*w*.516,h*.73,z,.021,h*.239,.023,0x424b47);}
     strip(panel,v,sideDoor,x*w*.502,h*.43,0,.045,.072,l*.91,0xd6b65d);
     strip(panel,v,sideDoor,x*w*.501,h*.39,-l*.06,.044,.034,l*.70,0xf0e5ca);
     put(trim,v,x*w*.523,h*.75,l*.405,.17,.19,.08,0x283638);
     if((door&&x===door.side)||(!door&&x===1)){
       if(door){hinged(trim,v,door,x*w*.505,h*.48,l*.36,.04,h*.67,l*.15,0x2e3839);hinged(trim,v,door,x*w*.515,h*.48,l*.36,.025,h*.64,.038,0xa6b3b2);}
       else {put(trim,v,x*w*.505,h*.48,l*.36,.04,h*.67,l*.15,0x2e3839);put(trim,v,x*w*.515,h*.48,l*.36,.025,h*.64,.038,0xa6b3b2);}
     }
     // Dual axles, not just scaled car wheels.
     wheel(v,x*w*.43,-l*.32,r,.24);wheel(v,x*w*.43,l*.30,r,.24,true);
     put(arch,v,x*w*.505,r,-l*.32,1,r,r);put(arch,v,x*w*.505,r,l*.30,1,r,r);
   }
   put(trim,v,0,.51,l*.495,w*.84,.18,.035,0x202829);
   put(trim,v,0,.60,-l*.495,.30,.10,.026,0xdcded7);
   put(v.braking?brake:tail,v,0,h*.87,-l*.49,w*.21,.046,.044);
   for(let i=0;i<4;i++)put(trim,v,0,.94+i*.069,-l*.486,w*.59,.033,.025,0x2c3439);
   lights(v,.70,w*.33,.72,w*.36);
 }
 const bikeParts={};let visibleBikes=[];
 function bikeGeometry(){
   if(bikeParts.tube)return bikeParts;
   const cylinder=new T.CylinderGeometry(.5,.5,1,10),fenderPositions=[],fenderIndices=[];
   for(let j=0;j<=14;j++){const a=.08+(Math.PI-.16)*j/14;for(const x of [-.5,.5])fenderPositions.push(x,Math.sin(a),Math.cos(a));}
   for(let j=0;j<14;j++){const a=j*2;fenderIndices.push(a,a+1,a+2,a+1,a+3,a+2);}
   const fenderGeo=new T.BufferGeometry();fenderGeo.setAttribute('position',new T.Float32BufferAttribute(fenderPositions,3));fenderGeo.setIndex(fenderIndices);fenderGeo.computeVertexNormals();
   const ringGeo=new T.RingGeometry(.69,.90,24);ringGeo.rotateY(Math.PI/2);
   const lampGeo=new T.CylinderGeometry(.5,.5,1,16);lampGeo.rotateX(Math.PI/2);
   const tankGeo=loft([[-.49,.12,-.22,.09],[-.31,.32,-.35,.30],[.00,.48,-.43,.43],[.24,.43,-.35,.42],[.44,.26,-.24,.22],[.49,.14,-.11,.05]]);
   const fenderMat=automotive();fenderMat.side=T.DoubleSide;
   bikeParts.tube=mk(cylinder,coated(plain(0xffffff,.49,.38),'trim'),maxCars*26);
   bikeParts.fender=mk(fenderGeo,fenderMat,maxCars*2);
   bikeParts.ring=mk(ringGeo,new T.MeshStandardMaterial({color:0xb2b6b6,roughness:.29,metalness:.74,side:T.DoubleSide}),maxCars*2);
   bikeParts.lamp=mk(lampGeo,lamp(0xe6e7dc,0xffeac1,.42),maxCars);
   bikeParts.tank=mk(tankGeo,automotive(),maxCars);
   for(const [name,b] of Object.entries(bikeParts)){b.mesh.name='bike-'+name;batches.push(b);}
   return bikeParts;
 }
 function tube(batch,v,a,b,width,color){
   const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],length=Math.hypot(dx,dy,dz);
   if(length<.001)return;
   const spin=Math.atan2(dz,Math.hypot(dx,dy)),tilt=Math.atan2(-dx,dy);
   put(batch,v,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,width,length,width,color,spin,0,tilt);
 }
 function bikeWheel(parts,v,z,r,width,front){
   const {y,spin,steer}=rollingWheel(v,0,front,r);
   put(tire,v,0,y,z,width,r,r,undefined,spin,steer);
   put(parts.ring,v,0,y,z,1,r,r,undefined,spin,steer);
   put(hub,v,0,y,z,width*1.03,r*.26,r*.26,undefined,spin,steer);
   for(let j=0;j<5;j++)put(spoke,v,0,y,z,width*.91,r*1.43,r*.065,undefined,spin+j*Math.PI/5,steer);
   put(parts.fender,v,0,y,z,width*1.21,r*1.11,r*1.11,0x303a3e,0,steer);
   put(trim,v,width*.58,y+.07,z,.045,.105,.11,front?0x60696a:0x263136,0,steer);
 }
 function bikeVisual(v){
   const steer=Number.isFinite(v.wheelSteer)?v.wheelSteer:v.reason==='turn'?-.34:0;
   const speed=Math.max(0,Math.abs(Number(v.speed)||0));
   const actual=v.rotation&&['x','y','z','w'].every(k=>Number.isFinite(v.rotation[k]));
   if(actual){
     baseQ.set(v.rotation.x,v.rotation.y,v.rotation.z,v.rotation.w).normalize();
     local.set(0,1,0).applyQuaternion(baseQ);const lateral=local.x*Math.cos(v.heading)-local.z*Math.sin(v.heading);
     return {vehicle:v,lean:Math.atan2(-lateral,local.y),steer};
   }
   const lean=Number.isFinite(v.lean)?Math.max(-.35,Math.min(.35,v.lean)):v.occupied===false&&speed<.1?-.075:Math.max(-.33,Math.min(.33,-steer*Math.min(.85,speed*.18)));
   // AI visual art leans around the road contact line. A physics-driven player quaternion
   // already contains real chassis roll and must never receive this second tilt.
   baseQ.setFromAxisAngle(qY,v.heading).multiply(a.setFromAxisAngle(qZ,lean));
   return {vehicle:{...v,rotation:{x:baseQ.x,y:baseQ.y,z:baseQ.z,w:baseQ.w},restY:0},lean,steer};
 }
 function motorcycle(v,color){
   const {vehicle:bike,lean,steer}=bikeVisual(v),{width:w,length:l,height:h}=bike,r=.30;
   const parts=bikeGeometry(),rear=-l*.32,front=l*.33,painted=color;
   parts.lamp.mesh.material.emissiveIntensity=head.mesh.material.emissiveIntensity;
   const turnPoint=(x,y,z,pivot)=>{const az=z-pivot,C=Math.cos(steer),S=Math.sin(steer);return [x*C+az*S,y,pivot-x*S+az*C];};
   bikeWheel(parts,bike,rear,r,.175,false);bikeWheel(parts,bike,front,r,.13,true);
   // Tube frame, front suspension fork, rear swingarm, and visible engine cooling fins.
   for(const side of [-1,1]){
     const x=side*w*.18;
     tube(parts.tube,bike,[x,.39,rear],[x,.57,-l*.08],.065,0x727b7a);
     tube(parts.tube,bike,[x,.57,-l*.08],[x,.76,l*.17],.065,0x434d51);
     tube(parts.tube,bike,[x,.76,l*.17],[x,.38,l*.13],.052,0x434d51);
     tube(parts.tube,bike,[x,.38,l*.13],[x,.39,rear],.052,0x434d51);
     tube(parts.tube,bike,turnPoint(x,.30,front,front),turnPoint(x,.91,l*.225,l*.225),.052,0xbabfbd);
     tube(parts.tube,bike,[x,.35,rear],[x,.69,-l*.17],.045,0x85918e);
     // Mufflers visibly exit rear; chain guard and foot pegs stay on the frame.
     tube(parts.tube,bike,[side*w*.28,.30,l*.08],[side*w*.28,.32,-l*.37],.085,0x909b98);
     put(trim,bike,side*w*.25,.43,-l*.065,.12,.045,.09,0x2e383b);
   }
   put(trim,bike,0,.48,l*.035,w*.45,.26,.32,0x434d50);
   for(let j=0;j<4;j++)put(trim,bike,0,.44+j*.042,l*.035,w*.52,.018,.36,0x9da4a0);
   // Sculpted fuel tank, seat and rear cowl; not a stretched sedan shape.
   put(parts.tank,bike,0,.76,l*.09,w*.69,.37,l*.39,painted);
   put(panel,bike,0,.82,-l*.19,w*.57,.10,l*.40,0x202628);
   put(parts.tank,bike,0,.70,-l*.34,w*.58,.16,l*.22,painted);
   tube(parts.tube,bike,turnPoint(-w*.42,.98,l*.28,l*.225),turnPoint(w*.42,.98,l*.28,l*.225),.055,0x313d42);
   put(round,bike,...turnPoint(0,.94,l*.34,l*.225),.10,.08,.075,0x89938c,0,steer);
   put(parts.lamp,bike,...turnPoint(0,.82,l*.445,l*.225),.22,.20,.07,undefined,0,steer);
   for(const side of [-1,1]){
     put(marker,bike,side*w*.206,.695,-l*.459,.047,.038,.048);
     put(trim,bike,side*w*.28,.32,-l*.376,.064,.058,.015,0x191f24);
   }
   put(trim,bike,0,.598,-l*.457,.157,.082,.03,0xe6dec6);
   put(trim,bike,0,.70,-l*.465,.24,.16,.045,0x222c31);
   put(bike.braking?brake:tail,bike,0,.71,-l*.49,.17,.085,.028);
   for(const x of [-1,1])put(marker,bike,x*w*.29,.78,l*.40,.065,.045,.036);
   const occupied=v.occupied!==false,riderVisible=occupied&&v.riderVisible!==false;
   if(!occupied&&Math.abs(Number(v.speed)||0)<.1)tube(parts.tube,bike,[-w*.12,.38,-l*.02],[-w*.42,.045,-l*.11],.045,0x5c686b);
   const before=batches.reduce((n,b)=>n+b.n,0);
   if(riderVisible){
     // Seated pelvis, torso and helmet with bent knees/arms reaching their real contact points.
     put(round,bike,0,.92,-l*.15,.18,.15,.16,0x303b45);
     put(round,bike,0,1.18,l*.005,.217,.30,.17,0x384c5e);
     put(round,bike,0,h-.16,l*.05,.15,.177,.146,0x252f37);
     put(round,bike,0,h-.135,l*.108,.138,.079,.072,0x56646f);
     for(const side of [-1,1]){
       const hip=[side*w*.20,.91,-l*.15],knee=[side*w*.38,.64,l*.025],foot=[side*w*.27,.43,-l*.06];
       tube(parts.tube,bike,hip,knee,.145,0x28343f);tube(parts.tube,bike,knee,foot,.125,0x303843);
       put(round,bike,foot[0],foot[1]-.024,foot[2]+.08,.073,.056,.13,0x1b2226);
       const shoulder=[side*w*.25,1.28,l*.005],elbow=[side*w*.37,1.04,l*.15],hand=turnPoint(side*w*.40,.99,l*.28,l*.225);
       tube(parts.tube,bike,shoulder,elbow,.115,0x384c5e);tube(parts.tube,bike,elbow,hand,.095,0x384c5e);
       put(round,bike,...hand,.056,.051,.068,0x2a353c);
     }
   }
   visibleBikes.push({id:v.id??null,occupied,riderVisible,lean,steer,parts:batches.reduce((n,b)=>n+b.n,0)-before,physical:bike===v});
 }
 function threeWheeler(v,color,tempo){
   const {width:w,length:l,height:h}=v,r=.24;
   wheel(v,0,l*.33,r,.16,true);
   for(const x of [-1,1])wheel(v,x*w*.39,-l*.32,r,.18);
   put(panel,v,0,.44,-l*.11,w*.94,.40,l*.76,color);
   put(paint,v,0,.58,l*.24,w*.67,.46,l*.45,color);
   const top=tempo?0xdbc796:0x2b3e36;
   put(panel,v,0,h-.07,-l*.07,w*.95,.14,l*.89,top);
   put(panel,v,0,h-.15,-l*.08,w*.98,.065,l*.91,tempo?0x8e282f:0xd9bd5b);
   put(trim,v,0,h*.65,l*.37,w*.84,h*.40,.05,0x314b53);
   for(const x of [-1,1]){
      // A cargo tempo has taller colored rear panels; passenger auto has open sides.
      put(trim,v,x*w*.44,h*.67,l*.36,.07,h*.60,.08,top);
      put(trim,v,x*w*.44,h*.67,-l*.44,.08,h*.60,.08,top);
      put(panel,v,x*w*.47,h*.43,-l*.16,.07,tempo?h*.45:h*.17,l*.53,tempo?color:0xc9a331);
      put(panel,v,x*w*.515,h*.37,-l*.15,.024,.052,l*.50,0xe8cb69);
      put(trim,v,x*w*.47,h*.67,l*.27,.13,.10,.07,0x283838);
      if(tempo)put(trim,v,x*w*.485,h*.76,-l*.15,.04,.25,l*.40,0x354649);
      else put(trim,v,x*w*.36,h*.42,-l*.17,.12,.17,l*.42,0x594737);
   }
   put(panel,v,0,h*.63,-l*.48,w*.94,h*.6,.07,tempo?color:top);
   put(trim,v,0,h*.69,-l*.496,w*.74,h*.18,.047,0x203239);
   put(trim,v,0,h*.58,-l*.497,w*.73,.023,.044,0xacb6b0);
   put(trim,v,0,.45,-l*.494,w*.92,.078,.078,0x252932);
   put(trim,v,0,.59,-l*.497,.244,.089,.02,0xe4b551);
   put(head,v,0,.66,l*.49,.24,.15,.04);
   for(const s of [-1,1])put(v.braking?brake:tail,v,s*w*.32,.57,-l*.495,.13,.12,.04);
 }
 const poleMat=new T.MeshLambertMaterial({color:0x314044}),signalHousing=new T.MeshLambertMaterial({color:0x101820});
 const lightMeshes=[];for(const [x,z,yaw] of [[5.98,59.5,Math.PI],[-5.98,66.5,0]]){let group=new T.Group();group.position.set(x,0,z);group.rotation.y=yaw;scene.add(group);const pole=new T.Mesh(new T.CylinderGeometry(.055,.075,3.4,8),poleMat);pole.position.y=1.7;group.add(pole);const housing=new T.Mesh(new T.BoxGeometry(.32,.88,.22),signalHousing);housing.position.y=3.2;group.add(housing);const lamps={};for(const [i,key,on] of [[0,'red',0xff352a],[1,'amber',0xffc52c],[2,'green',0x41e77a]]){const m=new T.Mesh(new T.CircleGeometry(.105,14),new T.MeshBasicMaterial({color:0x263029}));m.position.set(0,3.47-i*.27,.118);group.add(m);lamps[key]={mesh:m,on};}lightMeshes.push(lamps);}
 let lampLevel=0;
 return {setLighting(level){
   lampLevel=T.MathUtils.clamp(level,0,1);
   head.mesh.material.emissiveIntensity=.32+lampLevel*2.35;
   tail.mesh.material.emissiveIntensity=.26+lampLevel*1.15;
   marker.mesh.material.emissiveIntensity=.13+lampLevel*.54;
 },update(snapshot,viewer){
   for(const b of batches)b.n=0;let shown=0;droppedParts=0;visibleDoors=[];visibleBikes=[];
   const cars=snapshot?.vehicles??[],entries=cars.map((v,i)=>({v,i,d:Math.hypot(v.x-viewer.x,v.z-viewer.z),priority:(v.controlled===true?4:0)+(Number(v.doorOpen)>0?2:0)}));
   const visible=entries.filter(e=>e.d<=74||e.priority>0).sort((a,b)=>b.priority-a.priority||a.d-b.d||a.i-b.i).slice(0,maxCars);
   for(const {v,i} of visible){
     const index=v.id==='player-initial'?({sports:11,luxury:12,taxi:2,suv:3,van:4,'ev-suv':6,'ev-sedan':9,bus:10,tempo:7,rickshaw:8,motorcycle:5,hatchback:1}[v.type]??0):Number.isInteger(v.colorIndex)?v.colorIndex:i;const color=colors[((index%colors.length)+colors.length)%colors.length];shown++;
     worn=coatApi?.wear(v)??null;put(contact,v,0,.016,0,v.width*1.35,1,v.length*1.18);
     if(v.type==='motorcycle')motorcycle(v,color);
     else if(v.type==='bus')bus(v,color);
     else if(v.type==='tempo'||v.type==='rickshaw')threeWheeler(v,color,v.type==='tempo');
     else passengerCar(v,color);
   }
   for(const b of batches){b.mesh.count=b.n;b.mesh.instanceMatrix.needsUpdate=true;if(b.mesh.instanceColor)b.mesh.instanceColor.needsUpdate=true;}
   for(const lamps of lightMeshes)for(const [key,val] of Object.entries(lamps))val.mesh.material.color.set(snapshot?.signal.phase===key?val.on:0x28302b);
   const geometry={batches:batches.length,activeBatches:batches.filter(b=>b.n>0).length,instances:batches.reduce((n,b)=>n+b.n,0),triangles:batches.reduce((n,b)=>n+b.n*(b.mesh.geometry.index?.count??b.mesh.geometry.attributes.position.count)/3,0),droppedParts};
   return {shown,total:cars.length,culled:cars.length-shown,renderedIds:visible.map(e=>e.v.id??null),geometry,bikes:visibleBikes.map(d=>({...d})),doors:visibleDoors.map(d=>({...d})),signal:snapshot?.signal.phase??'off',types:[...new Set(cars.map(v=>v.type))]};
 }};
}













