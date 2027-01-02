// The driver's switches and what they work: handbrake, indicators, headlights, wipers, horn, manual gears and
// the ABS / traction control toggles. The switch logic at the top is pure (node:test runs it); the rest draws
// the lamps on the car, sounds the horns, tells the physics what the road is made of and settles local traffic
// onto the road relief. drive.js creates one and calls input(), frame() and traffic().
import {roadGround} from './road-relief.js';
import {buildSurface} from './road-surface.js';
import {groundUnder,settle} from './traffic-ground.js';

// None of these is used by drive.js or walking.js while driving (W A S D arrows Space J L I K C R F E P H M T
// and Escape are; X Z G B Q V N and the digits belong to walking).
export const AID_KEYS=Object.freeze({ShiftLeft:'handbrake',ShiftRight:'handbrake',Comma:'left',Period:'right',Slash:'hazard',
 KeyO:'lights',KeyU:'wipers',KeyY:'horn',BracketLeft:'down',BracketRight:'up',Quote:'manual',Minus:'abs',Equal:'tc'});
export const AID_HELP=Object.freeze([['Shift','Handbrake (hold)'],[', .','Indicate left / right'],['/','Hazard lights'],['O','Headlights: auto, on, off'],
 ['U','Wipers: auto, on, off'],['Y','Horn (hold)'],["'",'Manual / automatic gearbox'],['[ ]','Gear down / up (manual)'],['-','ABS on / off'],['=','Traction control on / off']]);
const cycle=['auto','on','off'],BLINK=1/1.5;
export function createSwitches(){
 return {handbrake:false,horn:false,indicator:0,hazard:false,lights:'auto',wipers:'auto',manual:false,abs:true,tc:true,shift:0,blink:0,turned:false,sweep:0};
}
// A key going down (or up: only the held ones care). Returns a line to tell the driver, or ''.
export function pressSwitch(sw,action,down=true,{electric=false}={}){
 if(action==='handbrake'){sw.handbrake=down;return '';}
 if(action==='horn'){sw.horn=down;return '';}
 if(!down)return '';
 switch(action){
  case 'left':case 'right':{const side=action==='left'?-1:1;sw.indicator=sw.indicator===side?0:side;sw.turned=false;sw.blink=0;return sw.indicator?'Indicating '+action:'Indicator off';}
  case 'hazard':sw.hazard=!sw.hazard;sw.blink=0;return 'Hazard lights '+(sw.hazard?'on':'off');
  case 'lights':sw.lights=cycle[(cycle.indexOf(sw.lights)+1)%3];return 'Headlights: '+sw.lights;
  case 'wipers':sw.wipers=cycle[(cycle.indexOf(sw.wipers)+1)%3];return 'Wipers: '+sw.wipers;
  case 'manual':if(electric)return 'One gear: nothing to change';sw.manual=!sw.manual;return sw.manual?'Manual gears: [ down, ] up':'Automatic gearbox';
  case 'up':case 'down':if(!sw.manual)return "Automatic: press ' for manual gears";sw.shift=action==='up'?1:-1;return '';
  case 'abs':sw.abs=!sw.abs;return 'ABS '+(sw.abs?'on':'off: the wheels can lock');
  case 'tc':sw.tc=!sw.tc;return 'Traction control '+(sw.tc?'on':'off: the wheels can spin');
 }
 return '';
}
// steer: -1..1 as the physics takes it (+ is left). The indicator cancels itself once the wheel has been turned
// that way and brought back, as a stalk does. rain: 0..1.
export function stepSwitches(sw,dt,{steer=0,rain=0}={}){
 sw.blink=(sw.blink+dt)%BLINK;
 if(sw.indicator){
  const into=-steer*sw.indicator; // indicator -1 is left, steering +1 is left
  if(into>.35)sw.turned=true;else if(sw.turned&&into<.08){sw.indicator=0;sw.turned=false;}
 }
 const wiping=sw.wipers==='on'||(sw.wipers==='auto'&&rain>.03);
 // A stroke under way is finished before the blades park.
 const rate=dt*(rain>.45?1.7:1.1);
 if(wiping)sw.sweep+=rate;else if(sw.sweep>0)sw.sweep=Math.floor(sw.sweep+rate)>Math.floor(sw.sweep)?0:sw.sweep+rate;
 return sw;
}
export const lit=sw=>sw.blink<BLINK/2;
export const indicating=(sw,side)=>(sw.hazard||sw.indicator===side)&&lit(sw);
// The level the lamps burn at, given what the auto sensor (the street's own night level, 0..1) says.
export const lampLevel=(sw,night)=>sw.lights==='on'?Math.max(night,.85):sw.lights==='off'?0:night;
// Wiper angle from its parked position, 0..1.
export const wiperAngle=sw=>sw.sweep>0?.5-.5*Math.cos(sw.sweep*2*Math.PI):0;
export function readout(sw,snap,night=0){
 const e=snap.engine??{},h=snap.handling??{};
 return {left:indicating(sw,-1),right:indicating(sw,1),hazard:sw.hazard,lights:lampLevel(sw,night)>.05,lightMode:sw.lights,wiperMode:sw.wipers,wiper:wiperAngle(sw),
  handbrake:!!h.handbrake,abs:!!h.abs,tc:!!h.tc,absOff:!sw.abs,tcOff:!sw.tc,manual:!!e.manual,brake:(h.brakePressure??0)>.05,reverse:e.gear<0,fuel:e.fuel?.level??1,empty:!!e.fuel?.empty,unit:e.fuel?.unit??'L'};
}
// How far a horn carries.
export const HORN={range:70};

