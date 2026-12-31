// Place mode: swaps the hand-built Asan street for an OSM-derived place (see places.js / place-world.js) and back.
// Loaded on demand so a failure here can never block the original street from booting.
import * as T from '/vendor/three.module.js';
import {validatePlace,buildColliders,pickSpawns,mapTransform,nearestRoadName,placeSummary,PLACE_GROUND} from '/places.js';
import {loadMaterialSet,buildPlaceWorld,loadEnvironment,drawPlaceMap} from '/place-world.js';

import {createPlaceLife} from './place-life.js';
import {createTerrain} from './place-terrain.js';
import {attachRigged} from '/rigged.js';

// Reuse a small set of rigged models across places. Their geometry is shared with Asan.
function pedestrianView(){
 const group=new T.Group(),slots=[];
 const shirts=[0x417a82,0xb85643,0xe1a94b,0x51725b,0x765589,0x34567b];
 function update(people,player,terrain,dt,budget){
  const distance=a=>Math.hypot(a.x-player.x,a.z-player.z);
  const visible=people.filter(a=>distance(a)<42).sort((a,b)=>distance(a)-distance(b)).slice(0,budget);
  while(slots.length<visible.length){
   const mesh=new T.Group();group.add(mesh);
   slots.push({mesh,rig:attachRigged(mesh,slots.length%2?'female':'male')});
  }
  let ready=0;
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
   }
  });
  return ready;
 }
 return {group,update};
}

const MATERIALS=['Asphalt033','Bricks105','PaintedPlaster017','Concrete048','Ground111'];
const SKY='/assets/sky/kloofendal_48d_partly_cloudy_puresky_1k.hdr';
export const STREET_SPAWN=Object.freeze({x:0,z:-18,heading:0}),STREET_GROUND=500;

export function createPlaceMode({scene,renderer,camera,keep,obstacles,respawn,getClock}){
 const pedestrians=pedestrianView(),frustum=new T.Frustum(),matrix=new T.Matrix4(),sphere=new T.Sphere(new T.Vector3(),4);
 let elevation=null,index=null,materials=null,env=null,state=null,busy=false;
 const api={
  get terrain(){return state?.terrain??null;},get vehicles(){return state?.frame?.vehicles??[];},
  get active(){return !!state;},get place(){return state?.place??null;},get spawns(){return state?.spawns??[];},get summary(){return state?.summary??'';},get busy(){return busy;},
  async list(){if(!index){const r=await fetch('/places/index.json',{cache:'no-store'});if(!r.ok)throw Error('Places index unavailable');index=(await r.json()).places;}return index;},
  async enter(id,{spawnIndex=0,at=null}={}){
   if(busy)return false;if(!/^[a-z0-9-]{3,48}$/.test(id))throw Error('Bad place id');busy=true;let root=null,entered=false;
   try{
    const res=await fetch('/places/'+id+'.json',{cache:'no-store'});if(!res.ok)throw Error('Place data unavailable');const place=validatePlace(await res.json());
    if(!elevation){
     const response=await fetch('/assets/elevation.json');
     if(!response.ok)throw Error('Elevation data unavailable');
     elevation=await response.json();
    }
    const terrain=createTerrain(place,elevation);
    materials??=await loadMaterialSet(MATERIALS);root=buildPlaceWorld(place,materials,{terrain});
    const colliders=buildColliders(place),spawns=pickSpawns(place,{count:10,colliders:colliders.boxes});if(!spawns.length)throw Error('No clear road spawn in this place');
    try{env??=await loadEnvironment(renderer,SKY);}catch(err){console.warn('HDRI sky unavailable, continuing without reflections',err);}
    const life=createPlaceLife(place,colliders.boxes,terrain);
    const saved=state?.saved??{fog:scene.fog,environment:scene.environment,far:camera.far,obstacles:[...obstacles],hidden:[]};
    if(state){scene.remove(state.root);state.root.userData.dispose();}
    else{for(const o of [...scene.children]){if(!o.isLight&&!keep.has(o)&&o.visible){o.visible=false;saved.hidden.push(o);}}}
    scene.add(root,pedestrians.group);pedestrians.group.visible=false;if(env)scene.environment=env;scene.fog=new T.FogExp2(scene.fog?.color?.getHex?.()??0xbdb9ad,.0042);camera.far=800;camera.updateProjectionMatrix();
    obstacles.length=0;obstacles.push(...colliders.boxes);
    const sp=at?.(place,colliders.boxes)||spawns[Math.min(Math.max(0,spawnIndex),spawns.length-1)];
    state={place,root,spawns,saved,colliders,terrain,life,summary:placeSummary(place,colliders)+(terrain?' · terrain relief '+Math.round(terrain.max-terrain.min)+' m':''),tf:null,spawn:sp};entered=true;
    await respawn({x:sp.x,z:sp.z,heading:sp.heading},PLACE_GROUND);root.userData.setNight(getClock());return true;
   }catch(err){
    if(entered){await api.exit().catch(()=>{});}else if(root){root.userData.dispose();}
    throw err;
   }finally{busy=false;}
  },
  async respawnAt(i){if(!state||busy)return false;busy=true;try{const sp=state.spawns[((i%state.spawns.length)+state.spawns.length)%state.spawns.length];state.spawn=sp;await respawn({x:sp.x,z:sp.z,heading:sp.heading},PLACE_GROUND);return true;}finally{busy=false;}},
  async exit(){
   if(!state)return false;const {saved,root}=state;state=null;scene.remove(root,pedestrians.group);root.userData.dispose();
   for(const o of saved.hidden)o.visible=true;scene.fog=saved.fog;scene.environment=saved.environment;camera.far=saved.far;camera.updateProjectionMatrix();
   obstacles.length=0;obstacles.push(...saved.obstacles);await respawn(STREET_SPAWN,STREET_GROUND);return true;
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
  drawMap(ctx,p,heading){if(!state)return false;const c=ctx.canvas;state.tf??=mapTransform(state.place,c.width,c.height);drawPlaceMap(ctx,state.place,state.tf,{x:p.x,z:p.z,heading,actors:state.frame?[...state.frame.vehicles,...state.frame.people]:[]});return true;}
 };
 return api;
}
