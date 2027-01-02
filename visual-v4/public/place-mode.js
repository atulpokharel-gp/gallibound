// Place mode: swaps the hand-built Asan street for an OSM-derived place (see places.js / place-world.js) and back.
// Loaded on demand so a failure here can never block the original street from booting.
import * as T from '/vendor/three.module.js';
import {validatePlace,buildColliders,pickSpawns,nearestRoadName,placeSummary,PLACE_GROUND,clearCarriageways} from '/places.js';
import {blockColliders} from './street-block.js';
import {loadMaterialSet,buildPlaceWorld} from '/place-world.js';

import {kantiJunction} from './kanti-path.js';
import {createPlaceLife} from './place-life.js';
import './lives-view.js'; // the panel for residents who have lives of their own (lives.js); it shows itself when one is near
import {gatesFor,gatePosts,circuitStop} from './road-network.js';
import {VILLAGE,createVillage,villageElevation} from './pipal-danda.js';
import {createTerrain} from './place-terrain.js';
import {applyLandmarks,landmarkBoxes,mergeLandmarks} from './place-landmarks.js';
import {buildLandmarks} from './landmark-models.js';
import {stylePerson,makePack,headwearFor,wearHeadwear} from './street-wardrobe.js';
import {attachRigged} from '/rigged.js';
import {peopleHub} from '/people.js';
import {appearanceFor} from './residents.js';
import {roadGround} from './road-relief.js';
import {aoMode} from '/gfx-ao.js';

