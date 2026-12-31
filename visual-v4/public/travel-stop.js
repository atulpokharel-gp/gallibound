// A single marker is reused as districts load. Only the current map's road stop is visible.
import * as T from '/vendor/three.module.js';
import {createRoadGate} from './road-gate.js';
import {travelStopSite,stopStatus,distanceKm} from './world-graph.js';

function roadSign(){
 const canvas=document.createElement('canvas');
 canvas.width=768;canvas.height=192;
 const g=canvas.getContext('2d');
 g.beginPath();g.roundRect(7,7,754,151,22);
 g.fillStyle='#093832';g.fill();g.strokeStyle='#71ffda';g.lineWidth=7;g.stroke();
 g.fillStyle='#9affdf';g.beginPath();g.moveTo(346,158);g.lineTo(422,158);g.lineTo(384,191);g.fill();
 g.strokeStyle='#a3ffe4';g.lineWidth=11;g.lineCap='round';
 g.beginPath();g.moveTo(52,121);g.lineTo(78,44);g.moveTo(164,121);g.lineTo(138,44);
 g.moveTo(108,47);g.lineTo(108,64);g.moveTo(108,94);g.lineTo(108,118);g.stroke();
 g.font='bold 74px Arial';g.fillStyle='#fff7d9';g.fillText('TRAVEL STOP',201,109,518);
 const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
 const sign=new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthWrite:false,toneMapped:false}));
 sign.scale.set(6.4,1.6,1);sign.position.y=5.3;
 return sign;
}

function marker(){
 const group=new T.Group();
 const sign=roadSign();group.add(sign);
 const mat=new T.MeshBasicMaterial({color:0x57ffcc,transparent:true,opacity:.87,
  depthWrite:false,side:T.DoubleSide,toneMapped:false});
 const ring=new T.Mesh(new T.RingGeometry(3.85,4.12,64),mat);
 ring.rotation.x=-Math.PI/2;ring.position.y=.1;group.add(ring);
 // Keep the ring on steep roads rather than letting the hill slice through it.
 const coords=ring.geometry.attributes.position;
 const glow=new T.Mesh(new T.CylinderGeometry(4.12,4.12,.65,64,1,true),mat.clone());
 glow.material.opacity=.13;glow.position.y=.38;group.add(glow);
 return {group,sign,move(site,terrain){
  const y=terrain?.height(site.x,site.z)??0;
  group.position.set(site.x,y,site.z);
  for(let i=0;i<coords.count;i++){
   const ground=terrain?.height(site.x+coords.getX(i),site.z-coords.getY(i))??0;
   coords.setZ(i,ground-y);
  }
  coords.needsUpdate=true;
  const wall=glow.geometry.attributes.position;
  for(let i=0;i<wall.count;i++){
   const ground=terrain?.height(site.x+wall.getX(i),site.z+wall.getZ(i))??0;
   wall.setY(i,(i<wall.count/2 ? .325 : -.325)+ground-y);
  }
  wall.needsUpdate=true;
 }};
}

