// On-foot street brawls. Pure rules: no DOM, no rendering, injectable randomness.
// The walking mode owns positions; this module decides who swings, who lands and who backs down.
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));

export const FIGHT=Object.freeze({
 sprint:2.6,sprintCost:30,sprintFloor:12,
 dodgeCost:18,dodgeTime:.38,dodgeCooldown:.9,dodgeSpeed:4.2,
 reach:1.55,arc:1.2,
 punchCooldown:.42,heavyCooldown:.95,punchCost:11,heavyCost:27,
 light:[8,13],heavy:[17,25],
 blockCut:.72,blockDrain:10,staminaRegen:16,blockRegen:6,
 hpRegen:2,regenDelay:6,
 windup:.38,foeCooldown:[.85,1.5],
 calmAfter:6,escapeRange:17,giveUp:10,downTime:7,fleeTime:8,
 taunt:34,angerDecay:3
});

// style: brawler squares up, law fights and calls it in, runner backs off and shouts.
// nerve: share of health at which a character gives up instead of fighting to the floor.
const temper=(hp,power,speed,nerve,style,fuse=1)=>Object.freeze({hp,power,speed,nerve,style,fuse});
export const TEMPERS=Object.freeze({
 thug:temper(130,13,1.55,0,'brawler',1.7),
 police:temper(120,12,1.6,.2,'law',1.1),
 guard:temper(115,11,1.45,.25,'law',1.2),
 thief:temper(70,8,1.9,.55,'runner',1),
 commuter:temper(80,8,1.4,.4,'brawler',1.5),
 driver:temper(90,9,1.35,.35,'brawler',1.2),
 mechanic:temper(105,11,1.35,.3,'brawler',1),
 bike_driver:temper(90,10,1.6,.35,'brawler',1.3),
 bus_driver:temper(100,10,1.25,.35,'brawler',1),
 tempo_driver:temper(90,9,1.35,.4,'brawler',1.2),
 rickshaw_driver:temper(80,8,1.4,.45,'brawler',1),
 businessman:temper(80,7,1.3,.5,'brawler',.9),
 manager:temper(75,7,1.3,.5,'brawler',1.1),
 office_worker:temper(75,7,1.4,.5,'brawler',.9),
 it_worker:temper(70,6,1.4,.55,'brawler',.8),
 shopkeeper:temper(80,8,1.2,.45,'brawler',.9),
 vendor:temper(85,9,1.25,.4,'brawler',1.2),
 pedestrian:temper(65,5,1.7,.7,'runner',.8),
 resident:temper(70,6,1.5,.6,'runner',.9),
 nurse:temper(65,5,1.6,.7,'runner',.7),
 tourist:temper(70,5,1.7,.7,'runner',.7)
});
export const temperFor=role=>TEMPERS[role]??TEMPERS.driver;

