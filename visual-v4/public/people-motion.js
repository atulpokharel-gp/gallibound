// How people move, as numbers: the walk that matches the ground, turning on the spot, a mouth that follows a
// line of speech, being knocked over and getting up, keeping clear of a passing car, and the poses for the things
// people do. Pure (no Three.js, no DOM): people.js applies the results to a skeleton, node:test reads them here.
const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v,mix=(a,b,t)=>a+(b-a)*t,smooth=t=>{t=clamp(t);return t*t*(3-2*t);};
export const angle=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));

// ---- Walking that does not slide ----
// A clip moves the feet over the ground at one speed (strideSpeed, measured from the clip itself). Played at
// `rate` it covers rate x that; blended `w` with standing it covers about w x that. So for any speed there is
// a blend and a rate whose feet keep up with the body exactly: short slow steps when creeping, the full stride
// at a walk, and a walk-run mix in one shared cycle above that.
export const GAIT={low:.72,high:1.55,runLow:.72,rateMax:1.7,still:.04};
// z[i], y[i]: a foot's forward position and height at evenly spaced times over one cycle, in metres.
export function strideSpeed(z,y,duration){
 const n=z.length,floor=Math.min(...y);let sum=0,count=0;
 for(let i=0;i<n;i++){const j=(i+1)%n;if(y[i]<floor+.03&&y[j]<floor+.03){sum+=z[i]-z[j];count++;}}
 return count?Math.max(0,sum/count/(duration/n)):0;
}
// Where in the cycle (0..1) the foot is furthest forward: clips are lined up on this before they are mixed.
export const contactPhase=z=>z.indexOf(Math.max(...z))/z.length;
// cal: {walk:{speed,duration}, run:{speed,duration}|null}. steps < 1: someone who takes short steps (a sari).
// Returns the weights, cycles per second, and `ground`: the speed the feet actually make.
export function gait(speed,cal,steps=1){
 const v=Math.max(0,speed),W=cal?.walk,R=cal?.run;
 if(v<GAIT.still||!W?.speed)return {idle:1,walk:0,run:0,cycle:0,ground:0};
 const v1=W.speed*GAIT.high*steps,v2=R?.speed?Math.max(R.speed*GAIT.runLow,v1+.5):Infinity;
 if(v<=v1||v2===Infinity){
  const w=Math.min(steps,v/(W.speed*GAIT.low)),rate=Math.min(GAIT.rateMax,v/(w*W.speed));
  return {idle:1-w,walk:w,run:0,cycle:rate/W.duration,ground:w*W.speed*rate};
 }
 const k=clamp((v-v1)/(v2-v1)),at=mix(W.speed*steps,R.speed,k),rate=Math.min(GAIT.rateMax,v/at);
 return {idle:(1-k)*(1-steps),walk:(1-k)*steps,run:k,cycle:rate/mix(W.duration,R.duration,k),ground:at*rate};
}

// Standing and asked to face somewhere else: the chest turns first, and only when it has turned far enough do
// the feet shuffle round after it. s: {yaw, step} kept between frames. Returns the yaw for the feet, the twist
// left for the spine, and how much stepping to show.
export const TURN={hold:.55,rate:3.4,settle:.1,follow:9,moving:.25};
export function turnInPlace(s,heading,speed,dt){
 if(!Number.isFinite(s.yaw)){s.yaw=heading;s.step=0;}
 const d=angle(heading,s.yaw);
 if(speed>TURN.moving){s.yaw+=clamp(d,-TURN.follow*dt,TURN.follow*dt);s.step=0;return {yaw:s.yaw,twist:angle(heading,s.yaw),shuffle:0};}
 if(!s.step&&Math.abs(d)>TURN.hold)s.step=1;
 if(s.step){s.yaw+=clamp(d,-TURN.rate*dt,TURN.rate*dt);if(Math.abs(angle(heading,s.yaw))<TURN.settle)s.step=0;}
 return {yaw:s.yaw,twist:angle(heading,s.yaw),shuffle:s.step?clamp(Math.abs(d)/TURN.hold,.45,1):0};
}

