import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from '../../visual-v2/node_modules/three/build/three.module.js';
import {createTrafficSimulation,TRAFFIC_TYPES} from '../public/traffic-sim.js';
const source=await readFile(new URL('../public/traffic-render.js',import.meta.url),'utf8');
const three=new URL('../../visual-v2/node_modules/three/build/three.module.js',import.meta.url).href;
const {createTrafficRenderer}=await import('data:text/javascript;base64,'+Buffer.from(source.replace("'/vendor/three.module.js'",JSON.stringify(three))).toString('base64'));
test('player tires follow independent suspension heights and steering while light levels change',()=>{
 const scene=new T.Scene(),renderer=createTrafficRenderer(scene);
 const tires=scene.children.find(m=>m.material?.color.getHex()===0x171d20);
 const beam=scene.children.find(m=>m.material?.color.getHex()===0xece8dc);
 renderer.setLighting(0);
 const day=beam.material.emissiveIntensity;
 renderer.setLighting(1);
 assert.ok(beam.material.emissiveIntensity>day);
 const car={type:'sedan',length:4.2,width:1.8,height:1.45,restY:.9,wheelMountY:-.18,
  x:0,z:0,heading:0,wheelPoses:[.31,.32,.33,.34].map((s,i)=>({
   suspensionLength:s,rotation:0,steering:i<2?.1*(i+1):0
  }))};
 renderer.update({vehicles:[car],signal:{phase:'off'}},{x:0,z:0});
 const m=new T.Matrix4(),p=new T.Vector3(),q=new T.Quaternion(),scale=new T.Vector3();
 for(let i=0;i<4;i++){
  tires.getMatrixAt(i,m);m.decompose(p,q,scale);
  const pose=car.wheelPoses[(p.x>0?1:0)+(p.z<0?2:0)];
  assert.ok(Math.abs(p.y-(.72-pose.suspensionLength))<1e-6);
  assert.ok(Math.abs(new T.Euler().setFromQuaternion(q).y-pose.steering)<1e-6);
 }
});

test('each fleet type creates the expected wheel count and finite bounded instance matrices',()=>{
 const scene=new T.Scene(),view={x:0,z:0},renderer=createTrafficRenderer(scene);
 const instanced=scene.children.filter(m=>m.isInstancedMesh);
 assert.equal(instanced.length,15);
 // Tire batch has rounded lathe geometry and the exact dark tire color.
 const tires=instanced.find(m=>m.material.color.getHex()===0x171d20);
 assert.ok(tires);
 const signal={phase:'green'};
 for(const v of TRAFFIC_TYPES){
   const model={...v,x:0,z:0,heading:0,distance:5,travel:5,reason:'cruise'};
   const metrics=renderer.update({vehicles:[model],signal},view);
   assert.equal(metrics.geometry.droppedParts,0);assert.equal(metrics.shown,1);assert.deepEqual(metrics.types,[v.type]);
   assert.equal(tires.count,v.type==='motorcycle'?2:['tempo','rickshaw'].includes(v.type)?3:4);
   for(const m of instanced){
     assert.ok(m.count<=m.instanceMatrix.count);
     const a=m.instanceMatrix.array.slice(0,m.count*16);
     assert.ok(a.every(Number.isFinite),v.type);
   }
   const before=Array.from(tires.instanceMatrix.array.slice(0,16));
   renderer.update({vehicles:[{...model,travel:5.13}],signal},view);
   assert.notDeepEqual(Array.from(tires.instanceMatrix.array.slice(0,16)),before,v.type+' tire spins');
 }
 const all=createTrafficSimulation({count:15}).snapshot();
 for(const v of all.vehicles){v.x=0;v.z=0;}
 const metrics=renderer.update(all,view);assert.equal(metrics.shown,15);assert.equal(metrics.geometry.droppedParts,0);assert.ok(metrics.geometry.triangles<45000);console.log("mixed fleet geometry",metrics.geometry);
 for(const m of instanced)assert.ok(m.count<=m.instanceMatrix.count);
});