// Police on foot. An officer who can see a wanted player walks them down; standing within reach for a
// couple of seconds is an arrest, and running breaks the hold. A crime nobody saw is still reported
// later if the victim finds an officer.
export const FOOT_POLICE={reach:1.8,hold:2.2,speed:1.95,reportAfter:35};
export function arrestHold(held,{distance,running=false,dt}){
 const next=distance<=FOOT_POLICE.reach&&!running?held+dt:Math.max(0,held-dt*2);
 return {held:next,arrested:next>=FOOT_POLICE.hold};
}
// A standing jump: how high the feet are, t seconds after leaving the ground.
export const JUMP={time:.56,height:.52,cost:8,carry:1.2};
export function jumpArc(t){const k=t/JUMP.time;return k<=0||k>=1?0:4*JUMP.height*k*(1-k);}
// A punch that lands moves the person it lands on.
export const KNOCK={light:.3,heavy:.8,blocked:.1,taken:.28};
// Going down and getting up, as a share of the way to the ground (0 standing, 1 flat on the back).
// Knees give first, then the body tips: slow start, quick middle, soft landing.
export const FALL={down:.5,up:.75,pitch:-1.45,lift:.14,pivot:.78};
export function fallPose(progress){
 const t=clamp(progress,0,1),ease=t*t*(3-2*t);
 return {pitch:FALL.pitch*ease,lift:FALL.lift*ease-.1*Math.sin(Math.PI*t)*(1-t),slide:FALL.pivot*ease};
}
// How the street reacts to a punch it saw: timid people nearby run, and the closest officer or guard
// in earshot comes to deal with whoever threw it.
export const REACT={scatter:9,respond:26};
export function bystanders(victim,others,states=()=>'calm'){
 const calm=others.filter(o=>o.id!==victim.id&&states(o.id)==='calm').map(o=>({...o,d:Math.hypot(o.x-victim.x,o.z-victim.z)}));
 const runners=calm.filter(o=>o.d<=REACT.scatter&&temperFor(o.role).style==='runner').map(o=>o.id);
 const officer=calm.filter(o=>o.d<=REACT.respond&&temperFor(o.role).style==='law').sort((a,b)=>a.d-b.d)[0]?.id??null;
 return {runners,officer};
}
// Who saw it? The police only hear about a crime from an officer or guard on the receiving end,
// or from somebody else standing close enough to watch. People already on the ground see nothing.
export const WITNESS_RANGE=16;
export function witnesses(victim,bystanders,states=()=>'calm'){
 const seen=bystanders.filter(b=>b.id!==victim.id&&states(b.id)!=='down'&&Math.hypot(b.x-victim.x,b.z-victim.z)<=WITNESS_RANGE);
 return {reported:temperFor(victim.role).style==='law'||seen.length>0,count:seen.length,byVictim:temperFor(victim.role).style==='law'};
}
export function createBrawl({random=Math.random}={}){
 const between=([a,b])=>a+(b-a)*random();
 const player={evade:0,dodgeWait:0,hp:100,stamina:100,cooldown:0,blocking:false,sinceHit:99,combo:0,comboTimer:0,down:false};
 const foes=new Map();
 let clock=0;

 function foe(id,role){
  let f=foes.get(id);
  if(!f){
   const t=temperFor(role);
   f={id,role,temper:t,hp:t.hp,maxHp:t.hp,state:'calm',anger:0,cooldown:0,windup:0,timer:0,far:0,apart:0,startedBy:null,hitsTaken:0};
   foes.set(id,f);
  }
  return f;
 }
 const hostile=f=>f.state==='fighting';
 const active=()=>[...foes.values()].filter(f=>f.state==='fighting'||f.state==='fleeing');

 function enrage(f,by){
  if(f.state==='down'||f.state==='yield')return false;
  f.anger=100;f.timer=0;f.far=0;f.apart=0;
  if(f.state==='calm')f.startedBy=by;
  f.state=f.temper.style==='runner'?'fleeing':'fighting';
  if(f.state==='fighting')f.cooldown=Math.max(f.cooldown,.35);
  return true;
 }

 // Trash talk heats a character up; a short fuse (high `fuse`) needs fewer lines.
 function provoke(id,role,amount=FIGHT.taunt){
  const f=foe(id,role);
  if(f.state!=='calm')return {state:f.state,anger:f.anger,snapped:false};
  f.anger=clamp(f.anger+amount*f.temper.fuse,0,100);
  const snapped=f.anger>=100&&enrage(f,'player');
  return {state:f.state,anger:f.anger,snapped};
 }
 // A character who picks the fight themselves; fighting back is then self-defence.
 function ambush(id,role,by='npc'){
  const f=foe(id,role);
  if(f.state!=='calm'||f.temper.style==='runner')return false;
  return enrage(f,by);
 }
 // A timid bystander who sees a punch thrown gets out of the way.
 function scare(id,role){
  const f=foe(id,role);
  if(f.state!=='calm'||f.temper.style!=='runner')return false;
  f.state='fleeing';f.timer=FIGHT.fleeTime*.4;f.anger=0;f.startedBy=null;return true;
 }

 function punch(pose,targets,heavy=false){
  if(player.down||player.cooldown>0)return {ok:false,reason:'cooldown'};
  const cost=heavy?FIGHT.heavyCost:FIGHT.punchCost;
  if(player.stamina<cost)return {ok:false,reason:'tired'};
  player.stamina-=cost;player.cooldown=heavy?FIGHT.heavyCooldown:FIGHT.punchCooldown;player.blocking=false;
  let best=null,bestD=Infinity;
  for(const t of targets){
   const f=foe(t.id,t.role);
   if(f.state==='down')continue;
   const d=Math.hypot(t.x-pose.x,t.z-pose.z);
   if(d>FIGHT.reach||d>=bestD)continue;
   const bearing=Math.atan2(t.x-pose.x,t.z-pose.z);
   if(d>.45&&Math.abs(wrap(bearing-pose.heading))>FIGHT.arc)continue;
   best=f;bestD=d;
  }
  if(!best){player.combo=0;return {ok:true,hit:null,heavy};}
  player.combo=player.comboTimer>0?Math.min(4,player.combo+1):1;player.comboTimer=1.4;
  const damage=Math.round(between(heavy?FIGHT.heavy:FIGHT.light)*(1+.12*(player.combo-1)));
  const unprovoked=best.state==='calm'||best.state==='yield';
  best.hp=Math.max(0,best.hp-damage);best.hitsTaken++;
  let result='hit';
  if(best.hp<=0){best.state='down';best.timer=FIGHT.downTime;best.windup=0;result='ko';}
  else if(best.temper.nerve>0&&best.hp<=best.maxHp*best.temper.nerve&&best.temper.style!=='runner'){best.state='yield';best.timer=FIGHT.calmAfter;best.windup=0;result='yield';}
  else if(best.state==='yield'){best.timer=FIGHT.calmAfter;}
  else enrage(best,'player');
  return {ok:true,hit:best.id,role:best.role,damage,heavy,result,unprovoked,startedBy:best.startedBy,combo:player.combo};
 }

 function setBlock(on){player.blocking=!!on&&!player.down&&player.stamina>1&&player.cooldown<=0;}

 function step(dt,pose,poses){
  dt=clamp(dt||0,0,.1);clock+=dt;
  const events=[],moves=new Map();
  player.evade=Math.max(0,player.evade-dt);player.dodgeWait=Math.max(0,player.dodgeWait-dt);
  player.cooldown=Math.max(0,player.cooldown-dt);player.comboTimer=Math.max(0,player.comboTimer-dt);player.sinceHit+=dt;
  player.stamina=clamp(player.stamina+(player.blocking?FIGHT.blockRegen:FIGHT.staminaRegen)*dt,0,100);
  const inFight=active().some(hostile);
  if(!player.down&&!inFight&&player.sinceHit>FIGHT.regenDelay)player.hp=clamp(player.hp+FIGHT.hpRegen*dt,0,100);
  for(const f of foes.values()){
   const p=poses.get(f.id);
   f.cooldown=Math.max(0,f.cooldown-dt);
   if(f.state==='calm'){f.anger=Math.max(0,f.anger-FIGHT.angerDecay*dt);continue;}
   if(f.state==='down'||f.state==='yield'){
    f.timer-=dt;
    if(f.timer<=0){
     const wasDown=f.state==='down';
     f.state='calm';f.anger=0;f.startedBy=null;f.hp=Math.max(f.hp,Math.round(f.maxHp*(wasDown?.45:.6)));
     events.push({type:wasDown?'foe-up':'foe-settled',id:f.id});
    }
    continue;
   }
   if(!p){f.state='calm';f.anger=0;continue;}
   const dx=pose.x-p.x,dz=pose.z-p.z,d=Math.hypot(dx,dz)||.001;
   if(f.state==='fleeing'){
    f.timer+=dt;
    if(f.timer>=FIGHT.fleeTime||d>FIGHT.escapeRange){f.state='calm';f.anger=20;f.startedBy=null;events.push({type:'foe-settled',id:f.id});continue;}
    moves.set(f.id,{dx:-dx/d,dz:-dz/d,speed:f.temper.speed,face:Math.atan2(-dx,-dz)});
    continue;
   }
   // fighting
   f.far=d>FIGHT.escapeRange?f.far+dt:0;
   // Someone they cannot get to (behind a stall, across traffic) is not worth the shouting.
   f.apart=d>FIGHT.reach*1.12?f.apart+dt:0;
   if(f.apart>=FIGHT.giveUp)f.far=FIGHT.calmAfter;
   if(player.down||f.far>=FIGHT.calmAfter){f.state='calm';f.anger=30;f.windup=0;f.startedBy=null;events.push({type:'foe-settled',id:f.id,lost:f.far>=FIGHT.calmAfter});continue;}
   const face=Math.atan2(dx,dz);
   if(f.windup>0){
    f.windup-=dt;moves.set(f.id,{dx:0,dz:0,speed:0,face});
    if(f.windup<=0){
     f.cooldown=between(FIGHT.foeCooldown);
     if(player.evade>0)events.push({type:'player-dodged',id:f.id});
     else if(d<=FIGHT.reach*1.12){
      let damage=f.temper.power*(.8+.4*random());
      const blocked=player.blocking&&player.stamina>=FIGHT.blockDrain;
      if(blocked){damage*=1-FIGHT.blockCut;player.stamina-=FIGHT.blockDrain;}
      damage=Math.max(1,Math.round(damage));
      player.hp=Math.max(0,player.hp-damage);player.sinceHit=0;
      events.push({type:'player-hit',id:f.id,damage,blocked});
      if(player.hp<=0){player.down=true;player.blocking=false;events.push({type:'player-ko',id:f.id});}
     }else events.push({type:'foe-miss',id:f.id});
    }
    continue;
   }
   if(d>FIGHT.reach*.82)moves.set(f.id,{dx:dx/d,dz:dz/d,speed:f.temper.speed,face});
   else{
    moves.set(f.id,{dx:0,dz:0,speed:0,face});
    if(f.cooldown<=0){f.windup=FIGHT.windup;events.push({type:'foe-windup',id:f.id});}
   }
  }
  return {events,moves};
 }

 function revive(hp=60){
  Object.assign(player,{evade:0,dodgeWait:0,hp,stamina:100,cooldown:0,blocking:false,sinceHit:99,combo:0,comboTimer:0,down:false});
  for(const f of foes.values())if(f.state==='fighting'||f.state==='fleeing'){f.state='calm';f.anger=0;f.windup=0;f.startedBy=null;}
 }
 // A quick step back. For a moment nothing lands, but it costs breath and cannot be spammed.
 function dodge(){
  if(player.down||player.dodgeWait>0||player.stamina<FIGHT.dodgeCost)return false;
  player.stamina-=FIGHT.dodgeCost;player.evade=FIGHT.dodgeTime;player.dodgeWait=FIGHT.dodgeCooldown;player.blocking=false;return true;
 }
 // Running costs breath. Returns false once there is none left to spend.
 function tire(amount){if(player.down||player.stamina<=amount)return false;player.stamina=clamp(player.stamina-amount,0,100);return true;}
 function heal(amount){if(!player.down)player.hp=clamp(player.hp+amount,0,100);return player.hp;}
 function forget(id){foes.delete(id);}

 return {scare,dodge,provoke,ambush,punch,setBlock,step,revive,heal,tire,forget,
  foe:id=>foes.get(id)??null,
  get player(){return player;},
  get fighting(){return active().some(hostile);},
  opponent(){return active().filter(hostile).sort((a,b)=>a.hp/a.maxHp-b.hp/b.maxHp)[0]??null;},
  snapshot(){
   const o=this.opponent();
   return {hp:Math.round(player.hp),stamina:Math.round(player.stamina),blocking:player.blocking,down:player.down,combo:player.combo,fighting:this.fighting,
    foes:[...foes.values()].filter(f=>f.state!=='calm'||f.anger>0).map(f=>({id:f.id,state:f.state,hp:f.hp,maxHp:f.maxHp,anger:Math.round(f.anger)})),
    opponent:o?{id:o.id,hp:o.hp,maxHp:o.maxHp}:null};
  }};
}