// ---- A mouth that follows the words ----
// The voices here are the browser's own speech, which gives no sound to measure, so the mouth is timed from the
// text: each letter a shape and a length, pauses at punctuation. When the speech engine reports the word it has
// reached, the clock is moved to that letter (timeOfChar).
// jaw: open. round: o, u, w. wide: e, i. close: m, b, p.
const SHAPE={a:[.8,0,.1,0,1],e:[.42,0,.55,0,1],i:[.24,0,.8,0,.9],o:[.58,.75,0,0,1],u:[.3,.95,0,0,.9],y:[.24,0,.6,0,.7],w:[.2,.85,0,0,.6],
 m:[0,0,0,1,.7],b:[0,0,0,1,.55],p:[0,0,0,1,.55],f:[.08,0,.1,.5,.6],v:[.08,0,.1,.5,.6]};
const DEVA={a:'अआाऽ',i:'इईिी',u:'उऊुू',e:'एऐेै',o:'ओऔोौ',m:'मबपभफंँ',w:'व'};
function shapeOf(ch){
 const c=ch.toLowerCase();if(SHAPE[c])return SHAPE[c];
 for(const k in DEVA)if(DEVA[k].includes(ch))return SHAPE[k];
 if(/[\u0915-\u0939]/.test(ch))return [.5,0,.1,0,1];       // a Devanagari consonant carries its own short a
 if(/[a-z]/.test(c))return [.16,0,.15,0,.6];
 if(/[\s\u094d]/.test(ch))return [.04,0,0,0,.45];
 if(/[,;:\u2014-]/.test(ch))return [0,0,0,0,2.4];
 if(/[.!?\u0964]/.test(ch))return [0,0,0,0,4.2];
 return [.1,0,0,0,.5];
}
export function speechTrack(text,{cps=14}={}){
 const keys=[],at=[];let t=0;
 for(const ch of String(text??'').slice(0,700)){const s=shapeOf(ch);at.push(t);keys.push({t,jaw:s[0],round:s[1],wide:s[2],close:s[3]});t+=s[4]/cps;}
 return {keys,at,duration:t};
}
export const timeOfChar=(track,index)=>track.at[clamp(Math.floor(index),0,track.at.length-1)]??0;
export function mouthAt(track,t,out={jaw:0,round:0,wide:0,close:0}){
 const k=track?.keys;out.jaw=out.round=out.wide=out.close=0;
 if(!k?.length||t<0||t>=track.duration)return out;
 let lo=0,hi=k.length-1;while(hi-lo>1){const m=(lo+hi)>>1;if(k[m].t<=t)lo=m;else hi=m;}
 const a=k[lo],b=k[hi],u=smooth(b.t>a.t?(t-a.t)/(b.t-a.t):0);
 out.jaw=mix(a.jaw,b.jaw,u);out.round=mix(a.round,b.round,u);out.wide=mix(a.wide,b.wide,u);out.close=mix(a.close,b.close,u);
 return out;
}
// Talking to someone across the street, with no line to follow: phrases and pauses.
export function babble(t,seed=0,out={jaw:0,round:0,wide:0,close:0}){
 const p=t*.55+seed*.37,phrase=smooth((Math.sin(p*2.1)+Math.sin(p*1.3+1.7)+.5)*1.2),s=Math.sin(t*11.3+seed)*.5+.5,r=Math.sin(t*4.1+seed*2)*.5+.5;
 out.jaw=phrase*(.18+.5*s);out.round=phrase*r*.35;out.wide=phrase*(1-r)*.35;out.close=phrase*(s<.12?1:0);return out;
}

