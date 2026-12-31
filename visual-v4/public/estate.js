// Doors, rooms and counters: ties economy.js and interiors.js to the on-foot game.
import {createEconomy,VENUES,doorOf,serviceVenue} from './economy.js';
import {canStand} from './walk-state.js';
import {buildRoom,roomWorld,nearestDoor,roomAction,streetDoor} from './interiors.js';
import {createInteriorView} from './interior-view.js';

const el=(tag,text='',cls='')=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
const rupees=n=>'रू'+Math.round(n);

function createCounter(onAct,onClose){
 const link=el('link');link.rel='stylesheet';link.href='/estate.css';document.head.append(link);
 const root=el('section','','estate-counter'),title=el('h2'),lines=el('div','','estate-lines'),list=el('div','','estate-actions'),note=el('p','','estate-note'),foot=el('p','','estate-foot'),close=el('button','Close (Esc)','estate-close');
 root.id='estate-counter';root.hidden=true;root.setAttribute('role','dialog');root.setAttribute('aria-label','Counter');close.type='button';close.onclick=()=>onClose();
 root.append(title,lines,list,note,foot,close);document.body.append(root);
 const prompt=el('div','','estate-prompt');prompt.id='estate-prompt';prompt.hidden=true;document.body.append(prompt);
 const job=el('div','','estate-job');job.id='estate-job';job.hidden=true;document.body.append(job);
 const fade=el('div','','estate-fade');fade.id='estate-fade';document.body.append(fade);
 let key='';
 function render(menu,worth,message=''){
  title.textContent=menu.title+(menu.owned?' · yours':'');
  note.textContent=message;note.hidden=!message;
  foot.textContent='Pocket '+rupees(worth.wallet)+' · savings '+rupees(worth.savings)+' · property '+rupees(worth.property)+(worth.daily?' · earning '+rupees(worth.daily)+' a day':'');
  const next=JSON.stringify([menu.id,menu.lines,menu.actions]);
  if(next===key)return;key=next;
  lines.replaceChildren(...menu.lines.map(t=>el('p',t)));
  list.replaceChildren(...menu.actions.map((a,i)=>{
   const b=el('button',(i<9?(i+1)+'  ':'')+a.label+(a.disabled?' — '+a.why:''));
   b.type='button';b.disabled=a.disabled;b.dataset.action=a.id;b.onclick=()=>onAct(a.id);return b;
  }));
 }
 return {root,render,
  open(){key='';root.hidden=false;},close(){root.hidden=true;},get isOpen(){return !root.hidden;},
  action(index){return list.children[index]?.disabled===false?list.children[index].dataset.action:null;},
  prompt(text){if(prompt.textContent!==text)prompt.textContent=text;prompt.hidden=!text;},
  job(text){if(job.textContent!==text)job.textContent=text;job.hidden=!text;},
  fade(){fade.classList.remove('on');void fade.offsetWidth;fade.classList.add('on');}};
}