test('traffic geometry has smooth real rounded contours, PBR paint/glass, rubber and contact shading',()=>{
 const scene=new T.Scene();const r=createTrafficRenderer(scene),mesh=scene.children.filter(m=>m.isInstancedMesh);
 const paint=mesh.filter(m=>m.material.isMeshPhysicalMaterial&&m.material.color.getHex()===0xffffff);
 assert.equal(paint.length,3);assert.ok(paint.every(m=>m.material.clearcoat>=.8&&m.material.roughness<.4));
 const glass=mesh.find(m=>m.material.isMeshPhysicalMaterial&&m.material.color.getHex()===0x263e4a);
 assert.ok(glass.material.roughness<.2&&glass.material.clearcoat>.8);
 const rubber=mesh.find(m=>m.material.color.getHex()===0x171d20);
 assert.equal(rubber.geometry.type,'LatheGeometry');assert.ok(rubber.material.roughness>.9);
 const shadow=mesh.find(m=>m.material.map?.isDataTexture);
 assert.equal(shadow.material.depthWrite,false);
 assert.equal(shadow.material.map.image.width,32);
 assert.ok(shadow.material.map.image.data.some((value,i)=>i%4===3&&value>100));
 for(const m of mesh)assert.ok(m.geometry.attributes.normal?.array.every(Number.isFinite),m.geometry.type);
 const frames=createTrafficSimulation({count:15}).snapshot();for(const v of frames.vehicles){v.x=0;v.z=0;}
 const rendered=r.update(frames,{x:0,z:0});
 assert.ok(rendered.geometry.activeBatches<=29);
 assert.equal(rendered.geometry.droppedParts,0);
});

test('motorcycle rider disappears when driver exits and returns only when occupied',()=>{
 const scene=new T.Scene(),r=createTrafficRenderer(scene),view={x:0,z:0};
 const spec=TRAFFIC_TYPES.find(v=>v.type==='motorcycle'),bike={...spec,x:0,z:0,heading:0,travel:0,distance:0,reason:'parked'};
 const mesh=scene.children.filter(m=>m.isInstancedMesh);
 const tire=mesh.find(m=>m.material.color.getHex()===0x171d20);
 const signal={phase:'green'};
 const run=occupied=>r.update({signal,vehicles:[{...bike,occupied}]},view);
 const moving=run(undefined);assert.equal(moving.shown,1);assert.equal(tire.count,2);
 const empty=run(false);assert.equal(empty.shown,1);assert.equal(tire.count,2);
 assert.equal(moving.bikes[0].parts,16);assert.equal(empty.bikes[0].parts,0);assert.equal(moving.geometry.instances-empty.geometry.instances,15);
 assert.ok(empty.geometry.triangles<moving.geometry.triangles);
 const entered=run(true);assert.deepEqual(entered.geometry,moving.geometry);
 assert.equal(run(false).geometry.instances,empty.geometry.instances);
 for(const m of mesh)assert.ok(m.count<=m.instanceMatrix.count);
});