// ---- Knocked over ----
// Not a ragdoll: one stiff body that tips about its feet under gravity from the shove the car gave it, slides to
// a stop on the road's friction, lies still a moment and gets up. Enough that a harder hit throws further and
// lands sooner, and nobody falls through the ground. No injury is modelled or shown.
export const FALL={height:1.7,g:9.81,friction:6.5,stumbleBelow:4,maxSlide:2.6,bounce:.22,lie:[1.1,2.6],rise:1.9,stumble:.75};
// speed: how fast the car was closing, m/s. dir: the way the person is pushed. facing: their heading.
export function startFall({speed=3,dirX=0,dirZ=1,facing=0,seed=0}={}){
 const m=Math.hypot(dirX,dirZ)||1,v=clamp(speed,.3,16),hard=clamp((v-FALL.stumbleBelow)/7);
 const stumble=v<FALL.stumbleBelow;
 return {phase:stumble?'stumble':'falling',t:0,dir:Math.atan2(dirX/m,dirZ/m),facing,seed,hard,
  tilt:.06,spin:stumble?0:clamp(1.3+.45*v,1.5,6.5),slide:v*(stumble?.18:.5),x:0,z:0,lieFor:mix(FALL.lie[0],FALL.lie[1],hard),bounced:false,done:false};
}
export function stepFall(s,dt){
 if(s.done)return s;
 dt=clamp(dt,0,.05);s.t+=dt;
 // The feet (or the body, once down) slide on and stop.
 if(s.slide>0){const d=Math.min(s.slide*dt,Math.max(0,FALL.maxSlide-Math.hypot(s.x,s.z)));s.x+=Math.sin(s.dir)*d;s.z+=Math.cos(s.dir)*d;s.slide=Math.max(0,s.slide-FALL.friction*dt);}
 if(s.phase==='stumble'){
  const u=s.t/FALL.stumble;s.tilt=.32*Math.sin(Math.PI*clamp(u));
  if(u>=1){s.tilt=0;s.phase='walkback';s.t=0;}
 }else if(s.phase==='falling'){
  // A rod tipping about its end: the further over, the faster it goes.
  s.spin+=1.5*FALL.g/FALL.height*Math.sin(s.tilt)*dt;s.tilt+=s.spin*dt;
  if(s.tilt>=Math.PI/2){s.tilt=Math.PI/2;if(!s.bounced&&s.spin>2.2){s.bounced=true;s.spin=-s.spin*FALL.bounce;}else{s.spin=0;s.phase='down';s.t=0;}}
 }else if(s.phase==='down'){
  if(s.t>=s.lieFor&&s.slide<=0){s.phase='rising';s.t=0;}
 }else if(s.phase==='rising'){
  const u=s.t/FALL.rise;s.tilt=Math.PI/2*(1-smooth(clamp((u-.18)/.62)));
  if(u>=1){s.tilt=0;s.phase='walkback';s.t=0;}
 }else if(s.phase==='walkback'){
  // Back to where the simulation has them, at a walk.
  const d=Math.hypot(s.x,s.z),step=1.1*dt;
  if(d<=step){s.x=s.z=0;s.done=true;s.phase='upright';}else{s.x-=s.x/d*step;s.z-=s.z/d*step;}
 }
 return s;
}
// The car that knocked somebody over does not drive through where they land: whatever part of the way they are under
// it, they are carried out past its side. at: where the simulation has them; s.x, s.z: how far off that they are.
export function clearOf(s,car,at,dt){
 if(s.done||s.phase==='walkback'||!car)return s;
 const sin=Math.sin(car.heading),cos=Math.cos(car.heading),dx=at.x+s.x-car.x,dz=at.z+s.z-car.z,along=dx*sin+dz*cos,side=dx*cos-dz*sin,need=(car.width??1.9)/2+.75-Math.abs(side);
 if(need<=0||Math.abs(along)>(car.length??4.4)/2+.9)return s;
 const d=Math.min(need,Math.max(4,(car.speed??0)*.8)*clamp(dt,0,.05))*(side>=0?1:-1);s.x+=cos*d;s.z-=sin*d;return s;
}
// What the limbs are doing at this point of a fall, as weights for the poses below.
export function fallPose(s){
 const rise=s.phase==='rising'?clamp(s.t/FALL.rise):0;
 return {tilt:s.tilt,dir:s.dir,x:s.x,z:s.z,phase:s.phase,
  flail:s.phase==='falling'?clamp(s.tilt/.5):s.phase==='stumble'?.6*Math.sin(Math.PI*clamp(s.t/FALL.stumble)):0,
  limp:s.phase==='down'?1:s.phase==='rising'?1-smooth(clamp(rise/.3)):0,
  crouch:s.phase==='rising'?Math.sin(Math.PI*clamp((rise-.1)/.9)):0,
  walking:s.phase==='walkback'?1.1:0,down:s.phase==='down'||s.phase==='falling'||s.phase==='rising'};
}

