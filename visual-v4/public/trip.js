// Plays a scenario (scenario.js) inside the driving game: the ignition, the evening's clock and sky, the signed
// doorway to the Loom lane, the "what next" tracker, and the save that brings the same evening back after a
// reload. drive.js hands over a small set of closures (`game`); nothing here reaches into the game otherwise.
import {paceAt,skyAt,wetAt,minutesAway,advance,objectives,blankSteps,packTrip,readTrip,headingOf} from '/scenario.js';

const el=(tag,text='',id='')=>{const n=document.createElement(tag);if(text)n.textContent=text;if(id)n.id=id;return n;};
const clockText=m=>{const t=Math.floor(((m%1440)+1440)%1440);return String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');};

// A timber doorway with the shop's board over it, bolts of cloth on a rail and a gold ring to stand on.
// `fixed`: the street already has the doorway built into a house front (place-block.js); then only the ring is added, before that door.
function buildGate(T,def,height,fixed=null){
 const g=new T.Group(),gate=fixed?{x:fixed.x+fixed.nx*.8,z:fixed.z+fixed.nz*.8,face:Math.atan2(fixed.nx,fixed.nz)}:def.gate,y=height(gate.x,gate.z),made=[];
 const keep=o=>{made.push(o);return o;};
 g.name='trip-gate';g.position.set(gate.x,y,gate.z);g.rotation.y=gate.face; // local +z looks at the road
 const ringMat=keep(new T.MeshBasicMaterial({color:0xffc161,transparent:true,opacity:.8,depthWrite:false,side:T.DoubleSide}));
 const ring=new T.Mesh(keep(new T.RingGeometry(.62,.8,40)),ringMat);ring.rotation.x=-Math.PI/2;ring.position.y=.05;ring.renderOrder=2;g.add(ring);
 if(fixed)return {group:g,light(lamps,seconds){ringMat.opacity=.55+.3*Math.sin(seconds*3);},dispose(){g.removeFromParent();for(const o of made)o.dispose();}};
 const wood=keep(new T.MeshStandardMaterial({color:0x4a2c1c,roughness:.78})),box=keep(new T.BoxGeometry(1,1,1));
 const part=(w,h,d,x,py,z,mat=wood)=>{const m=new T.Mesh(box,mat);m.scale.set(w,h,d);m.position.set(x,py,z);m.castShadow=true;g.add(m);return m;};
 part(.2,2.7,.2,-1.35,1.35,-.75);part(.2,2.7,.2,1.35,1.35,-.75);part(3.2,.22,.3,0,2.78,-.75);part(3.5,.1,.5,0,2.94,-.75);
 const canvas=document.createElement('canvas');canvas.width=512;canvas.height=160;const c=canvas.getContext('2d');
 c.fillStyle='#1d2a2b';c.fillRect(0,0,512,160);c.strokeStyle='#e9b45c';c.lineWidth=6;c.strokeRect(7,7,498,146);
 c.textAlign='center';c.fillStyle='#ffd58a';c.font='700 76px Georgia,serif';c.fillText('LOOM',256,84);
 c.fillStyle='#d6e6df';c.font='600 24px system-ui,sans-serif';c.fillText('hats · scarves · hand weaving',256,118);
 c.fillStyle='#9fc4b8';c.font='500 18px system-ui,sans-serif';c.fillText('this lane: Summit · Padma Spa · Pulse',256,143);
 const board=keep(new T.CanvasTexture(canvas));board.colorSpace=T.SRGBColorSpace;board.anisotropy=4;
 const lit=keep(new T.MeshStandardMaterial({map:board,emissiveMap:board,emissive:0xffffff,emissiveIntensity:.25,roughness:.6}));
 const sign=new T.Mesh(keep(new T.PlaneGeometry(2.5,.78)),lit);sign.position.set(0,2.28,-.62);g.add(sign);
 // Bolts of cloth hung from the lintel, either side of the way in.
 [0xaa273f,0xca7e18,0x315395,0x339189,0x922456,0xe1bf79].forEach((color,i)=>{
  const m=keep(new T.MeshStandardMaterial({color,roughness:.92,side:T.DoubleSide})),x=(i<3?-1.18:.62)+(i%3)*.28;
  const cloth=new T.Mesh(box,m);cloth.scale.set(.22,1.15+.12*(i%2),.04);cloth.position.set(x,1.32-.06*(i%2),-.6);cloth.castShadow=true;g.add(cloth);
 });
 const bulb=keep(new T.MeshStandardMaterial({color:0xffe2ad,emissive:0xffc877,emissiveIntensity:.2}));
 for(const x of [-1.05,1.05]){const b=new T.Mesh(keep(new T.SphereGeometry(.07,10,8)),bulb);b.position.set(x,2.74,-.5);g.add(b);}
 return {group:g,
  light(lamps,seconds){lit.emissiveIntensity=.25+lamps*.95;bulb.emissiveIntensity=.2+lamps*3.4;ringMat.opacity=.55+.3*Math.sin(seconds*3);},
  dispose(){g.removeFromParent();for(const o of made)o.dispose();}};
}

export function createTrip(def,game){
 const {T}=game,scene=document.querySelector('#scene');
 let steps=blankSteps(),engine=false,ready=false,resumed=false,inLane=false,laneAt=0,wasOnFoot=false,saved=null,gate=null,gateRoot=null;
 let lastUi=0,lastNag=0,seconds=0,moved=0,lastCar=null,facts={};
 const passed={motorcycle:new Set(),taxi:new Set(),people:new Set(),vendor:new Set()};

 const link=el('link');link.rel='stylesheet';link.href='/trip.css';document.head.append(link);
 const tracker=el('aside','','trip-tracker'),count=el('small'),title=el('strong'),hint=el('span');
 tracker.setAttribute('aria-label',def.title);hint.setAttribute('role','status');tracker.append(count,title,hint);tracker.hidden=true;document.body.append(tracker);
 const prompt=el('button','','trip-prompt');prompt.type='button';prompt.hidden=true;document.body.append(prompt); // also the touch way to press E
 const panel=el('section','','trip-panel'),status=el('small','Not saved yet','trip-status'),saveButton=el('button','Save game','trip-save'),again=el('button','Start this evening again','trip-restart');
 status.setAttribute('role','status');saveButton.type=again.type='button';panel.append(el('strong',def.title),status,saveButton,again);
 document.querySelector('#panel-world')?.prepend(panel);

 const here=()=>game.place()?.active&&game.place().place.id===def.place;
 const profile=()=>game.profile();
 const record=()=>{const p=profile();return p?p.memory.player(p.name):null;};
 const bag=()=>record()?.thamel??null;
 const carAt=()=>{const s=game.snap();return s?{x:s.position.x,z:s.position.z,heading:headingOf(s.rotation),condition:s.damage?.condition??100,speed:s.speedMps??0}:null;};

 function save(reason='Saved'){
  const p=profile(),car=game.exportCar();
  if(!ready||!p||!car||!here())return false;
  const trip=packTrip(def,{minute:game.clock(),day:game.day(),car,steps,at:Date.now()});
  if(!trip)return false;
  p.memory.player(p.name).trip=trip;
  const ok=p.memory.save();
  saved={at:trip.at,ok,minute:trip.minute};
  status.textContent=ok?reason+' at '+clockText(trip.minute)+' · car, money, purchases, errand and the people you met':'This browser refused the save';
  return ok;
 }
 saveButton.onclick=()=>{if(save('Saved'))game.say('Game saved · '+clockText(game.clock()));else if(!here())status.textContent='Saving works in Thamel only.';else status.textContent='Nothing to save yet.';};
 again.onclick=()=>{const p=profile();if(p){delete p.memory.player(p.name).trip;p.memory.save();}ready=false;location.assign(location.pathname+'?scenario='+def.id);};
 addEventListener('pagehide',()=>{if(!inLane)save('Saved on leaving');});

 async function resume(){
  const trip=readTrip(def,record()?.trip);
  if(trip&&here()){
   try{
    await game.placeCar(trip.car);
    game.setClock(trip.minute);game.setDay(trip.day);steps=trip.steps;resumed=true;saved={at:trip.at,ok:true,minute:trip.minute};
    status.textContent='Resumed the save from '+clockText(trip.minute);
    game.say('Resumed · '+def.title+' · '+clockText(trip.minute)+' · your car is where you left it');
   }catch(err){console.warn('Saved trip could not be restored',err);}
  }
  engine=false;lastCar=null;ready=true;
 }

 function ensureGate(){
  const root=here()?game.place().root:null;
  if(root===gateRoot)return;
  gate?.dispose();gate=null;gateRoot=root;
  if(!root)return;
  const terrain=game.place().terrain;
  gate=buildGate(T,def,(x,z)=>terrain?.height(x,z)??0,root.userData.loom);root.add(gate.group);
 }

 function tally(car){
  const pm=game.place();
  for(const v of pm.vehicles)if((v.type==='motorcycle'||v.type==='taxi')&&Math.hypot(v.x-car.x,v.z-car.z)<35)passed[v.type].add(v.id);
  for(const p of pm.people)if(Math.hypot(p.x-car.x,p.z-car.z)<20){passed.people.add(p.id);if(p.profile?.role==='vendor')passed.vendor.add(p.id);}
 }

 function frame(dt,now,onFoot){
  if(!ready)return;
  seconds+=dt;ensureGate();
  const pace=here()?paceAt(def,game.clock()):1;
  if(pace>1)game.addClock(dt*.45*(pace-1)); // the game has already moved the clock on at its ordinary rate
  const active=here(),car=carAt(),g=def.gate,walker=onFoot?game.walking()?.map():null;
  if(onFoot&&!wasOnFoot){engine=false;save('Parked');}
  if(!onFoot&&wasOnFoot)save('Back in the car');
  wasOnFoot=onFoot;
  if(car&&lastCar&&!onFoot)moved+=Math.min(3,Math.hypot(car.x-lastCar.x,car.z-lastCar.z));
  if(!steps.back)moved=0;
  lastCar=car;
  const carToGate=car?Math.hypot(car.x-g.x,car.z-g.z):Infinity,footToGate=walker?Math.hypot(walker.x-g.x,walker.z-g.z):Infinity;
  const inside=!!game.walking()?.street.estate.inside;
  facts={engine,onFoot,inLane,carToGate,footToGate,moved,nearGate:active&&onFoot&&!inside&&footToGate<g.reach};
  if(active){
   steps=advance(steps,facts);
   if(car&&engine&&!onFoot&&car.speed>1)tally(car);
   gate?.light(game.lamps(),seconds);
  }
  if(!onFoot&&!engine&&game.wantsDrive()&&now-lastNag>3500){lastNag=now;game.say('The engine is off. Press E to start it.');}
  if(now-lastUi<200)return;lastUi=now;
  const o=objectives(def,steps,bag(),facts);
  tracker.hidden=!active;
  count.textContent=def.title.toUpperCase()+' · '+Math.min(o.index+1,o.total)+'/'+o.total;
  title.textContent=o.complete?'The evening is yours':o.current.title;
  hint.textContent=o.complete?'Drive, walk or save from the menu (H → World)':o.current.hint;
  const ask=game.busy()||inLane?'':facts.nearGate?'E  ·  Go in to Loom and the lane':!onFoot&&!engine&&car&&car.speed<=.6?'E  ·  Start the engine':'';
  prompt.hidden=!ask;if(ask&&prompt.textContent!==ask)prompt.textContent=ask;
  scene.dataset.trip=JSON.stringify({id:def.id,engine,minute:game.clock(),lamps:game.lamps(),sky:game.sky(),wet:game.wet(),inLane,resumed,saved,steps,
   objective:{index:o.index,total:o.total,id:o.current?.id??'done',title:title.textContent},
   gate:{x:g.x,z:g.z,near:facts.nearGate,foot:Number.isFinite(footToGate)?footToGate:null,car:Number.isFinite(carToGate)?carToGate:null},
   car:car&&{x:car.x,z:car.z,heading:car.heading,condition:car.condition},route:def.route,onward:def.onward,
   passed:Object.fromEntries(Object.entries(passed).map(([k,v])=>[k,v.size]))});
 }

 prompt.onclick=()=>{api.key(wasOnFoot);game.focus();};
 const api={def,frame,save,resume,
  get engineOff(){return ready&&!engine;},
  weather:()=>here()?skyAt(def,game.clock()):null,
  wet:()=>here()?wetAt(def,game.clock()):undefined,
  // E: the ignition from the driver's seat, the doorway on foot. True when the key was used.
  key(onFoot){
   if(!ready)return false;
   if(onFoot){if(!facts.nearGate)return false;game.openLane();return true;}
   const car=carAt();if(!car)return false;
   if(car.speed>.6){game.say('Stop before switching the engine off.');return true;}
   engine=!engine;game.say(engine?'Engine running':'Engine off');return true;
  },
  // The lane pauses the driving world behind it; the clock is caught up when the player comes back out.
  lane(open){
   if(open){inLane=true;laneAt=performance.now();steps=advance(steps,{...facts,inLane:true});return;}
   if(!inLane)return;inLane=false;
   if(here())game.setClock(game.clock()+minutesAway(def,game.clock(),(performance.now()-laneAt)/1000));
   save('Saved on leaving the lane');
  }};
 return api;
}
