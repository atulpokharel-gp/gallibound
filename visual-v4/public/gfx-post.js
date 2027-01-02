// Motion blur and colour grade for the cinematic.js chain.
//   blur   camera motion blur. Each pixel's world position is rebuilt from depth and projected with last
//          frame's camera to find how far it moved on screen; the colour is averaged along that line. The car
//          being driven moves with the lens, so points inside its box are carried by its own last pose and stay
//          sharp. A cut (camera switch, door, room, district, teleport) drops the history so nothing smears.
//   grade  the look of the picture as data: a grade description (white balance, lift/gamma/gain, contrast,
//          saturation, split toning, hue bands) baked into a small 3D table. Each named look is baked once;
//          the hour, the weather and being indoors decide how much of each is showing, and the table on
//          screen is remixed from the baked ones only when that share moves, then cross-faded in.
// No Three.js import: the passes are handed T, and everything above "Passes" is pure and tested under node.

// ---- Grade description (pure) ----
// Hue bands sit at red, yellow, green, cyan, blue, magenta (every 60 degrees).
export const NEUTRAL=Object.freeze({
 temp:0,tint:0,                       // white balance: + is warmer, + is more magenta
 lift:[0,0,0],gamma:[1,1,1],gain:[1,1,1],
 contrast:1,pivot:.42,                // S-curve about the pivot; black and white stay where they are
 saturation:1,vibrance:0,             // vibrance lifts dull colours more than vivid ones, and skin least
 shadowTint:[0,0,0],highlightTint:[0,0,0],
 hueSat:[1,1,1,1,1,1],hueShift:[0,0,0,0,0,0], // per band: saturation scale, and a turn in degrees
 skin:0,                              // how much of a skin tone's own hue and saturation survives the look
 vignette:0,grain:0,fringe:0,         // lens extras; these ride as uniforms, not in the table
});
const look=o=>Object.freeze({...NEUTRAL,contrast:1.14,saturation:1.08,vibrance:.12,skin:.55,vignette:.24,grain:.013,fringe:.0022,...o});
export const LOOKS=Object.freeze({
 dawn:    look({temp:-.16,tint:.03,lift:[0,.004,.014],gain:[.985,1,1.02],contrast:1.09,saturation:.96,shadowTint:[-.012,0,.022],highlightTint:[.014,.004,-.004],hueSat:[1,1,.95,1,1.06,1]}),
 noon:    look({temp:.045,contrast:1.16,saturation:1.1,vibrance:.15,shadowTint:[-.006,0,.010],highlightTint:[.010,.004,-.008],hueSat:[1,1,.93,1,1.05,1]}),
 evening: look({temp:.24,tint:.03,gain:[1.025,1,.97],contrast:1.16,pivot:.4,saturation:1.1,vibrance:.2,shadowTint:[-.002,-.006,.018],highlightTint:[.028,.011,-.022],hueSat:[1.06,1.08,.95,1,1,1],hueShift:[0,-6,0,0,0,0]}),
 night:   look({temp:-.09,lift:[-.004,.005,.010],contrast:1.2,pivot:.36,saturation:1.02,vibrance:.1,shadowTint:[-.020,.010,.018],highlightTint:[.032,.012,-.028],hueSat:[1.04,1.12,.8,1.1,.95,1],hueShift:[0,0,10,0,-12,0],vignette:.32,grain:.019}),
 interior:look({temp:.22,tint:.02,gamma:[1.02,1,.97],contrast:1.09,saturation:1,vibrance:.1,shadowTint:[.008,.002,-.008],highlightTint:[.022,.009,-.020],vignette:.3,grain:.015}),
});
const KEYS=Object.keys(NEUTRAL);
// Weighted mean of grade descriptions: [[grade,weight],…].
export function blendGrades(parts){
 let total=0;for(const [,w] of parts)total+=w;
 const out={};
 for(const key of KEYS){
  if(Array.isArray(NEUTRAL[key])){out[key]=NEUTRAL[key].map((_,i)=>{let s=0;for(const [g,w] of parts)s+=g[key][i]*w;return total>0?s/total:NEUTRAL[key][i];});}
  else{let s=0;for(const [g,w] of parts)s+=g[key]*w;out[key]=total>0?s/total:NEUTRAL[key];}
 }
 return out;
}
const clamp01=x=>x<0?0:x>1?1:x,smooth=(a,b,x)=>{const t=clamp01((x-a)/(b-a));return t*t*(3-2*t);};
// How much of each time-of-day look applies at a minute of the day. Always sums to one.
export function lookWeights(minute){
 const h=(((minute%1440)+1440)%1440)/60;
 const dawn=smooth(5,6.25,h)*(1-smooth(8,10.5,h)),evening=smooth(15.5,17.25,h)*(1-smooth(18.75,20.25,h));
 const noon=smooth(8,10.5,h)*(1-smooth(15.5,17.25,h));
 return {dawn,noon,evening,night:Math.max(0,1-dawn-noon-evening)};
}
// Rain and heavy cloud: less colour, cooler, flatter, blacks a little milky.
export function weathered(g,amount){
 const a=clamp01(amount);if(!a)return g;
 return {...g,temp:g.temp-.11*a,saturation:g.saturation*(1-.24*a),vibrance:g.vibrance*(1-.5*a),contrast:1+(g.contrast-1)*(1-.8*a)-.03*a,
  lift:g.lift.map((v,i)=>v+[.008,.012,.018][i]*a),highlightTint:g.highlightTint.map(v=>v*(1-.65*a)),grain:g.grain+.004*a};
}
// state: {minute, rain 0..1, cloud 0..1, inside}. Returns the grade to aim for and a name for reports.
export function gradeFor({minute=720,rain=0,cloud=0,inside=false}={}){
 if(inside)return {grade:LOOKS.interior,look:'interior'};
 const w=lookWeights(minute),dull=clamp01(Math.max(rain,(cloud-.3)*.65));
 const grade=weathered(blendGrades(Object.keys(w).map(k=>[LOOKS[k],w[k]])),dull);
 const main=Object.keys(w).reduce((a,b)=>w[b]>w[a]?b:a);
 return {grade,look:main+(rain>.15?'+rain':dull>.2?'+overcast':'')};
}
// The same choice as shares of baked tables: [[table name, share],…], summing to one. A table is a named look,
// or a look with '+wet' for its full-rain version. Shares are rounded so a drifting clock does not mean a new
// table every frame.
export const TABLES=Object.freeze([...Object.keys(LOOKS).filter(k=>k!=='interior').flatMap(k=>[k,k+'+wet']),'interior']);
export const tableGrade=name=>name.endsWith('+wet')?weathered(LOOKS[name.slice(0,-4)],1):LOOKS[name];
export function lookMix({minute=720,rain=0,cloud=0,inside=false}={},steps=48){
 if(inside)return [['interior',1]];
 const w=lookWeights(minute),dull=Math.round(clamp01(Math.max(rain,(cloud-.3)*.65))*steps)/steps,parts=[];let total=0;
 for(const k of Object.keys(w)){
  const share=Math.round(w[k]*steps)/steps;if(!share)continue;
  if(dull<1)parts.push([k,share*(1-dull)]);if(dull>0)parts.push([k+'+wet',share*dull]);total+=share;
 }
 return parts.map(([k,v])=>[k,v/total]);
}
export const mixKey=parts=>parts.map(([k,v])=>k+':'+v.toFixed(4)).join(' ');
// Weighted mean of baked tables, byte for byte.
export function mixTables(parts,tables,out){
 if(parts.length===1){out.set(tables[parts[0][0]]);return out;}
 if(parts.length===2){const a=tables[parts[0][0]],wa=parts[0][1],b=tables[parts[1][0]],wb=parts[1][1];for(let i=0;i<out.length;i++)out[i]=a[i]*wa+b[i]*wb+.5;return out;}
 const acc=new Float32Array(out.length);
 for(const [name,w] of parts){const t=tables[name];for(let i=0;i<acc.length;i++)acc[i]+=t[i]*w;}
 for(let i=0;i<out.length;i++)out[i]=acc[i]+.5;
 return out;
}