// ---- A car going by ----
// car: {x,z,heading,width,length,speed}. Someone it will pass within arm's reach in the next second steps away
// from it. Returns null, or which way to step (unit x,z) and how urgently (0..1).
export const PASS_BY={reach:.95,ahead:1.1,minSpeed:2.5,step:.38};
export function closePass(car,p){
 const speed=car?.speed??0;if(!(speed>PASS_BY.minSpeed))return null;
 const s=Math.sin(car.heading),c=Math.cos(car.heading),dx=p.x-car.x,dz=p.z-car.z,along=(dx*s+dz*c)*(car.dir??1),side=dx*c-dz*s;
 const half=(car.width??1.9)/2,front=(car.length??4.4)/2;
 if(along<-front||along>front+speed*PASS_BY.ahead||Math.abs(side)>half+PASS_BY.reach)return null;
 const sign=side>=0?1:-1,gap=Math.max(0,Math.abs(side)-half);
 return {x:c*sign,z:-s*sign,urgency:clamp(1-gap/PASS_BY.reach)*clamp(speed/8,.4,1),hit:Math.abs(side)<half+.18&&along<front+.25&&along>-front};
}

// ---- What people do ----
// The resident system asks by name (a person's `activity`). clip: one of the clips the bodies carry, played as
// it is. pose: bone poses made here and laid over standing. Both: the clip with the pose over it.
// prop: something in the hand or under them (drawn by people.js). mouth: what the mouth does meanwhile.
// face: an expression. still: the feet are not walking whatever the speed says.
export const ACTIVITY={
 walk:{},wait:{idle:['Think','Shrug'],every:14},yield:{pose:'wary'},browse:{clip:'Think',face:'curious'},
 talk:{clip:['Talk','Confident','Argue','Laugh'],mouth:'talk',face:'warm'},argue:{clip:'Argue',mouth:'talk',face:'cross'},laugh:{clip:'Laugh',face:'smile'},
 vend:{pose:'vend',idle:['Wave'],every:17,face:'warm'},work:{pose:'vend'},stall:{pose:'vend'},
 sit:{pose:'sit',prop:'stool',still:true},rest:{pose:'rest',prop:'stool',still:true},sleep:{pose:'sleep',prop:'stool',still:true,face:'asleep'},
 eat:{pose:'eat',prop:'plate',mouth:'chew',still:true},tea:{clip:'Drink',prop:'cup',still:true},drink:{clip:'Drink',prop:'cup',still:true},
 phone:{clip:'Phone',prop:'phone',mouth:'talk',still:true},carry:{pose:'carry',prop:'jhola'},shelter:{pose:'hunch'},umbrella:{pose:'umbrella',prop:'umbrella'},
 dance:{clip:['Cheer','Clap'],pose:'dance',face:'smile',still:true},cheer:{clip:'Cheer',face:'smile'},clap:{clip:'Clap',face:'smile'},wave:{clip:'Wave',face:'smile'},
 think:{clip:'Think'},shrug:{clip:'Shrug'},drive:{pose:'drive',still:true},
};
const ALIAS={working:'vend',selling:'vend',sitting:'sit',seated:'sit',eating:'eat',drinking:'tea','drinking-tea':'tea',chai:'tea',talking:'talk',chat:'talk',chatting:'talk',
 'on-phone':'phone',calling:'phone',carrying:'carry','carry-bag':'carry',sheltering:'shelter',resting:'rest',sleeping:'sleep',asleep:'sleep',dancing:'dance',waving:'wave',shopping:'browse',browsing:'browse',waiting:'wait'};
// A name the resident system may use -> one this file knows. Unknown names walk or stand as before.
export const activityOf=name=>{const k=String(name??'').toLowerCase();return ACTIVITY[k]?k:ALIAS[k]??null;};

