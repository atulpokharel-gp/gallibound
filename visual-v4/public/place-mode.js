// Place mode: swaps the hand-built Asan street for an OSM-derived place (see places.js / place-world.js) and back.
// Loaded on demand so a failure here can never block the original street from booting.
import * as T from '/vendor/three.module.js';
import {validatePlace,buildColliders,pickSpawns,nearestRoadName,placeSummary,PLACE_GROUND} from '/places.js';
import {loadMaterialSet,buildPlaceWorld,loadEnvironment} from '/place-world.js';

import {createPlaceLife} from './place-life.js';
import {gatesFor,gatePosts,circuitStop} from './road-network.js';
import {VILLAGE,createVillage,villageElevation} from './pipal-danda.js';
import {createTerrain} from './place-terrain.js';
import {applyLandmarks,landmarkBoxes,mergeLandmarks} from './place-landmarks.js';
import {buildLandmarks} from './landmark-models.js';
import {attachRigged} from '/rigged.js';
import {aoMode} from '/gfx-ao.js';

// Reuse a small set of rigged models across places. Their geometry is shared with Asan.
function pedestrianView(){
 const group=new T.Group(),slots=[];
 const shirts=[0x417a82,0xb85643,0xe1a94b,0x51725b,0x765589,0x34567b];
 // A soft patch under each walker, for levels without screen-space occlusion (gfx-ao.js); with it, their feet
 // are shaded by the pass and this stays hidden so the ground is not darkened twice.
 const canvas=document.createElement('canvas');canvas.width=canvas.height=64;const ctx=canvas.getContext('2d'),fade=ctx.createRadialGradient(32,32,0,32,32,32);
 fade.addColorStop(0,'rgba(0,0,0,.43)');fade.addColorStop(.52,'rgba(0,0,0,.23)');fade.addColorStop(1,'rgba(0,0,0,0)');ctx.fillStyle=fade;ctx.fillRect(0,0,64,64);
 const BLOBS=32,blobs=new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),transparent:true,depthWrite:false}),BLOBS),spot=new T.Object3D();
 blobs.count=0;blobs.frustumCulled=false;blobs.name='walker-contact';group.add(blobs);spot.scale.set(.64,1,.57);
 function update(people,player,terrain,dt,budget){
  const distance=a=>Math.hypot(a.x-player.x,a.z-player.z);
  const visible=people.filter(a=>distance(a)<42).sort((a,b)=>distance(a)-distance(b)).slice(0,budget);
  while(slots.length<visible.length){
   const mesh=new T.Group();group.add(mesh);
   slots.push({mesh,rig:attachRigged(mesh,slots.length%2?'female':'male')});
  }
  let ready=0,shaded=0;const contact=aoMode()==='contact';
  slots.forEach((slot,i)=>{
   const {mesh,rig}=slot,a=visible[i];
   mesh.visible=!!a;if(!a)return;
   mesh.position.set(a.x,(terrain?.height(a.x,a.z)??0)+.04,a.z);
   mesh.rotation.y=a.heading;
   if(rig.info.state==='ready'){
    if(slot.id!==a.id){
     rig.model.traverse(o=>{if(o.isSkinnedMesh&&o.name.startsWith('Top_'))o.material.color.setHex(shirts[a.colorIndex%shirts.length]);});
     mesh.scale.setScalar(.96+.02*(a.colorIndex%5));slot.id=a.id;
    }
    rig.update(dt,a.speed);ready++;
    if(contact&&shaded<BLOBS){spot.position.set(a.x,mesh.position.y-.028,a.z);spot.updateMatrix();blobs.setMatrixAt(shaded++,spot.matrix);}
   }
  });
  blobs.count=shaded;blobs.instanceMatrix.needsUpdate=true;
  return ready;
 }
 return {group,update};
}

const MATERIALS=['Asphalt033','Bricks105','PaintedPlaster017','Concrete048','Ground111'];
const SKY='/assets/sky/kloofendal_48d_partly_cloudy_puresky_1k.hdr';
export const STREET_SPAWN=Object.freeze({x:0,z:-18,heading:0}),STREET_GROUND=500;