export function createDriverAids({T,scene,audio,say=()=>{},active=()=>true,state,quarter=null,particles=()=>null}){
 const sw=createSwitches();let night=0,world=null,surface=null,rain=0;
 const isText=t=>{const tag=String(t?.tagName??'').toUpperCase();return !!t?.isContentEditable||tag==='TEXTAREA'||tag==='SELECT'||tag==='INPUT';};
 addEventListener('keydown',e=>{
  const action=AID_KEYS[e.code];if(!action||e.ctrlKey||e.metaKey||e.altKey||isText(e.target)||!active())return;
  e.preventDefault();if(e.repeat)return;
  const line=pressSwitch(sw,action,true,{electric:!!state().snap?.engine?.singleSpeed});if(line)say(line);
 });
 addEventListener('keyup',e=>{const action=AID_KEYS[e.code];if(action)pressSwitch(sw,action,false);});
 addEventListener('blur',()=>{sw.handbrake=false;sw.horn=false;});

 // ---- Lamps on the driven car: four indicators and two reversing lamps, placed from its dimensions. ----
 const lamps=new T.Group(),amber=new T.MeshBasicMaterial({color:0xffa21a,toneMapped:false}),white=new T.MeshBasicMaterial({color:0xf4f6ff,toneMapped:false});
 const box=new T.BoxGeometry(1,1,1),corner=[[-1,1],[1,1],[-1,-1],[1,-1]].map(([sx,sz])=>{const m=new T.Mesh(box,amber);m.userData={sx,sz};lamps.add(m);return m;});
 const backing=[-1,1].map(sx=>{const m=new T.Mesh(box,white);m.userData={sx};lamps.add(m);return m;});
 lamps.visible=false;scene.add(lamps);let shaped='';
 function shape(d,preset){
  if(shaped===preset)return;shaped=preset;
  const bike=d.wheelCount===2,x=bike?.17:d.width/2-.17,z=d.length/2-.02,y=.74-d.restY+(d.wheelCount===3?.12:0);
  for(const m of corner){m.position.set(-m.userData.sx*x,y,m.userData.sz*z);m.scale.set(bike?.07:.16,.07,.05);}
  for(const m of backing){m.position.set(m.userData.sx*(bike?0:x-.24),y-.1,-z);m.scale.set(.12,.06,.05);m.visible=!bike||m.userData.sx<0;}
 }

 // ---- Horns: two reeds a third apart through the game's own sound bus; nothing recorded. ----
 let own=null;const voices=new Map();
 function tone(gainTo,f=[392,494]){
  const c=audio.context;if(!c||!audio.enabled||!audio.bus)return null;
  const g=c.createGain(),lp=c.createBiquadFilter();lp.type='lowpass';lp.frequency.value=2100;g.gain.value=0;lp.connect(g);g.connect(audio.bus);
  const osc=f.map(hz=>{const o=c.createOscillator();o.type='sawtooth';o.frequency.value=hz;o.connect(lp);o.start();return o;});
  g.gain.linearRampToValueAtTime(gainTo,c.currentTime+.025);
  return {stop(after=0){const t=c.currentTime+after;g.gain.setValueAtTime(gainTo,t);g.gain.linearRampToValueAtTime(0,t+.06);for(const o of osc)o.stop(t+.09);}};
 }
 const pitch={motorcycle:[587,740],rickshaw:[523,659],tempo:[466,587],bus:[277,349],van:[330,415]};
 let heard=0;
 function honks(list,at){
  for(const v of list){
   if(!v.honk||voices.get(v.id)===v.honk)continue;voices.set(v.id,v.honk);
   const d=Math.hypot(v.x-at.x,v.z-at.z);if(d>HORN.range)continue;
   heard++;tone(.16*Math.pow(1-d/HORN.range,1.6),pitch[v.type]??[415,523])?.stop(v.type==='bus'?.55:.3);
  }
  if(voices.size>64)for(const id of voices.keys())if(!list.some(v=>v.id===id))voices.delete(id);
 }

 // ---- Heads-up line under the speed dial. ----
 const hud=document.createElement('div');hud.id='driver-aids';hud.setAttribute('aria-live','off');
 hud.style.cssText='position:fixed;left:50%;bottom:10px;transform:translateX(-50%);z-index:6;display:flex;gap:10px;align-items:center;padding:4px 12px;border-radius:14px;background:rgba(10,16,22,.62);color:#e8f1f5;font:600 12px/1.5 "Segoe UI",system-ui,sans-serif;letter-spacing:.03em;pointer-events:none;white-space:nowrap';
 const part=(id)=>{const s=document.createElement('span');s.dataset.aid=id;hud.appendChild(s);return s;};
 const el={left:part('left'),gear:part('gear'),rpm:part('rpm'),fuel:part('fuel'),aids:part('aids'),lights:part('lights'),right:part('right')};
 hud.title=AID_HELP.map(([k,v])=>k+'  '+v).join('\n');document.body.appendChild(hud);let shown='',told=0;
 // A phone has no room for the whole line beside the map and the dial: keep gear, fuel and the aids.
 const fit=()=>{const narrow=innerWidth<560;el.rpm.hidden=el.lights.hidden=narrow;hud.style.bottom='2px';hud.style.left=narrow?'50%':'max(190px,min(50%,100vw - 676px))';hud.style.fontSize=narrow?'10px':'12px';hud.style.gap=narrow?'6px':'10px';hud.style.padding=narrow?'1px 8px':'2px 12px';};fit();addEventListener('resize',fit);
 const target=document.querySelector('#scene')??document.body;

 const api={switches:sw,keys:AID_KEYS,help:AID_HELP,
  // What the physics step needs from the switches. The gear request is handed over once.
  input(){const shift=sw.shift;sw.shift=0;return {handbrake:sw.handbrake,abs:sw.abs,tc:sw.tc,manual:sw.manual,shift};},
  // The headlamp level for the street's night level, 0..1.
  lamps(level,sensor=true){if(sensor)night=level;return lampLevel(sw,level);},
  // Local traffic and police as they sit on the road relief, with spray where a tyre is in water.
  traffic(list,dt=1/60){
   if(!roadGround.relief&&!roadGround.water)return list;
   const pool=particles()?.pool;
   return list.map(v=>{
    if(v.controlled||!Number.isFinite(v.x)||!Number.isFinite(v.heading))return v;
    const found=groundUnder(v),speed=v.speed??0;
    if(pool&&speed>1.5)for(const w of found.wheels){
     if(w.depth<.004||Math.random()>dt*(14+40*Math.min(1,speed/10)))continue;
     const c=Math.cos(v.heading),s=Math.sin(v.heading),side=Math.sign(w.lx)||(Math.random()<.5?-1:1),k=Math.min(1,speed/12),out=.6+k*2,y=(Number.isFinite(v.groundY)?v.groundY:0)+w.h;
     pool.spawn('spray',w.x,y+.08,w.z,c*side*out-s*speed*.2,1+k*2,-s*side*out-c*speed*.2,y,.7+k*.8,.6+.4*Math.min(1,w.depth/.03));
    }
    return settle(v,roadGround,found);
   });
  },
  // Have a traffic renderer draw what it is given as traffic() settles it.
  settles(view){const draw=view.update;view.update=(frame,viewer)=>draw({...frame,vehicles:api.traffic(frame.vehicles)},viewer);},
  // Once a frame while driving, after the physics step. snap gains .cockpit for the instrument panel.
  frame(dt,snap,{steer=0}={}){
   const S=state();rain=S.weather?.rain??0;
   if(S.trafficView&&!S.trafficView.settled){S.trafficView.settled=true;api.settles(S.trafficView);}
   stepSwitches(sw,dt,{steer,rain});
   // The surface map belongs to the world being driven.
   const id=S.place?S.place.place.id:quarter?'street':'';
   if(id!==world){
    world=id;const roads=S.place?S.place.place.roads:quarter?quarter.roads.map((r,i)=>i?r:{...r,p:[[0,-37],[0,139]]}):[];
    surface=id?buildSurface({roads,half:S.place?S.place.place.half:quarter.half,ground:S.place?'dirt':'paving'}):null;
    roadGround.surface=surface?(x,z)=>surface.at(x,z):null;
   }
   const r=snap.cockpit=readout(sw,snap,night);
   // Lamps.
   const car=S.car;lamps.visible=!!S.driving&&!S.cockpit&&!!car;
   if(lamps.visible){
    shape(snap.dimensions,snap.preset);lamps.position.copy(car.position);lamps.quaternion.copy(car.quaternion);
    for(const m of corner)m.visible=m.userData.sx<0?r.left:r.right;
    for(const m of backing)m.visible=r.reverse&&(snap.dimensions.wheelCount!==2||m.userData.sx<0);
   }
   // Horn.
   if(sw.horn&&S.driving&&!own)own=tone(.2,pitch[snap.preset]??[392,494]);else if((!sw.horn||!S.driving)&&own){own.stop();own=null;}
   if(S.vehicles)honks(S.vehicles,snap.position);
   const e=snap.engine,text=[r.left?'◀':'',(r.reverse?'R':e.singleSpeed?'D':(r.manual?'M':'D')+e.gear),r.handbrake?'(P)':'',Math.round(e.fuel.level*100),r.absOff,r.tcOff,r.abs,r.tc,r.lightMode,r.wiperMode,r.right?'▶':'',Math.round(e.rpm/100)].join('|');
   if(text!==shown){
    shown=text;el.left.textContent=r.left?'◀':'◁';el.right.textContent=r.right?'▶':'▷';el.left.style.color=el.right.style.color='#ffb43a';
    el.left.style.opacity=r.left?1:.25;el.right.style.opacity=r.right?1:.25;
    el.gear.textContent=(r.reverse?'R':e.singleSpeed?'D':(r.manual?'M':'D')+e.gear)+(r.handbrake?' (P)':'');
    el.rpm.textContent=(e.rpm/1000).toFixed(1)+'k';
    el.fuel.textContent=(r.unit==='kWh'?'Charge ':'Fuel ')+Math.round(e.fuel.level*100)+'%';el.fuel.style.color=r.empty?'#ff5a4d':e.fuel.level<.12?'#ffb43a':'';
    el.aids.textContent=(r.absOff?'ABS off':r.abs?'ABS ●':'ABS')+' · '+(r.tcOff?'TC off':r.tc?'TC ●':'TC');el.aids.style.color=r.absOff||r.tcOff?'#ffb43a':r.abs||r.tc?'#7fe3cf':'';
    el.lights.textContent='Lights '+r.lightMode+(r.wiper>0||r.wiperMode==='on'?' · wipers':'');
   }
   hud.hidden=!S.driving||!!S.cockpit; // the instrument panel says it all from the driver's seat
   // What a check (or anyone with the inspector open) can read: the driven car as the physics has it.
   if((told+=dt)>.2){told=0;const q=v=>Math.round(v*100)/100;target.dataset.drive=JSON.stringify({preset:snap.preset,kmh:q(snap.speedMps*3.6),forward:q(snap.forwardSpeedMps),gear:e.gear,rpm:Math.round(e.rpm),torque:Math.round(e.estimatedTorqueNm),manual:e.manual,layout:e.layout,
    fuel:q(e.fuel.amount),fuelLevel:Math.round(e.fuel.level*1000)/1000,unit:e.fuel.unit,brake:q(snap.handling.brakePressure),handbrake:r.handbrake,abs:r.abs,tc:r.tc,hold:!!snap.handling.hold,aids:snap.handling.aids,rearSlip:q(snap.handling.rearSlipRad),
    wheels:snap.wheels.map(w=>({slip:q(w.rollingSlipEstimate),angle:q(w.slipAngleRad),load:Math.round(w.loadN),locked:w.locked,surface:w.surface,contact:w.contact})),x:q(snap.position.x),z:q(snap.position.z),fixedHz:snap.fixedHz,steps:snap.frame.steps,
    switches:{indicator:sw.indicator,hazard:sw.hazard,lights:sw.lights,wipers:sw.wipers,horn:sw.horn,wiper:q(r.wiper),rain:q(rain)},lamps:{left:r.left,right:r.right,reverse:r.reverse,head:r.lights,brake:r.brake},horns:heard,damage:Math.round(snap.damage.condition),
    traffic:S.vehicles?{count:S.vehicles.length,passing:S.vehicles.filter(v=>v.pass).length,offset:q(Math.max(0,...S.vehicles.map(v=>Math.abs(v.offset??0)))),held:[...new Set(S.vehicles.map(v=>v.held).filter(Boolean))]}:null});}
   return r;
  },
  hide(){hud.hidden=true;lamps.visible=false;if(own){own.stop();own=null;}},
  report:()=>({keys:Object.keys(AID_KEYS).length,surface:surface?.share??null,world,horns:heard,switches:{...sw}})};
 return api;
}