const hueOf=(r,g,b)=>{const mx=Math.max(r,g,b),mn=Math.min(r,g,b),d=mx-mn;if(d<1e-6)return 0;const h=mx===r?((g-b)/d)%6:mx===g?(b-r)/d+2:(r-g)/d+4;return (h*60+360)%360;};
// 1 on a skin tone, 0 well away from one: orange hue, moderate saturation, not in the dark.
export function skinMask(r,g,b){
 const mx=Math.max(r,g,b),mn=Math.min(r,g,b);if(mx<=0)return 0;
 const s=(mx-mn)/mx,d=Math.abs(((hueOf(r,g,b)-24+540)%360)-180);
 return (1-smooth(16,34,d))*smooth(.1,.22,s)*(1-smooth(.62,.8,s))*smooth(.12,.3,mx);
}
const luma=(r,g,b)=>.2126*r+.7152*g+.0722*b;
const curve=(v,c,p)=>v<=0?0:v>=1?1:v<p?p*Math.pow(v/p,c):1-(1-p)*Math.pow((1-v)/(1-p),c);
const K3=1/Math.sqrt(3);
// Lift, gain (one above 1 rolls off into white instead of clipping), gamma, then contrast, on one channel.
function tone(x,lift,gamma,gain,contrast,pivot){
 if(lift)x+=lift*(1-x);
 if(gain!==1)x=gain>1?gain*x/(1+(gain-1)*x*x*x):gain*x;
 if(gamma!==1)x=x>0?Math.pow(x,1/gamma):0;
 return contrast===1?clamp01(x):curve(x,contrast,pivot);
}
// One colour through a grade. In and out are display-encoded (gamma 2.2) 0..1; out is written and returned.
// White stays the brightest thing in the picture and never clips: every step either pins 1 or eases into it.
export function applyGrade(g,r0,g0,b0,out=[0,0,0]){
 // White balance in linear light. Mid-tones keep their brightness; towards white the gains are scaled to the
 // largest one instead, so a warm look tints white without pushing a channel past full.
 let r=r0,gr=g0,b=b0;
 if(g.temp||g.tint){
  const wr=1+.3*g.temp+.1*g.tint,wg=1-.14*g.tint,wb=1-.3*g.temp+.1*g.tint;
  const top=smooth(.6,1,Math.max(r0,g0,b0)),k=(1-top)/luma(wr,wg,wb)+top/Math.max(wr,wg,wb);
  r=r0*Math.pow(wr*k,1/2.2);gr=g0*Math.pow(wg*k,1/2.2);b=b0*Math.pow(wb*k,1/2.2);   // a linear gain, applied to the encoded value
 }
 const hr=(r0+r)/2,hg=(g0+gr)/2,hb=(b0+b)/2;                 // kept for skin: the tone with half the white balance
 r=tone(r,g.lift[0],g.gamma[0],g.gain[0],g.contrast,g.pivot);gr=tone(gr,g.lift[1],g.gamma[1],g.gain[1],g.contrast,g.pivot);b=tone(b,g.lift[2],g.gamma[2],g.gain[2],g.contrast,g.pivot);
 let y=luma(r,gr,b);
 const mx=Math.max(r,gr,b),mn=Math.min(r,gr,b),sat=mx>1e-5?(mx-mn)/mx:0,skin=skinMask(r0,g0,b0);
 // Hue bands: a saturation scale and a turn of the colour about grey, blended between neighbouring bands.
 const h=hueOf(r,gr,b)/60,i0=Math.floor(h)%6,i1=(i0+1)%6,f=h-Math.floor(h);
 const bandSat=g.hueSat[i0]*(1-f)+g.hueSat[i1]*f,turn=(g.hueShift[i0]*(1-f)+g.hueShift[i1]*f)*Math.PI/180;
 let c0=r-y,c1=gr-y,c2=b-y;
 if(turn){
  const cs=Math.cos(turn),sn=Math.sin(turn)*K3,along=(c0+c1+c2)/3*(1-cs);
  const a0=c0*cs+(c2-c1)*sn+along,a1=c1*cs+(c0-c2)*sn+along,a2=c2*cs+(c1-c0)*sn+along,fix=luma(a0,a1,a2);
  c0=a0-fix;c1=a1-fix;c2=a2-fix;
 }
 const amount=g.saturation*bandSat*(1+g.vibrance*(1-sat)*(1-.6*skin));
 // Split toning: one tint for the dark end, one for the bright end, fading out before white.
 const sw=(1-y)*(1-y),hw=y*y*(1-.75*smooth(.85,1,y));
 r=y+c0*amount+g.shadowTint[0]*sw+g.highlightTint[0]*hw;gr=y+c1*amount+g.shadowTint[1]*sw+g.highlightTint[1]*hw;b=y+c2*amount+g.shadowTint[2]*sw+g.highlightTint[2]*hw;
 // Skin keeps its own hue and saturation (with half the white balance) and takes only the look's brightness.
 const keep=skin*g.skin;
 if(keep>0){
  const hy=luma(hr,hg,hb),s=hy>1e-5?luma(r,gr,b)/hy:0;
  r+=(hr*s-r)*keep;gr+=(hg*s-gr)*keep;b+=(hb*s-b)*keep;
 }
 // Anything pushed outside the cube is pulled back towards its own grey, which keeps the hue.
 y=clamp01(luma(r,gr,b));
 const hi=Math.max(r,gr,b),lo=Math.min(r,gr,b);let t=1;
 if(hi>1)t=Math.min(t,(1-y)/(hi-y));if(lo<0)t=Math.min(t,y/(y-lo));
 out[0]=clamp01(y+(r-y)*t);out[1]=clamp01(y+(gr-y)*t);out[2]=clamp01(y+(b-y)*t);
 return out;
}
// Fills slices z0..z1 of a size³ RGBA8 table (x fastest). Returns the bytes.
export function bakeLut(g,size,data=new Uint8Array(size*size*size*4),z0=0,z1=size){
 const o=[0,0,0],n=size-1;
 for(let z=z0;z<z1;z++)for(let yy=0;yy<size;yy++)for(let x=0;x<size;x++){
  applyGrade(g,x/n,yy/n,z/n,o);
  const i=((z*size+yy)*size+x)*4;data[i]=Math.round(o[0]*255);data[i+1]=Math.round(o[1]*255);data[i+2]=Math.round(o[2]*255);data[i+3]=255;
 }
 return data;
}
export const GRADE={size:32,fade:.45,grainRate:24};