export function createEstate({T,scene,layer=scene,memory,getName,player,world,heal,hp,emit,wear,rig=null,daylight=()=>1,busy=()=>false,talker=()=>Infinity,now=()=>Date.now()}){
 const economy=createEconomy({memory,getName,now}),view=createInteriorView(T,scene,layer,rig),built=new Map(VENUES.map(v=>[v.id,buildRoom(v)]));
 // The doors in reach right now: the ten on Asan street, or the mapped places of the district you are in.
 let venues=VENUES,placeId='street',poiTable=null,placeSerial=0;
 const roomOf=v=>{if(!built.has(v.id))built.set(v.id,buildRoom(v));return built.get(v.id);};
 async function setPlace(id,district){
  if(id===placeId&&(id==='street'||venues.length))return;
  const serial=++placeSerial;placeId=id;
  for(const key of [...built.keys()])if(key.startsWith('poi:'))built.delete(key);
  view.clearMarkers();economy.register([]);venues=id==='street'?VENUES:[];
  if(id==='street'||!district)return;
  try{poiTable??=await fetch('/places/pois.json').then(r=>r.ok?r.json():{pois:{}});}catch{poiTable={pois:{}};}
  if(serial!==placeSerial)return;
  const list=[];
  for(const poi of poiTable.pois?.[id]??[]){
   const spot=streetDoor(poi.x,poi.z,district.streets,(x,z)=>canStand(x,z,district.nearby({x,z}),null,district.limits));
   if(!spot||list.some(v=>Math.hypot(v.door.x-spot.x,v.door.z-spot.z)<3))continue;
   const ground=district.height(spot.x,spot.z),venue=serviceVenue(id,poi,spot,ground-60);
   list.push(venue);view.addMarker(venue,spot,ground);
  }
  venues=list;economy.register(list);
 }
 let inside=null,outside=null,message='',settleAt=0,nearId=null,signedFor='';
 const counter=createCounter(act,()=>counter.close());
 for(const v of VENUES)view.addSign(v,doorOf(v),false);
 const room=()=>inside?built.get(inside):null;
 function syncSigns(){const name=getName();view.signs.visible=placeId==='street';if(name===signedFor&&!syncSigns.dirty)return;signedFor=name;syncSigns.dirty=false;for(const v of VENUES)view.setOwned(v.id,!!economy.owned(v.id));}
 function render(){if(counter.isOpen&&inside)counter.render(economy.menu(inside,{hp:hp()}),economy.worth(),message);}
 function apply(result){
  if(!result)return;
  message=result.text??'';
  if(result.heal)heal(result.heal);
  if(result.wear)wear(result.wear);
  if(result.event)emit({type:'estate',event:result.event,venue:inside,text:result.text,amount:result.amount??0});
  syncSigns.dirty=true;render();
 }
 function act(id){if(!inside)return;apply(economy.act(inside,id,{hp:hp()}));}
 function enter(venue){
  const b=roomOf(venue);
  outside={x:player.x,z:player.z,heading:player.heading};
  view.show(b,true);world.set(roomWorld(b));
  Object.assign(player,{x:b.entry.x,z:b.entry.z,heading:b.entry.heading,speed:0});
  inside=venue.id;message='';counter.fade();
  emit({type:'estate',event:'entered',venue:venue.id,text:venue.name});
  apply(economy.arrive(venue.id));
 }
 function leave(){
  if(!inside)return false;
  const b=built.get(inside),d=doorOf(b.venue),street=!b.venue.mapped;
  counter.close();view.show(b,false);world.restore();
  Object.assign(player,street?{x:d.x-b.venue.side*.35,z:d.z,heading:b.venue.side>0?-Math.PI/2:Math.PI/2,speed:0}:{x:outside.x,z:outside.z,heading:outside.heading+Math.PI,speed:0});
  emit({type:'estate',event:'left',venue:inside,text:b.venue.name});
  inside=null;outside=null;counter.fade();return true;
 }
 // E. Returns true when it did something, so the key does not also start a conversation.
 function use(){
  if(busy())return false;
  if(counter.isOpen){counter.close();return true;}
  if(inside){
   const what=roomAction(room(),player.x,player.z);
   if(what==='exit')return leave();
   if(what==='use'){message='';counter.open();render();return true;}
   return false;
  }
  // Someone standing closer than the door gets the E: you were talking to them.
  if(world.outdoors()){const near=nearestDoor(player.x,player.z,venues);if(near&&near.dist<=talker()){enter(near.venue);return true;}}
  return false;
 }
 function key(e){
  if(!counter.isOpen)return false;
  if(e.code==='Escape'){counter.close();return true;}
  const n=/^(Digit|Numpad)([1-9])$/.exec(e.code);
  if(n){const id=counter.action(Number(n[2])-1);if(id)act(id);return true;}
  return false;
 }
 function step(dt,stamp){
  syncSigns();
  const done=economy.tick(dt,inside);
  if(done){apply(done);emit({type:'notice',text:done.text});}
  if(stamp>settleAt){settleAt=stamp+4000;for(const r of economy.settle())emit({type:'notice',text:r.text});}
  let prompt='';
  if(inside){
   const b=room(),what=roomAction(b,player.x,player.z);
   if(counter.isOpen&&what!=='use')counter.close();
   prompt=counter.isOpen?'':what==='use'?'E — '+b.use.label.toLowerCase():what==='exit'?'E — back to the street':b.venue.name;
   view.room(b).userData.spot.material.opacity=.55+.3*Math.sin(stamp/300);view.tick(b,dt,daylight());
   render();nearId=null;
  }else if(world.outdoors()){
   const near=nearestDoor(player.x,player.z,venues);nearId=near?.venue.id??null;
   if(near&&!busy()&&near.dist<=talker())prompt='E — enter '+near.venue.name+(economy.owned(near.venue.id)?' (yours)':'');
  }else nearId=null;
  view.pulse(stamp,nearId);counter.prompt(prompt);
  const job=economy.objective();counter.job(job?job.title+': '+job.text:'');
 }
 function reset(){if(inside)leave();counter.close();counter.prompt('');counter.job('');}
 function hide(){counter.close();counter.prompt('');counter.job('');}
 return {economy,setPlace,use,key,step,leave,reset,hide,get inside(){return inside;},get open(){return counter.isOpen;},get wear(){return economy.wear;},
  snapshot(){const w=economy.worth(),s=economy.shift;return {inside,open:counter.isOpen,near:nearId,worth:w,shift:s?{...s}:null,wear:economy.wear,
   menu:inside?economy.menu(inside,{hp:hp()}).actions.map(a=>({id:a.id,disabled:a.disabled})):null,use:inside?{x:room().use.x,z:room().use.z}:null,exit:inside?{x:room().exit.x,z:room().exit.z}:null,
   place:placeId,doors:venues.map(v=>({id:v.id,name:v.name,kind:v.kind,...doorOf(v)}))};}};
}
