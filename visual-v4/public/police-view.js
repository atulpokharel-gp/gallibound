import {groundUnder} from './traffic-ground.js';
import * as T from '/vendor/three.module.js';
import {SPEED_LIMIT} from './police.js';

function placard(text,background,foreground,w,h){
 const canvas=document.createElement('canvas');canvas.width=512;canvas.height=128;
 const ctx=canvas.getContext('2d');
 ctx.fillStyle=background;ctx.fillRect(0,0,512,128);
 ctx.strokeStyle=ctx.fillStyle=foreground;ctx.lineWidth=5;ctx.strokeRect(6,6,500,116);
 ctx.font='900 78px system-ui';ctx.textAlign='center';ctx.fillText(text,256,92,470);
 const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
 return new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,side:T.DoubleSide}));
}
const cube=new T.BoxGeometry(1,1,1),wheel=new T.CylinderGeometry(.34,.34,.21,16);
function part(group,material,x,y,z,w,h,d){
 const mesh=new T.Mesh(cube,material);
 mesh.scale.set(w,h,d);mesh.position.set(x,y,z);group.add(mesh);return mesh;
}
function cruiser(){
 const car=new T.Group();
 const paint=color=>new T.MeshStandardMaterial({color,roughness:.48,metalness:.25});
 const navy=paint(0x142439),white=paint(0xe9edee),glass=paint(0x243540),rubber=paint(0x15191e);
 const lamp=color=>new T.MeshBasicMaterial({color});
 const red=lamp(0xff263c),blue=lamp(0x208aff),head=lamp(0xfff6d4),tail=lamp(0xed3929);
 part(car,navy,0,.6,0,1.84,.65,4.34);
 part(car,white,0,.8,-.1,1.87,.46,2.36);
 part(car,glass,0,1.14,-.1,1.66,.55,1.84);
 for(const side of [-1,1]){
  const window=part(car,glass,0,1.15,side*.97-.1,1.65,.75,.14);
  window.rotation.x=-side*.72;
  part(car,white,side*.84,1.14,-.15,.06,.56,.12);
  part(car,navy,side*.91,1.08,.78,.24,.13,.18);
  for(const end of [-1,1]){
   const tyre=new T.Mesh(wheel,rubber);
   tyre.rotation.z=Math.PI/2;tyre.position.set(side*.86,.345,end*1.35);car.add(tyre);
   part(car,white,side*.972,.345,end*1.35,.02,.24,.24);
  }
  part(car,head,side*.63,.74,2.18,.45,.16,.045);
  part(car,tail,side*.63,.74,-2.18,.45,.16,.045);
  const decal=placard('POLICE','#e9edee','#13294c',1.38,.34);
  decal.rotation.y=side*Math.PI/2;decal.position.set(side*.942,.805,0);car.add(decal);
 }
 part(car,white,0,1.45,-.1,1.68,.11,1.75);
 part(car,navy,0,1.55,0,1.24,.09,.26);
 part(car,red,-.32,1.66,0,.6,.15,.27);
 part(car,blue,.32,1.66,0,.6,.15,.27);
 const rear=placard('POLICE','#142439','#ffffff',.8,.21);
 rear.rotation.y=Math.PI;rear.position.set(0,.66,-2.19);car.add(rear);
 return {car,red,blue};
}

export function createPoliceView(layer,law,onRecover){
 const $=s=>document.querySelector(s);
 const hud=$('#wanted'),stars=$('#wanted-stars'),notice=$('#wanted-status'),panel=$('#recovery');
 const cars=[],buttons=[...panel.querySelectorAll('button')];
 const signs=['Hospital','Police'].map((text,i)=>{
  const sign=new T.Group(),plate=placard(i?'★ POLICE':'HOSPITAL',i?'#164989':'#992139','white',3.4,.85);
  plate.position.y=3.3;sign.add(plate);
  const back=plate.clone();back.rotation.y=Math.PI;back.position.z=-.01;sign.add(back);
  part(sign,new T.MeshLambertMaterial({color:0x485464}),0,1.5,0,.085,3,.085);
  layer.add(sign);return sign;
 });
 panel.oncancel=e=>e.preventDefault();
 buttons.forEach((button,i)=>button.onclick=async()=>{
  buttons.forEach(b=>b.disabled=true);
  try{
   await onRecover(i);law.recover();hud.hidden=true;
   for(const unit of cars)unit.car.visible=false;
   panel.close();
  }catch(err){
   console.error('Recovery failed',err);
   $('#recovery-info').textContent='Could not restart here. Choose a location to retry.';
  }finally{buttons.forEach(b=>b.disabled=false);}
 });
 let district,lastText='';
 function update(place,terrain,now,speed,foot){
  if(district!==place){
   district=place;
   signs.forEach((sign,i)=>{
    const site=place.services[i],h=site.heading;
    const x=site.x+Math.cos(h)*3.7,z=site.z-Math.sin(h)*3.7;
    sign.position.set(x,terrain?.height(x,z)??0,z);sign.rotation.y=h;
   });
  }
  const state=law.snapshot(),{level,reason,health,held,nearest,clearTime}=state;
  const speeding=!foot&&speed>SPEED_LIMIT+1;
  $('#speed-limit').classList.toggle('over',speeding);
  hud.hidden=!level;
  if(level){
   const message=held>0?'Arrest in '+Math.ceil(3-held)+' s · drive away':
    clearTime>1?'Losing police · '+Math.ceil(12-clearTime)+' s':
    nearest==null?'Patrol dispatched':'Police · '+Math.round(nearest)+' m';
   const text=message+level+reason;
   if(lastText!==text){
    lastText=text;stars.textContent='★'.repeat(level)+'☆'.repeat(5);
    stars.setAttribute('aria-label','Wanted level '+level+' of 5');
    $('#wanted-reason').textContent=reason;notice.textContent=message;
   }
   $('#player-health').value=health;
   $('#player-condition').hidden=level<3&&health===100;
  }
  while(cars.length<law.units.length){
   const u=cruiser();cars.push(u);layer.add(u.car);
  }
  cars.forEach(({car,red,blue},i)=>{
   const unit=law.units[i];car.visible=!!unit;if(!unit)return;
   const {x,z,heading}=unit;
   car.position.set(x,(terrain?.height(x,z)??0)+.04+groundUnder({x,z,heading,length:4.35,width:1.85}).dip,z); // into the potholes with everyone else
   if(terrain)car.quaternion.copy(terrain.rotation(x,z,heading));else car.rotation.set(0,heading,0);
   const pulse=Math.sin(now*.012+i)>0;
   red.color.setHex(pulse?0xff3748:0x771522);blue.color.setHex(pulse?0x163068:0x3d9eff);
  });
  $('#scene').dataset.pursuit=JSON.stringify(state);
 }
 function finish(){
  if(panel.open)return;
  $('#scene').dataset.pursuit=JSON.stringify(law.snapshot());
  const {level,outcome,reason}=law.snapshot();
  $('#recovery-heading').textContent=outcome==='defeated'?'Incapacitated':'Under arrest';
  $('#recovery-info').textContent=reason+' · Wanted level '+level+'. Choose where to resume with full health and a repaired vehicle.';
  panel.showModal();
 }
 return {update,finish};
}