// ---- Motion blur numbers (pure) ----
export const BLUR={
 taps:10,          // colour samples along the motion line
 exposure:1/96,    // seconds the "shutter" stays open, whatever the frame rate
 maxPixels:28,     // longest streak, in pixels at 720 lines (scaled with the picture height)
 deadPixels:1.1,   // motion shorter than this is left sharp: walking, idling, a settling camera
 jump:3.5,         // metres in one frame, beyond any real speed, that mean the camera was cut
 jumpSpeed:110,    // metres a second with the same meaning on a slow frame
 turn:.42,         // radians in one frame with the same meaning
 holdCut:.42,      // seconds of no blur after a cut the game announced (the camera glides to its new seat)
 holdJump:.1,      // seconds of no blur after a jump the pass noticed itself
 fadeIn:.3,        // seconds for the blur to come back
};
// The streak is speed x exposure. Motion is measured per frame, so it is scaled by exposure over frame time;
// that makes the length the same at 60 and at 144 frames a second.
export function shutterScale(dt,exposure=BLUR.exposure){return exposure/Math.min(.1,Math.max(1/360,dt));}
// prev/cur: {x,y,z, fx,fy,fz} camera position and forward. True when no real movement explains the change.
export function cameraCut(prev,cur,dt){
 if(!prev)return true;
 const d=Math.hypot(cur.x-prev.x,cur.y-prev.y,cur.z-prev.z),dot=cur.fx*prev.fx+cur.fy*prev.fy+cur.fz*prev.fz;
 return d>Math.max(BLUR.jump,BLUR.jumpSpeed*dt)||dot<Math.cos(BLUR.turn)||dt>.25;
}
// The box that holds the driven vehicle, in its own frame: origin at the body centre, wheels reaching the road.
export function subjectBox({width=2,length=4.2,height=1.5}={}){
 const bottom=-.8,top=Math.max(.6,height-.35);
 return {centre:[0,(top+bottom)/2,0],half:[width/2+.22,(top-bottom)/2,length/2+.3]};
}