// Reuse a small set of rigged models across places. Their geometry is shared with Asan.
function pedestrianView(){
 const group=new T.Group(),slots=[];
 // A soft patch under each walker, for levels without screen-space occlusion (gfx-ao.js); with it, their feet
 // are shaded by the pass and this stays hidden so the ground is not darkened twice.
 const canvas=document.createElement('canvas');canvas.width=canvas.height=64;const ctx=canvas.getContext('2d'),fade=ctx.createRadialGradient(32,32,0,32,32,32);
 fade.addColorStop(0,'rgba(0,0,0,.43)');fade.addColorStop(.52,'rgba(0,0,0,.23)');fade.addColorStop(1,'rgba(0,0,0,0)');ctx.fillStyle=fade;ctx.fillRect(0,0,64,64);
 const BLOBS=32,blobs=new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),transparent:true,depthWrite:false}),BLOBS),spot=new T.Object3D();
 blobs.count=0;blobs.frustumCulled=false;blobs.name='walker-contact';group.add(blobs);spot.scale.set(.64,1,.57);
 function bind(a){
  // Keep cloned materials and headwear on a compatible rig as the view pool turns over.
  const kind=a.profile?.kind??(a.colorIndex%2?'female':'male');
  let slot=slots.find(x=>!x.actor&&x.kind===kind);
  if(!slot){
   const mesh=new T.Group();group.add(mesh);
   const rig=attachRigged(mesh,kind),pack=makePack(T);
   mesh.add(pack);
   slot={mesh,rig,kind,pack,hats:new Map(),look:0};
   slots.push(slot);
  }
  slot.actor=a;
  Object.defineProperty(a,'view',{value:slot,configurable:true,enumerable:false});
 }
 function update(people,player,terrain,dt,budget,inView){
  const distance=a=>Math.hypot(a.x-player.x,a.z-player.z);
  const visible=people.filter(a=>distance(a)<42&&(!a.activity||a.fallen||distance(a)<5||inView(a))).sort((a,b)=>!!b.fallen-!!a.fallen||distance(a)-distance(b)).slice(0,budget);
  const wanted=new Set(visible);
  for(const slot of slots){
   if(slot.actor&&!wanted.has(slot.actor)){delete slot.actor.view;slot.actor.fallen=false;slot.actor=null;}
  }
  for(const a of visible)if(!a.view)bind(a);
  let ready=0,shaded=0;const contact=aoMode()==='contact';
  // Looks, movement and reactions (people.js); without it, everything below runs as it always has.
  const fx=peopleHub.fx?.on()?peopleHub.fx:null,onFoot=!!player.parked,ground=terrain?(x,z)=>terrain.height(x,z)+roadGround.height(x,z):null;
  fx?.car(onFoot?null:player,dt);
  slots.forEach(slot=>{
   const {mesh,rig}=slot,a=slot.actor;
   mesh.visible=!!a;if(!a)return;
   peopleHub.fx?.track(a.id,mesh,rig);
   mesh.position.set(a.x,(terrain?.height(a.x,a.z)??0)+.04,a.z);
   mesh.rotation.y=a.heading;
   if(rig.info.state==='ready'){
    const id=a.profile?.id??a.id;
    if(slot.id!==id){
     const mine=fx?.dress(rig,mesh,id,a.profile),look=mine?{...appearanceFor(id),pack:mine.pack||appearanceFor(id).pack&&!mine.pieces.some(x=>/shawl|pallu|dupatta|bun|braid/.test(x.piece))}:stylePerson(mesh,rig.model,id);
     if(mine&&slot.pack.parent===mesh){mesh.updateWorldMatrix(true,true);fx.person(rig)?.bones.Spine2?.attach(slot.pack);}   // on the back, so it bends with it
     slot.look=0;slot.pack.visible=look.pack;
     slot.pack.userData.trim.color.setHex(look.trim);
     if(slot.hat)slot.hat.visible=false;
     const type=mine?(mine.kind==='female'?null:mine.hat??headwearFor(a.profile)):headwearFor(a.profile);   // a woman's hair and bun are her headwear
     if(type&&!slot.hats.has(type))slot.hats.set(type,wearHeadwear(T,mesh,rig.model,type));
     slot.hat=slot.hats.get(type);
     if(slot.hat)slot.hat.visible=true;
     if(!slot.head)rig.model.traverse(o=>{if(o.isBone&&/Head$/i.test(o.name))slot.head=o;});
     slot.id=id;
    }
    const near=onFoot&&distance(a)<3.6;
    if(fx?.animate(rig,mesh,{heading:a.heading,speed:a.speed,talk:a.engaged||a.activity==='talk',activity:a.activity,lookYaw:a.look,look:near?{x:player.x,y:mesh.position.y+1.52,z:player.z}:null,ground,groundY:mesh.position.y,reacts:!onFoot,actor:a},dt)){ready++;if(contact&&shaded<BLOBS){spot.position.set(mesh.position.x,mesh.position.y-.028,mesh.position.z);spot.updateMatrix();blobs.setMatrixAt(shaded++,spot.matrix);}return;}
    if(slot.head&&slot.pose)slot.head.quaternion.copy(slot.pose);
    rig.update(dt,a.speed,a.engaged||a.activity==='talk'||a.activity==='talking');
    if(slot.head){
     slot.pose??=new T.Quaternion();slot.pose.copy(slot.head.quaternion);
     slot.look+=((a.look??0)-slot.look)*(1-Math.exp(-dt*6));
     slot.head.rotateY(slot.look);
    }
    ready++;
    if(contact&&shaded<BLOBS){spot.position.set(a.x,mesh.position.y-.028,a.z);spot.updateMatrix();blobs.setMatrixAt(shaded++,spot.matrix);}
   }
  });
  blobs.count=shaded;blobs.instanceMatrix.needsUpdate=true;
  return ready;
 }
 return {group,update};
}

const MATERIALS=['Asphalt033','Bricks105','PaintedPlaster017','Concrete048','Ground111'];
export const STREET_SPAWN=Object.freeze({x:0,z:-18,heading:0}),STREET_GROUND=500;