// Poses. Directions are [out, up, forward] in the person's own frame (out: away from the body's midline), given
// for a limb's upper and lower bone. drop: hips lowered, metres. lean: forward pitch of the spine, roll/twist:
// sideways and about the spine, head: [nod, turn]. arm/leg weights blend over the playing clip.
const both=(arm)=>({R:arm,L:arm});
const SEAT={drop:.4,leg:both([[.1,-.1,1],[0,-1,.1]]),legW:1};
export const POSES={
 sit:t=>({...SEAT,lean:.05,arm:both([[.12,-.86,.48],[-.1,-.5,.86]]),armW:.9,head:[.04+.02*Math.sin(t*.4),.1*Math.sin(t*.23)]}),
 rest:t=>({...SEAT,lean:-.1,arm:{R:[[.2,-.8,.5],[-.05,-.62,.78]],L:[[.42,-.8,-.1],[.1,-.98,.1]]},armW:.9,head:[-.05,.18*Math.sin(t*.17)]}),
 sleep:t=>({...SEAT,lean:.26+.012*Math.sin(t*1.1),roll:.07,arm:both([[.06,-.9,.42],[-.2,-.62,.75]]),armW:1,head:[.55,.18],headW:1,eyes:1}),
 eat:t=>{const u=smooth(clamp(Math.sin(t*1.9)*1.6+.2));   // the hand goes up to the mouth and back to the plate
  return {...SEAT,lean:.1+.05*u,arm:{R:[[.22,mix(-.75,-.2,u),.62],[mix(-.1,-.5,u),mix(-.25,.82,u),mix(.95,.28,u)]],L:[[.1,-.82,.5],[-.28,-.2,.93]]},armW:1,head:[.16+.1*u,0],chew:1-u};},
 vend:t=>{const reach=smooth(clamp(Math.sin(t*.8)*2-1)),fuss=Math.sin(t*2.3);   // hands busy over the goods, now and then a reach across
  return {lean:.07+.1*reach,twist:.12*Math.sin(t*.31),arm:{R:[[.16,mix(-.72,-.3,reach),mix(.66,.92,reach)],[-.12,mix(-.22,.02,reach)+.06*fuss,1]],L:[[.18,-.76,.6],[-.16,-.2-.06*fuss,.96]]},armW:.85,head:[.2-.16*reach,.25*Math.sin(t*.27)]};},
 carry:()=>({arm:{R:[[.1,-1,.04],[.06,-1,.1]]},armW:.85}),
 umbrella:t=>({arm:{R:[[.16,-.42,.78],[-.14,.96,.16+.02*Math.sin(t*1.7)]]},armW:1}),
 hunch:()=>({lean:.2,arm:{L:[[.3,.58,.6],[-.78,.5,.22]]},armW:1,head:[.2,0]}),
 wary:()=>({lean:-.06,arm:both([[.2,-.8,.4],[-.1,-.3,.9]]),armW:.5,head:[0,0]}),
 dance:t=>{const b=t*3.4;return {drop:.03+.03*Math.abs(Math.sin(b)),roll:.09*Math.sin(b*.5),twist:.16*Math.sin(b*.5+.8),arm:{R:[[.5,.3+.25*Math.sin(b),.35],[-.15,.95,.2]],L:[[.5,.3-.25*Math.sin(b),.35],[-.15,.95,.2]]},armW:.55,head:[.05*Math.sin(b),.1*Math.sin(b*.5)]};},
 flinch:()=>({drop:.05,lean:.2,arm:both([[.22,-.25,.7],[-.4,.82,.3]]),armW:1,head:[.28,0],headW:1}),
 flail:t=>({arm:{R:[[.7,.35+.4*Math.sin(t*9),.3],[.3,.5,.6]],L:[[.7,.35-.4*Math.sin(t*9),.3],[.3,.5,.6]]},armW:1,leg:{R:[[.1,-.8,.5],[0,-.8,-.5]]},legW:.5}),
 limp:()=>({arm:{R:[[.85,.25,.3],[.3,.8,.2]],L:[[.7,-.55,.2],[.2,-.7,.5]]},armW:1,leg:{R:[[.12,-.9,.35],[0,-.75,-.65]],L:[[.08,-1,.05],[0,-1,-.05]]},legW:1,head:[-.1,.5],headW:1,eyes:.85}),
 crouch:()=>({drop:.38,lean:.45,leg:both([[.16,-.45,.9],[0,-.9,-.42]]),legW:1,arm:both([[.18,-.7,.62],[-.05,-.95,.3]]),armW:1,head:[-.2,0]}),
 drive:(t,steer=0)=>({drop:.42,lean:-.1,leg:{R:[[.08,-.16,1],[0,-.78,.62]],L:[[.12,-.16,1],[0,-.86,.5]]},legW:1,
  arm:{R:[[.14,-.42+.1*steer,.86],[-.16,.16+.12*steer,.97]],L:[[.14,-.42-.1*steer,.86],[-.16,.16-.12*steer,.97]]},armW:1,head:[0,-.25*steer]}),
 // Folding into the seat and unfolding out of it: u = 0 standing by the door, 1 sat down.
 seat:(t,u=0)=>({drop:.42*u,lean:.32*Math.sin(Math.PI*u),leg:{R:[[.08,mix(-1,-.16,u),mix(.05,1,u)],[0,-1,mix(0,.3,u)]],L:[[.1,mix(-1,-.3,u),mix(0,.95,u)],[0,-1,.1*u]]},legW:u,arm:{R:[[.3,-.5,.7],[-.1,.1,1]]},armW:Math.sin(Math.PI*clamp(u*1.2)),head:[.25*Math.sin(Math.PI*u),0]}),
};