// ---- Passes ----
const VERT='varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
// aoApply/occluded are cinematic.js's own occlusion snippets: when the occlusion pass is on, blurred colour
// must already carry it, or sharp creases would sit on top of a smeared wall.
const MOTION=(aoApply,occluded)=>`uniform sampler2D map;uniform sampler2D depthMap;uniform mat4 reproject;uniform mat4 toSubject;uniform mat4 fromSubject;
uniform vec3 boxCentre;uniform vec3 boxHalf;uniform vec4 shape;uniform vec2 texel;uniform vec2 nearFar;varying vec2 vUv;
#ifdef GFX_AO
${aoApply}
#endif
// xy: how far this point moved on screen since the last frame (uv), z: its distance.
vec3 motion(vec2 uv){
 float d=texture2D(depthMap,uv).x;
 if(d>=.999995)return vec3(0.,0.,1e6);                    // sky: nothing to rebuild, and it has no detail to streak
 vec4 ndc=vec4(uv*2.-1.,d*2.-1.,1.),q=reproject*ndc;
 if(shape.w>.5){vec4 l=toSubject*ndc;vec3 p=l.xyz/l.w;if(all(lessThan(abs(p-boxCentre),boxHalf)))q=fromSubject*vec4(p,1.);}
 float z=nearFar.x*nearFar.y/(nearFar.y-d*(nearFar.y-nearFar.x));
 if(q.w<=1e-4)return vec3(0.,0.,z);
 return vec3(uv-(q.xy/q.w*.5+.5),z);}
float reach(vec2 m){float px=length(m/texel)*shape.x;return min(px,shape.y)*smoothstep(shape.z*.5,shape.z*2.,px);}
vec3 lit(vec2 uv){vec3 c=texture2D(map,uv).rgb;
#ifdef GFX_AO
#define AO_VALUE texture2D(aoMap,uv).r
${occluded}
#undef AO_VALUE
#endif
 return c;}
void main(){
 vec3 m=motion(vUv);float len=reach(m.xy);
#ifdef GFX_BLUR_SHOW
 gl_FragColor=vec4(abs(m.xy/texel)*shape.x/shape.y,len/shape.y,1.);return;
#endif
 if(len<.5){vec3 c=texture2D(map,vUv).rgb;
#ifdef GFX_AO
#define AO_VALUE aoAt(vUv)
${occluded}
#undef AO_VALUE
#endif
  gl_FragColor=vec4(c,texture2D(map,vUv).a);return;}
 vec2 span=normalize(m.xy/texel)*len*texel;
 float jitter=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715)))),tol=.12+.04*m.z;
 vec3 sum=lit(vUv);float total=1.;
 for(int i=0;i<TAPS;i++){
  float t=(float(i)+jitter)/float(TAPS)-.5;vec2 uv=vUv+span*t;
  if(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.)continue;
  vec3 s=motion(uv);
  // What lies behind this pixel is always fair to mix in. Anything level with it or in front only counts if
  // its own streak reaches here, so a sharp thing (the car, a near post at rest) is not dragged over its surroundings.
  float w=s.z>m.z+tol?1.:clamp(reach(s.xy)*.5-abs(t)*len+1.,0.,1.);
  sum+=lit(uv)*w;total+=w;
 }
 gl_FragColor=vec4(sum/total,texture2D(map,vUv).a);}`;