// Door triangles are detached from the shell and follow a stable physical hinge.
// Test both sides and nonzero vehicle yaw, including the optional chassis quaternion.
test('enclosed vehicles have actual split hinged panels and close without duplicate/open shell geometry',()=>{
 const scene=new T.Scene(),r=createTrafficRenderer(scene),viewer={x:3,z:7},signal={phase:'green'};
 const openTypes=new Set(['sedan','suv','van','hatchback','taxi','bus','ev-sedan','ev-suv','sports','luxury']);
 const m=new T.Matrix4(),n=new T.Matrix4(),p=new T.Vector3(),q=new T.Vector3();
 for(const spec of TRAFFIC_TYPES){
  for(const side of [-1,1]){
   const model={...spec,id:spec.type,x:3,z:7,heading:.63,rotation:{x:0,y:Math.sin(.315),z:0,w:Math.cos(.315)},restY:spec.height*.5,yOffset:.07,doorSide:side,distance:0,travel:0};
   const run=f=>r.update({signal,vehicles:[{...model,doorOpen:f}]},viewer);
   const closed=run(0),opening=run(.25),opened=run(1);
   assert.equal(closed.doors.length,0);
   if(!openTypes.has(spec.type)){assert.equal(opened.doors.length,0,spec.type+' is open-sided');continue;}
   const d=opened.doors[0];assert.equal(d.side,side);assert.equal(d.angle,-side*1.18);
   const key=(['ev-sedan','ev-suv','sports','luxury'].includes(spec.type)?spec.type:spec.type==='bus'?'bus':['suv','van'].includes(spec.type)?'utility':'car')+'-'+side;
   const shell=scene.children.find(m=>m.name==='door-shell-'+key),door=scene.children.find(m=>m.name==='door-panel-'+key);
   assert.ok(shell&&door&&shell.count===1&&door.count===1,key);
   const shellFaces=new Set(),shellIdx=shell.geometry.index.array,doorIdx=door.geometry.index.array;
   for(let i=0;i<shellIdx.length;i+=3)shellFaces.add([...shellIdx.slice(i,i+3)].sort((a,b)=>a-b).join(','));
   assert.ok(doorIdx.length>0,key+' real moving surface');
   for(let i=0;i<doorIdx.length;i+=3)assert.equal(shellFaces.has([...doorIdx.slice(i,i+3)].sort((a,b)=>a-b).join(',')),false,key+' no duplicate cutout triangle');
   // A point on the hinge line remains at the same world position as the door opens.
   const sx=spec.width*(spec.type==='bus'?.98:1),sz=spec.length*(spec.type==='bus'?.96:.98);
   const hinge=new T.Vector3(d.hingeX/sx,0,d.hingeZ/sz);
   door.getMatrixAt(0,m);const hingeFull=hinge.clone().applyMatrix4(m);
   const rear=new T.Vector3(d.hingeX/sx,0,d.start/sz);const rearFull=rear.clone().applyMatrix4(m);
   assert.equal(opening.doors[0].fraction,.25);
   run(.25);door.getMatrixAt(0,n);const hingePart=hinge.clone().applyMatrix4(n),rearPart=rear.clone().applyMatrix4(n);
   assert.ok(hingeFull.distanceTo(hingePart)<1e-5,key+' hinge stable');
   assert.ok(rearFull.distanceTo(rearPart)>.25,key+' door rear moves');
   assert.equal(opened.geometry.droppedParts,0);assert.ok(opened.geometry.activeBatches<=21);
   console.log('door swing',key,{pivot:hingeFull.toArray().map(x=>+x.toFixed(3)),rearPartial:rearPart.toArray().map(x=>+x.toFixed(3)),rearFull:rearFull.toArray().map(x=>+x.toFixed(3))});
   const again=run(0);assert.equal(again.doors.length,0);assert.equal(shell.count,0);assert.equal(door.count,0);
   assert.equal(again.geometry.instances,closed.geometry.instances,key+' closed geometry returns exactly');
  }
 }
});



test('four modern vehicle families use unique original body and roof vertex profiles, four wheels and capacity-safe details',()=>{
 const scene=new T.Scene(),r=createTrafficRenderer(scene),view={x:0,z:0},signal={phase:'green'};
 const profiles=['ev-sedan','ev-suv','sports','luxury'];
 const shapes=new Set(),roofs=new Set();
 for(const type of profiles){
   const v=TRAFFIC_TYPES.find(v=>v.type===type);const metrics=r.update({signal,vehicles:[{...v,x:0,z:0,heading:0,travel:2}]},view);
   const body=scene.children.find(o=>o.name==='modern-body-'+type),roof=scene.children.find(o=>o.name==='modern-cabin-'+type);
   assert.ok(body?.count===1&&roof?.count===1,type+' named original geometry');
   shapes.add(JSON.stringify(Array.from(body.geometry.attributes.position.array)));
   roofs.add(JSON.stringify(Array.from(roof.geometry.attributes.position.array)));
   assert.equal(metrics.geometry.droppedParts,0);
 }
 assert.equal(shapes.size,4);assert.equal(roofs.size,4);
});