export function createPlaceMode({scene,renderer,camera,keep,obstacles,respawn,getClock}){
 const pedestrians=pedestrianView(),frustum=new T.Frustum(),matrix=new T.Matrix4(),sphere=new T.Sphere(new T.Vector3(),4);
 let landmarkTable=null,elevation=null,index=null,materials=null,env=null,state=null,busy=false;
 const api={
  get terrain(){return state?.terrain??null;},get vehicles(){return state?.frame?.vehicles??[];},get people(){return state?.frame?.people??[];},
  get environment(){return env;},get actors(){return pedestrians.group;},get root(){return state?.root??null;},
  get active(){return !!state;},get place(){return state?.place??null;},get spawns(){return state?.spawns??[];},get summary(){return state?.summary??'';},get busy(){return busy;},
  async list(){if(!index){const r=await fetch('/places/index.json',{cache:'no-store'});if(!r.ok)throw Error('Places index unavailable');index=[...(await r.json()).places,VILLAGE];}return index;},
  async enter(id,{spawnIndex=0,at=null}={}){
   if(busy)return false;if(!/^[a-z0-9-]{3,48}$/.test(id))throw Error('Bad place id');busy=true;let root=null,entered=false;
   try{
    const village=id===VILLAGE.id;
    let place;
    if(village)place=createVillage();
    else{
     const res=await fetch('/places/'+id+'.json',{cache:'no-store'});
     if(!res.ok)throw Error('Place data unavailable');
     place=validatePlace(await res.json());
    }
    if(!village&&!elevation){
     const response=await fetch('/assets/elevation.json');
     if(!response.ok)throw Error('Elevation data unavailable');
     elevation=await response.json();
    }
    landmarkTable??=await fetch('/places/landmarks.json').then(r=>r.ok?r.json():null).catch(()=>null).then(osm=>mergeLandmarks(osm)); // OSM-derived list; curated sites work without it
    const landmarks=village?[]:applyLandmarks(place,landmarkTable); // before colliders: mapped buildings under a landmark are replaced
    const terrain=createTerrain(place,village?villageElevation():elevation);
    materials??=await loadMaterialSet(MATERIALS);
    const satellite=village?null:await new Promise(ok=>new T.TextureLoader().load('/assets/satellite/'+id+'.jpg',ok,undefined,()=>ok(null)));
    root=buildPlaceWorld(place,materials,{terrain,satellite});
    if(landmarks.length){const lm=buildLandmarks(landmarks,{height:terrain?.height,brick:materials.Bricks105&&{map:materials.Bricks105.color,normalMap:materials.Bricks105.normal}});root.add(lm);const prior=root.userData.dispose;root.userData.dispose=()=>{lm.userData.dispose();prior();};}
    const colliders=buildColliders(place);
    colliders.boxes.push(...gatesFor(id).flatMap(gatePosts),...landmarks.flatMap(landmarkBoxes));
    const spawns=pickSpawns(place,{count:10,colliders:colliders.boxes});if(!spawns.length)throw Error('No clear road spawn in this place');
    const stop=circuitStop(id);
    if(stop)spawns.splice(0,spawns.length,stop,...spawns.filter(p=>Math.hypot(p.x-stop.x,p.z-stop.z)>=35).slice(0,9));
    try{env??=await loadEnvironment(renderer,SKY);}catch(err){console.warn('HDRI sky unavailable, continuing without reflections',err);}
    const life=createPlaceLife(place,colliders.boxes,terrain);
    const saved=state?.saved??{fog:scene.fog,environment:scene.environment,far:camera.far,obstacles:[...obstacles],hidden:[]};
    if(state){scene.remove(state.root);state.root.userData.dispose();}
    else{for(const o of [...scene.children]){if(!o.isLight&&!keep.has(o)&&o.visible){o.visible=false;saved.hidden.push(o);}}}
    scene.add(root,pedestrians.group);pedestrians.group.visible=false;if(env)scene.environment=env;scene.fog=new T.FogExp2(scene.fog?.color?.getHex?.()??0xbdb9ad,.0042);camera.far=800;camera.updateProjectionMatrix();
    obstacles.length=0;obstacles.push(...colliders.boxes);
    const sp=at?.(place,colliders.boxes)||spawns[Math.min(Math.max(0,spawnIndex),spawns.length-1)];
    state={place,root,spawns,saved,colliders,terrain,life,summary:(village?'Pipal Danda · fictional hill village':placeSummary(place,colliders))+(terrain?' · terrain relief '+Math.round(terrain.max-terrain.min)+' m':''),spawn:sp};entered=true;
    await respawn({x:sp.x,z:sp.z,heading:sp.heading},PLACE_GROUND);root.userData.setNight(getClock());return true;
   }catch(err){
    if(entered){await api.exit().catch(()=>{});}else if(root){root.userData.dispose();}
    throw err;
   }finally{busy=false;}
  },
  async respawnAt(i){if(!state||busy)return false;busy=true;try{const sp=state.spawns[((i%state.spawns.length)+state.spawns.length)%state.spawns.length];state.spawn=sp;await respawn({x:sp.x,z:sp.z,heading:sp.heading},PLACE_GROUND);return true;}finally{busy=false;}},
  async exit(spawn=STREET_SPAWN){
   if(!state)return false;const {saved,root}=state;state=null;scene.remove(root,pedestrians.group);root.userData.dispose();
   for(const o of saved.hidden)o.visible=true;scene.fog=saved.fog;scene.environment=saved.environment;camera.far=saved.far;camera.updateProjectionMatrix();
   obstacles.length=0;obstacles.push(...saved.obstacles);await respawn(spawn,STREET_GROUND);return true;
  },
  resetLife(spawn){if(state){state.life.reset(spawn,getClock());state.frame=null;}},
  frame(dt,player,wet,budget){
   if(!state)return;
   const {root,terrain,life}=state,minutes=getClock();
   root.userData.setNight(minutes);
   frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
   const inView=p=>{
    sphere.center.set(p.x,(terrain?.height(p.x,p.z)??0)+1,p.z);
    return frustum.intersectsSphere(sphere);
   };
   const frame=state.frame=life.step(dt,player,minutes,wet,inView);
   pedestrians.group.visible=true;
   frame.ready=pedestrians.update(frame.people,player,terrain,dt,budget);
   return frame;
  },
  roadName(x,z){return state?nearestRoadName(state.place,x,z):'';},
  get mapActors(){const frame=state?.frame;return frame?[...frame.vehicles,...frame.people]:[];}
 };
 return api;
}