// Spliced into cinematic.js's final shader at three marked points. All of it sits behind GFX_GRADE, so the
// plain program is untouched when the grade is off.
export const GRADE_GLSL=`
#ifdef GFX_GRADE
precision highp sampler3D;
uniform sampler3D gradeA;uniform sampler3D gradeB;uniform vec4 gradeMix;uniform vec4 gradeLens;
float gradeNoise(vec2 p,float s){vec3 q=fract(vec3(p.xyx)*.1031+s*.1379);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
// Red and blue part company a little towards the corners, as they do through real glass.
vec3 gradeFringe(vec3 c,vec2 uv){
 vec2 d=(uv-.5)*vec2(gradeLens.x,1.);float r2=dot(d,d)/(.25*(gradeLens.x*gradeLens.x+1.));
 vec2 o=(uv-.5)*r2*gradeMix.w;
 return vec3(texture2D(map,uv-o).r,c.g,texture2D(map,uv+o).b);}
// c: the tone-mapped colour, linear 0..1. Returns the finished, display-encoded pixel.
vec3 gradeLook(vec3 c,vec2 uv){
 vec2 d=(uv-.5)*vec2(gradeLens.x,1.);float r2=dot(d,d)/(.25*(gradeLens.x*gradeLens.x+1.)),v=1./(1.+gradeMix.y*r2);
 c*=v*v;                                                   // vignette: round whatever the window shape
 vec3 e=pow(clamp(c,0.,1.),vec3(1./2.2)),p=e*gradeLens.z+gradeLens.w;
 e=mix(texture(gradeA,p).rgb,texture(gradeB,p).rgb,gradeMix.x);
 float l=dot(e,vec3(.2126,.7152,.0722));
 // Grain changes at film rate, not at the display's, and is strongest in the mid-tones.
 e+=(gradeNoise(gl_FragCoord.xy,gradeLens.y)-.5)*gradeMix.z*(.3+2.8*l*(1.-l));
 // Less than one step of fixed noise breaks up the bands in a smooth sky.
 e+=(gradeNoise(gl_FragCoord.xy,7.)+gradeNoise(gl_FragCoord.xy,19.)-1.)/255.;
 return e;}
#endif
`;
export const GRADE_FRINGE=`
#ifdef GFX_GRADE
 c=gradeFringe(c,vUv);
#endif
`;
export const GRADE_APPLY=`
#ifdef GFX_GRADE
 gl_FragColor=vec4(gradeLook(c,vUv),1.);return;
#endif
`;