// Expressions, as amounts of the blend shapes the two heads carry (ARKit names).
export const FACES={
 neutral:{},warm:{mouthSmileLeft:.3,mouthSmileRight:.3,cheekSquintLeft:.18,cheekSquintRight:.18},smile:{mouthSmileLeft:.62,mouthSmileRight:.62,cheekSquintLeft:.4,cheekSquintRight:.4,eyeSquintLeft:.2,eyeSquintRight:.2},
 curious:{browInnerUp:.35,browOuterUpLeft:.3,mouthPressLeft:.15},startled:{eyeWideLeft:.8,eyeWideRight:.8,browInnerUp:.7,browOuterUpLeft:.5,browOuterUpRight:.5,jawOpen:.28},
 cross:{browDownLeft:.7,browDownRight:.7,noseSneerLeft:.35,noseSneerRight:.35,mouthFrownLeft:.4,mouthFrownRight:.4},
 hurt:{eyeSquintLeft:.8,eyeSquintRight:.8,browDownLeft:.55,browDownRight:.55,browInnerUp:.4,mouthStretchLeft:.45,mouthStretchRight:.45,jawOpen:.12},
 asleep:{eyeBlinkLeft:1,eyeBlinkRight:1,mouthFrownLeft:.1,jawOpen:.06},
};

// Blinking: quick, a few seconds apart, sometimes twice. s: {next, t} kept between frames; r: a 0..1 draw.
export function blink(s,dt,r=Math.random){
 s.next=(s.next??1+r()*3)-dt;
 if(s.next<=0){s.t=0;s.next=(r()<.18?.28:2.2+r()*4.2);}
 if(s.t===undefined||s.t>.16)return 0;
 s.t+=dt;const u=s.t/.16;return u<.4?u/.4:Math.max(0,1-(u-.4)/.6);
}
// Where the head and eyes may turn to look at something at `yaw`, `pitch` from straight ahead (radians): the
// eyes go first and furthest for a small angle, the head takes most of a large one, and past the shoulder
// nobody looks at all.
export const LOOK={head:1.15,eye:.5,pitch:.5,give:2.3};
export function lookSplit(yaw,pitch=0){
 if(Math.abs(yaw)>LOOK.give)return {head:[0,0],eye:[0,0],on:false};
 const hy=clamp(yaw*.72,-LOOK.head,LOOK.head),hp=clamp(pitch*.6,-LOOK.pitch,LOOK.pitch);
 return {head:[hy,hp],eye:[clamp(yaw-hy,-LOOK.eye,LOOK.eye),clamp(pitch-hp,-.35,.35)],on:true};
}