test('realistic motorcycle has separate sculpted tank/frame/fenders/ring/lamp, actual steered wheel, and no double lean',()=>{
 const scene=new T.Scene(),r=createTrafficRenderer(scene),v0=TRAFFIC_TYPES.find(v=>v.type==='motorcycle');
 const v={...v0,id:'bike',x:0,z:0,heading:0,travel:2,speed:6,occupied:true,wheelSteer:.22},signal={phase:'green'},view={x:0,z:0};
 let state=r.update({signal,vehicles:[v]},view);
 assert.ok(state.bikes[0].lean<0&&Math.abs(state.bikes[0].lean)<=.35);
 assert.equal(state.bikes[0].parts,16);
 for(const name of ['tube','fender','ring','lamp','tank']){
   const mesh=scene.children.find(m=>m.name==='bike-'+name);assert.ok(mesh?.count>0,name);
   assert.ok(mesh.geometry.attributes.position.count>10,name+' real geometry');
 }
 const tire=scene.children.find(m=>m.isInstancedMesh&&m.material.color.getHex()===0x171d20),m=new T.Matrix4();
 tire.getMatrixAt(1,m);const a=m.toArray();
 state=r.update({signal,vehicles:[{...v,wheelSteer:-.22}]},view);
 tire.getMatrixAt(1,m);assert.notDeepEqual(m.toArray(),a);assert.ok(state.bikes[0].lean>0);
 const angle=.27,q=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),angle);
 state=r.update({signal,vehicles:[{...v,rotation:{x:q.x,y:q.y,z:q.z,w:q.w},restY:.65,lean:-.35}]},view);
 assert.equal(state.bikes[0].physical,true);assert.ok(Math.abs(state.bikes[0].lean-angle)<1e-6,'physical chassis roll not doubled');
 const hidden=r.update({signal,vehicles:[{...v,riderVisible:false}]},view);
 assert.equal(hidden.bikes[0].riderVisible,false);assert.equal(hidden.bikes[0].parts,0);assert.equal(tire.count,2);
});
test('22-slot combined fleet renders complete nearby vehicles; over-cap preserves active and open door whole',()=>{
 const scene=new T.Scene(),r=createTrafficRenderer(scene,22),viewer={x:0,z:0},base=createTrafficSimulation({count:13}).snapshot(),v=base.vehicles;
 for(const car of v){car.x=0;car.z=0;}
 for(let i=0;i<9;i++){const type=['motorcycle','rickshaw','taxi','bus','ev-sedan','ev-suv','sports','luxury','sedan'][i],spec=TRAFFIC_TYPES.find(s=>s.type===type);v.push({...spec,id:'park-'+i,x:1,z:i+1,heading:0,travel:0,occupied:false});}
 v[21]={...v[21],id:'player',controlled:true,doorOpen:.6,doorSide:1,x:0,z:0};
 let out=r.update(base,viewer);assert.equal(out.shown,22);assert.equal(out.geometry.droppedParts,0);assert.ok(out.renderedIds.includes('player'));assert.equal(out.doors[0].id,'player');
 console.log('combined 22 fleet',out.geometry);
 for(let i=0;i<5;i++)v.push({...v[i],id:'overflow-'+i,z:45+i});
 v.push({...v[1],id:'far-door',doorOpen:1,doorSide:-1,z:80});
 out=r.update(base,viewer);
 assert.equal(out.shown,22);assert.equal(out.culled,6);assert.equal(out.geometry.droppedParts,0);
 assert.ok(out.renderedIds.includes('player'));assert.ok(out.renderedIds.includes('far-door'));assert.ok(out.doors.some(d=>d.id==='far-door'));
 assert.ok(!out.renderedIds.includes('overflow-4'));
});