// hooks: {wanted(key):bool, report(key,info), state():{minute,rain,cloud,inside,cut,subject:{matrix,size}|null}, show:bool}
// chunks: {aoApply, occluded} from cinematic.js. pass(material,target) draws its full-screen quad.
export function createPost(T,renderer,pass,hooks,chunks={}){
 const shader=(fragmentShader,uniforms,defines)=>new T.ShaderMaterial({vertexShader:VERT,fragmentShader,uniforms,defines,depthTest:false,depthWrite:false,toneMapped:false});
 const compiled=m=>renderer.properties.get(m).currentProgram?.diagnostics?.runnable!==false;
 const said={};
 function say(key,info){const k=JSON.stringify(info);if(said[key]!==k){said[key]=k;hooks.report?.(key,info);}}
 let now=0,dt=1/60,smoothDt=1/60,state={};

 // -- blur --
 const bu={map:{value:null},depthMap:{value:null},reproject:{value:new T.Matrix4()},toSubject:{value:new T.Matrix4()},fromSubject:{value:new T.Matrix4()},
  boxCentre:{value:new T.Vector3()},boxHalf:{value:new T.Vector3()},shape:{value:new T.Vector4()},texel:{value:new T.Vector2()},nearFar:{value:new T.Vector2()},
  aoMap:{value:null},aoDepth:{value:null},aoSize:{value:new T.Vector2()},aoNearFar:{value:new T.Vector2()}};
 const source=MOTION(chunks.aoApply??'',chunks.occluded??''),show=hooks.show?{GFX_BLUR_SHOW:1}:{};
 let motion=null,motionAo=null,target=null,blurFailed=false;
 const viewProj=new T.Matrix4(),prevViewProj=new T.Matrix4(),inverse=new T.Matrix4(),subjectNow=new T.Matrix4(),subjectPrev=new T.Matrix4(),m=new T.Matrix4(),forward=new T.Vector3(),probe=new T.Vector4();
 let pose=null,hadSubject=false,cutKey,quiet=0,cuts=0,streak=0,saidAt=0;
 const blurWanted=()=>!blurFailed&&!!hooks.wanted?.('blur');
 function forget(){pose=null;hadSubject=false;}
 function blur(colour,depth,view,width,height,ao){
  if(!blurWanted()||!depth){forget();if(!blurFailed)say('blur',{ready:false,taps:0,maxPixels:0,shutter:0,streak:0,why:undefined});return null;}
  try{
   view.getWorldDirection(forward);
   const e=view.matrixWorld.elements,cur={x:e[12],y:e[13],z:e[14],fx:forward.x,fy:forward.y,fz:forward.z};
   viewProj.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse);
   // A cut the game announced keeps the blur off while the camera glides to its new seat; one the pass
   // notices itself (teleport, room, respawn) only needs the history dropped.
   const announced=state.cut!==cutKey,cut=announced||cameraCut(pose,cur,dt);
   if(cut){if(pose)cuts++;quiet=Math.max(quiet,announced&&cutKey!==undefined?BLUR.holdCut:BLUR.holdJump);cutKey=state.cut;}
   const strength=cut?0:clamp01((BLUR.fadeIn-quiet)/BLUR.fadeIn);quiet=Math.max(0,quiet-dt);
   const subject=state.subject?.matrix?state.subject:null;
   if(subject)subjectNow.copy(subject.matrix);
   let drawn=null;
   if(strength>0){
    const scale=shutterScale(smoothDt)*strength,maxPx=BLUR.maxPixels*height/720,dead=BLUR.deadPixels*height/720;
    // Composed in double precision, so a camera at rest gives exactly no motion instead of float noise.
    inverse.copy(viewProj).invert();bu.reproject.value.multiplyMatrices(prevViewProj,inverse);
    const r=bu.reproject.value.elements;let still=true;for(let i=0;i<16;i++)if(Math.abs(r[i]-(i%5?0:1))>2e-6){still=false;break;}
    const carried=!!subject&&hadSubject;
    if(carried){
     m.copy(subjectNow).invert();bu.toSubject.value.multiplyMatrices(m,inverse);bu.fromSubject.value.multiplyMatrices(prevViewProj,subjectPrev);
     const box=subjectBox(subject.size);bu.boxCentre.value.fromArray(box.centre);bu.boxHalf.value.fromArray(box.half);
    }
    // For reports: the streak, in pixels, of a point eight metres out near the right edge.
    probe.set(.85,-.15,0,1);const pz=(view.far+view.near-2*view.far*view.near/8)/(view.far-view.near);probe.z=pz;probe.applyMatrix4(bu.reproject.value);
    streak=probe.w>0?Math.min(maxPx,Math.hypot((.85-probe.x/probe.w)*width/2,(-.15-probe.y/probe.w)*height/2)*scale):0;
    if(!still||hooks.show){
     if(!target||target.width!==width||target.height!==height){target?.dispose();target=new T.WebGLRenderTarget(width,height,{type:T.HalfFloatType,minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:false});}
     bu.map.value=colour;bu.depthMap.value=depth;bu.shape.value.set(scale,maxPx,dead,carried?1:0);bu.texel.value.set(1/width,1/height);bu.nearFar.value.set(view.near,view.far);
     let program;
     if(ao){for(const k of ['aoMap','aoDepth','aoSize','aoNearFar'])bu[k].value=ao[k].value;program=motionAo??=shader(source,bu,{TAPS:BLUR.taps,GFX_AO:1,...show});}
     else program=motion??=shader(source,bu,{TAPS:BLUR.taps,...show});
     pass(program,target);
     if(!compiled(program))throw Error('motion blur shader failed to compile');   // every frame: a rehearsed shader (gfx-warm.js) is only known to work once it has really drawn
     drawn={texture:target.texture,occluded:!!ao};
    }
   }else streak=0;
   prevViewProj.copy(viewProj);pose=cur;hadSubject=!!subject;if(subject)subjectPrev.copy(subjectNow);
   if(now-saidAt>.2){saidAt=now;say('blur',{ready:true,taps:BLUR.taps,maxPixels:Math.round(BLUR.maxPixels*height/720),shutter:+(BLUR.exposure*60).toFixed(2),exposure:BLUR.exposure,streak:Math.round(streak*10)/10,strength:+strength.toFixed(2),cuts,subject:hadSubject,afterOcclusion:!!ao,objects:'driven vehicle only',why:undefined});}
   return drawn;
  }catch(err){
   blurFailed=true;console.warn('Motion blur unavailable',err);forget();target?.dispose();target=null;
   say('blur',{ready:false,taps:0,maxPixels:0,shutter:0,streak:0,why:String(err?.message??err)});return null;
  }
 }

 // -- grade --
 const N=GRADE.size,lut=()=>{const t=new T.Data3DTexture(new Uint8Array(N*N*N*4),N,N,N);t.format=T.RGBAFormat;t.type=T.UnsignedByteType;t.minFilter=t.magFilter=T.LinearFilter;t.wrapS=t.wrapT=t.wrapR=T.ClampToEdgeWrapping;t.unpackAlignment=1;t.colorSpace=T.NoColorSpace;return t;};
 const gu={gradeA:{value:null},gradeB:{value:null},gradeMix:{value:new T.Vector4()},gradeLens:{value:new T.Vector4()}};
 const size=new T.Vector2();
 let front=null,back=null,gradeFailed=false,liveKey='',live=null,liveLook='',nextKey='',next=null,nextLook='',fade=-1;
 const baked={},partial={};let bakes=0;   // finished tables by name; partial: one being baked a slice a frame
 const gradeWanted=()=>!gradeFailed&&!!hooks.wanted?.('grade');
 const table=name=>{if(!baked[name]){baked[name]=bakeLut(tableGrade(name),N,partial.name===name?partial.data:undefined,partial.name===name?partial.done:0);if(partial.name===name)partial.name=null;bakes++;}return baked[name];};
 // Every look is baked once, a slice a frame in the background, so a change of hour or weather never waits for one.
 function prewarm(){
  if(!partial.name){const name=TABLES.find(k=>!baked[k]);if(!name)return;partial.name=name;partial.data=new Uint8Array(N*N*N*4);partial.done=0;partial.grade=tableGrade(name);}
  bakeLut(partial.grade,N,partial.data,partial.done,partial.done+1);
  if(++partial.done>=N){baked[partial.name]=partial.data;partial.name=null;bakes++;}
 }
 function fill(texture,parts){for(const [name] of parts)table(name);mixTables(parts,baked,texture.image.data);texture.needsUpdate=true;}
 // Returns the uniforms for the final shader, or null when the grade is off (the old fixed look then runs).
 function grade(){
  if(!gradeWanted()){if(front){front.dispose();back.dispose();front=back=null;liveKey='';fade=-1;}if(!gradeFailed)say('grade',{ready:false,look:'fixed',lutSize:0,why:undefined});return null;}
  try{
   const parts=lookMix(state),key=mixKey(parts);
   if(!front){
    front=lut();back=lut();fill(front,parts);back.image.data.set(front.image.data);back.needsUpdate=true;
    liveKey=key;const aim=gradeFor(state);live=aim.grade;liveLook=aim.look;
   }else if(fade<0&&key!==liveKey){
    // The share of each look moved: remix the spare table from the baked ones and fade over to it.
    fill(back,parts);const aim=gradeFor(state);nextKey=key;next=aim.grade;nextLook=aim.look;fade=0;
   }else if(fade>=0){
    fade+=dt/GRADE.fade;
    if(fade>=1){fade=-1;const t=front;front=back;back=t;liveKey=nextKey;live=next;liveLook=nextLook;}
   }else prewarm();
   const mix=fade<0?0:fade*fade*(3-2*fade);
   // The lens extras follow the cross-fade so they arrive with the table they belong to.
   const from=live,to=fade<0?live:next,at=k=>from[k]+(to[k]-from[k])*mix;
   renderer.getDrawingBufferSize(size);
   gu.gradeA.value=front;gu.gradeB.value=back;gu.gradeMix.value.set(mix,at('vignette'),at('grain'),at('fringe'));
   gu.gradeLens.value.set(size.x/Math.max(1,size.y),Math.floor(now*GRADE.grainRate)%4096,(N-1)/N,.5/N);
   say('grade',{ready:true,look:liveLook,mix:liveKey,lutSize:N,baked:bakes,vignette:+at('vignette').toFixed(3),grain:+at('grain').toFixed(3),fringe:+at('fringe').toFixed(4),dither:true,why:undefined});
   return gu;
  }catch(err){failGrade(err);return null;}
 }
 function failGrade(err){gradeFailed=true;console.warn('Colour grade unavailable',err);front?.dispose();back?.dispose();front=back=null;say('grade',{ready:false,look:'fixed',lutSize:0,why:String(err?.message??err)});}
 // cinematic.js calls this once its graded final program has drawn.
 function checkGrade(material){if(!compiled(material))failGrade(Error('grade shader failed to compile'));}

 // Once a frame, before anything else: the clock and the game state both passes read.
 function frame(){
  const t=performance.now()/1000;dt=now?Math.min(.5,Math.max(1/1000,t-now)):1/60;now=t;smoothDt+=(Math.min(.1,dt)-smoothDt)*.15;
  try{state=hooks.state?.()??{};}catch{state={};}
 }
 // Nothing is drawn through this after a dispose (the level left Cinematic), so the report must not go on saying ready.
 function dispose(){target?.dispose();target=null;front?.dispose();back?.dispose();front=back=null;liveKey='';fade=-1;forget();for(const k in said)delete said[k];hooks.report?.('blur',{ready:false});hooks.report?.('grade',{ready:false});}
 function destroy(){dispose();motion?.dispose();motionAo?.dispose();}
 return {frame,blur,grade,checkGrade,dispose,destroy,needsDepth:blurWanted,gradeUniforms:gu};
}