export function createPlaceMode({scene,renderer,camera,keep,obstacles,respawn,getClock}){
 const pedestrians=pedestrianView(),frustum=new T.Frustum(),matrix=new T.Matrix4(),sphere=new T.Sphere(new T.Vector3(),4);
 let landmarkTable=null,elevation=null,index=null,materials=null,state=null,busy=false;
 const api={
  get lamps(){return state?.root.userData.lamps??[];},
  get terrain(){return state?.terrain??null;},get vehicles(){return state?.frame?.vehicles??[];},get people(){return state?.frame?.people??[];},
  get actors(){return pedestrians.group;},get root(){return state?.root??null;},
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
     clearCarriageways(place); // house corners mapped inside the road ribbon are trimmed back to its edge
     place.local=index?.find(p=>p.id===id)?.local;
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
    const junction=kantiJunction(place);
    if(junction)place.sights=[{...junction.spawn,kind:'sight',label:'Kanti Path · Tridevi Sadak'}];
    root=buildPlaceWorld(place,materials,{terrain,satellite,junction});
    if(landmarks.length){const lm=buildLandmarks(landmarks,{height:terrain?.height,brick:materials.Bricks105&&{map:materials.Bricks105.color,normalMap:materials.Bricks105.normal}});root.add(lm);const prior=root.userData.dispose;root.userData.dispose=()=>{lm.userData.dispose();prior();};}
    const colliders=buildColliders(place);
    colliders.boxes.push(...(junction?.boxes??[]),...gatesFor(id).flatMap(gatePosts),...landmarks.flatMap(landmarkBoxes),...blockColliders(place));
    const spawns=pickSpawns(place,{count:10,colliders:colliders.boxes});if(!spawns.length)throw Error('No clear road spawn in this place');
    const stop=circuitStop(id);
    if(stop)spawns.splice(0,spawns.length,stop,...spawns.filter(p=>Math.hypot(p.x-stop.x,p.z-stop.z)>=35).slice(0,9));
    if(junction)spawns.splice(1,0,junction.spawn);
    const life=createPlaceLife(place,colliders.boxes,terrain);
    const saved=state?.saved??{fog:scene.fog,far:camera.far,obstacles:[...obstacles],hidden:[]};
    if(state){scene.remove(state.root);state.root.userData.dispose();}
    else{for(const o of [...scene.children]){if(!o.isLight&&!keep.has(o)&&o.visible){o.visible=false;saved.hidden.push(o);}}}
    scene.add(root,pedestrians.group);pedestrians.group.visible=false;scene.fog=new T.FogExp2(scene.fog?.color?.getHex?.()??0xbdb9ad,.0042);camera.far=800;camera.updateProjectionMatrix();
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
   for(const o of saved.hidden)o.visible=true;scene.fog=saved.fog;camera.far=saved.far;camera.updateProjectionMatrix();
   obstacles.length=0;obstacles.push(...saved.obstacles);await respawn(spawn,STREET_GROUND);return true;
  },
  resetLife(spawn){if(state){state.life.reset(spawn,getClock());state.frame=null;}},
  frame(dt,player,wet,budget,low=false){
   if(!state)return;
   const {root,terrain,life}=state,minutes=getClock();
   root.userData.setNight(minutes);root.userData.setWet(wet);root.userData.updateTrim?.(player,low||budget<=4);
   frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
   const inView=p=>{
    sphere.center.set(p.x,(terrain?.height(p.x,p.z)??0)+1,p.z);
    return frustum.intersectsSphere(sphere);
   };
   const frame=state.frame=life.step(dt,player,minutes,wet,inView,api.env);
   root.userData.blockFrame?.(dt,player,frame); // birds and dogs of the detailed block
   if(peopleHub.fx)for(const v of frame.vehicles)if(v.honk&&frame.time-v.honk<.12)peopleHub.fx.event('horn',v.x,v.z); // people flinch at a horn
   pedestrians.group.visible=true;
   const crowd=state.place.id==='kathmandu-thamel'&&budget>4?budget+4:budget;
   frame.ready=pedestrians.update(frame.people,player,terrain,dt,crowd,inView);
   return frame;
  },
  roadName(x,z){return state?nearestRoadName(state.place,x,z):'';},
  env:null, // rain, police and the day count, set by drive.js for the residents' lives
  get mapActors(){const frame=state?.frame;return frame?[...frame.vehicles,...frame.people]:[];}
 };
 return api;
}