export function createTravelStop({scene,graph,depart,park,focusGame}){
 const guide=document.querySelector('#stop-guide'),panel=document.querySelector('#stop-picker');
 const label=guide.querySelector('span'),view=marker();
 scene.add(view.group);
 const setGate=createRoadGate(scene,graph);
 let gates=[],site,place,ready=false,origin,previous;
 function setMap(pm,from){
  place=pm?.place;
  const id=place?.id??'street';
  if(id!==origin){previous=from===origin?from:null;origin=id;}
  gates=setGate(place,pm?.terrain);
  site=travelStopSite(place,pm?.spawns);
  view.move(site,pm?.terrain);
  ready=false;guide.hidden=true;
  if(panel.open)panel.close();
 }
 function update(snap,enabled){
  if(!enabled||!site||!snap){
   guide.hidden=true;ready=false;
   if(panel.open)panel.close();
   return;
  }
  const state=stopStatus(site,snap.position,snap.speedMps);
  ready=state.ready;
  // Fade the billboard before the chase camera moves underneath it.
  view.sign.material.opacity=T.MathUtils.smoothstep(state.distance,6,15);
  view.sign.visible=view.sign.material.opacity>0;
  if(panel.open&&!state.near)panel.close();
  if(guide.hidden!==panel.open)guide.hidden=panel.open;
  if(guide.disabled===ready)guide.disabled=!ready;
  const q=snap.rotation,fx=2*(q.x*q.z+q.w*q.y),fz=1-2*(q.x*q.x+q.y*q.y);
  let target=null,nearest=Infinity;
  for(const gate of gates){
   const x=gate.x-snap.position.x,z=gate.z-snap.position.z;
   const distance=Math.hypot(x,z);
   const facing=gate.dx*fx+gate.dz*fz>.2&&x*fx+z*fz>0;
   gate.paint.visible=facing;
   if(!facing||distance>=nearest)continue;
   if(Math.abs(x*gate.dz-z*gate.dx)>12)continue;
   nearest=distance;target=gate;
  }
  const startHint=!place&&Math.abs(snap.position.x)<8&&snap.position.z>=-28&&snap.position.z<0&&fz>.5;
  const guideGate=startHint||target&&!ready&&(nearest<state.distance||state.distance>6&&place&&nearest<110);
  guide.classList.toggle('to-gate',!!guideGate);
  const text=startHint?'↑ Pipal Danda   ·   ↓ Dhangadhi':guideGate?target.label+' gate · '+Math.round(nearest)+' m':ready?'Choose destination':state.near?'Brake to travel':'Travel stop · '+Math.round(state.distance)+' m';
  if(label.textContent!==text)label.textContent=text;
 }
 function choose(){
  if(!ready||panel.open||guide.hidden)return;
  park();
  const from=graph.byId.get(origin);
  panel.querySelector('h2').textContent=from.name;
  const routes=panel.querySelector('#stop-routes'),other=panel.querySelector('select');
  routes.replaceChildren();other.replaceChildren(new Option('Other destinations…',''));
  const connected=new Set(graph.edges(origin).map(e=>e.to));
  if(previous)connected.add(previous);
  function go(id){
   if(!panel.open||!ready||id===origin||!graph.byId.has(id))return;
   panel.close();ready=false;guide.hidden=true;depart(id);
  }
  function route(id){
   const destination=graph.byId.get(id),km=distanceKm(from,destination);
   const button=document.createElement('button'),distance=document.createElement('small');
   button.type='button';button.textContent=(id===previous?'Back to ':graph.edges(origin).some(e=>e.to===id&&e.gate)?'Gate · ':'')+destination.name;
   distance.textContent=(km<1?'<1':Math.round(km))+' km';
   button.append(distance);button.onclick=()=>go(id);routes.append(button);
  }
  if(previous)route(previous);
  for(const id of connected)if(id!==previous)route(id);
  for(const node of graph.nodes){
   if(node.id!==origin&&!connected.has(node.id))other.add(new Option(node.name+' · '+node.country,node.id));
  }
  const confirm=panel.querySelector('#stop-go');
  confirm.disabled=true;other.onchange=()=>{confirm.disabled=!other.value;};
  confirm.onclick=()=>go(other.value);
  panel.showModal();
 }
 panel.querySelector('#stop-close').onclick=()=>panel.close();
 panel.addEventListener('close',focusGame);
 guide.onclick=choose;
 // Do not let the arch behind a car cover the chase camera at spawn or on approach.
 function checkView(camera,player){
  for(const g of gates){
   const depth=p=>(p.x-g.x)*g.dx+(p.z-g.z)*g.dz;
   const eye=depth(camera),car=depth(player);
   const across=Math.abs((camera.x-g.x)*g.dz-(camera.z-g.z)*g.dx);
   g.portal.visible=across>g.width||Math.abs(eye)>2.2&&eye*car>0;
  }
 }
 return {setMap,update,choose,checkView,get site(){return site;},get open(){return panel.open;},get ready(){return ready;}};
}
