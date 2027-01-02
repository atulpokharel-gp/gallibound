// Three small lens effects for the cinematic.js chain, each with its own switch in gfx.js:
//   haze   heat haze. One full-screen pass that bends the picture a pixel or two where hot air really is: over
//          the exhaust of the car being driven while it idles or crawls, over its bonnet once the engine is
//          warm, over the steam and smoke sources the particle system is running, and low over sunlit dry
//          asphalt in the distance around noon. Nothing hot on screen, no pass.
//   dof    depth of field, for looking at something and never for getting about: the car at rest with the view
//          turned round it, or the person being spoken to on foot. One gather pass, and none when it is idle.
//   adapt  eye adaptation. The frame's brightness is measured on a 32 x 18 copy, and the exposure eases towards
//          what the eye would settle on for it, within a narrow range about what the hour expects, so a dark
//          lane opens up and a sunlit square closes down, but night stays night.
// Order in the chain: scene, occlusion, volumetric light, motion blur, HEAT HAZE, DEPTH OF FIELD, bloom, tone
// curve (its exposure times the ADAPTATION), grade. Haze comes before focus because it is in the world and the
// focus is in the lens; both come before bloom so a glow is of what is finally on screen.
// No Three.js import: the passes are handed T, and everything above "Passes" is pure and tested under node.

const clamp01=x=>x<0?0:x>1?1:x,smooth=(a,b,x)=>{const t=clamp01((x-a)/(b-a));return t*t*(3-2*t);};

// ---- Heat (pure) ----
export const HAZE={
 sources:4,           // point sources the pass takes at once
 maxPixels:5,         // the furthest a pixel is bent, at 720 lines (scaled with the picture height); a typical ripple is a quarter of it
 asphaltNear:16,asphaltFar:48,asphaltTop:1.5, // metres: the shimmer starts beyond `near`, is full by `far`, and lies under `top` above the road
 reach:38,            // metres: a source further from the camera than this is left out
 warmUp:75,coolDown:240, // seconds for an engine to come up to heat under way, and to lose it switched off
};
// How hot the air over dry asphalt is: a high sun, a clear sky, a dry road. 0 at night, under cloud, in the wet.
export function asphaltHeat({minute=720,cloud=0,rain=0,wet=0}={}){
 const h=(((minute%1440)+1440)%1440)/60,sun=smooth(9.5,11.5,h)*(1-smooth(14.5,16.5,h));
 return sun*(1-smooth(.2,.55,cloud))*(1-smooth(0,.1,rain))*(1-smooth(.02,.2,wet));
}
// One step of the engine's temperature, 0 cold .. 1 at working heat. load 0..1 is the throttle.
export function stepEngineHeat(temp,dt,{running=true,load=0}={}){
 return running?Math.min(1,temp+dt/HAZE.warmUp*(.6+1.4*clamp01(load))):Math.max(0,temp-dt/HAZE.coolDown);
}
// The plume at the tailpipe: strongest at idle, when the gas pools behind the car; the airstream takes it away.
export function exhaustHaze({running=true,electric=false,speed=0,load=0,temp=0}={}){
 if(!running||electric)return 0;
 return (.45+.3*clamp01(load)+.25*temp)*(1-smooth(2.5,11,Math.abs(speed)));
}
// The air over a warm bonnet: only once the engine is hot, and only standing or crawling.
export function bonnetHaze({electric=false,speed=0,temp=0}={}){
 return electric?0:.7*smooth(.55,.95,temp)*(1-smooth(1,7,Math.abs(speed)));
}
// Where the tailpipe and the bonnet are, from the car's pose. m: 16 column-major elements of its world matrix;
// the car's local +z looks forward. ground: the road's height under it. Returns [[x,y,z],[x,y,z]].
export function carHotSpots(m,{width=1.8,length=4.2,height=1.4}={},ground=0){
 const at=(lx,lz)=>[m[0]*lx+m[8]*lz+m[12],0,m[2]*lx+m[10]*lz+m[14]];
 const pipe=at(-width*.3,-length/2-.1),hood=at(0,length*.3);pipe[1]=ground+.34;hood[1]=ground+height*.72;
 return [pipe,hood];
}

// ---- Focus (pure) ----
export const DOF={
 taps:28,            // a fixed spiral: turned per pixel, sixteen of them left a dotted pattern on signs and lamps
 maxPixels:5.5,        // widest blur circle, at 720 lines
 aperture:.045,       // blur circle as a share of the picture height per unit of |1 - focus/distance|
 keep:.12,            // that much of |1 - focus/distance| past either end of what is in focus stays sharp too
 near:.5,             // what stands nearer than the subject blurs this much as far
 fade:.45,            // seconds to rack in and out
 rest:.8,             // metres a second: the car counts as standing below this
};
// Radius of the blur circle in pixels for something at `z` metres with everything from `from` to `to` in focus
// (a car from end to end, or both people in a conversation).
export function blurCircle(z,from,height=720,to=from){
 z=Math.max(z,.05);const k=z>to?1-to/z:Math.min(0,1-from/z),off=Math.max(0,Math.abs(k)-DOF.keep)*(k<0?DOF.near:1);
 return Math.min(DOF.maxPixels*height/720,off*DOF.aperture*height);
}
// Is this a moment for it? state: {foot, talking, orbit (the view is turned away from straight ahead), speed,
// inside, cockpit}. Never while getting about: a moving car, a walk, a cab view.
export function wantsFocus({foot=false,talking=false,orbit=false,speed=0,cockpit=false,force=false}={}){
 if(force)return true;
 if(foot)return !!talking;
 return !!orbit&&!cockpit&&Math.abs(speed)<DOF.rest;
}

// ---- Adaptation (pure) ----
export const ADAPT={
 size:[32,18],
 every:4,             // frames between readings
 lo:.8,hi:1.38,       // the exposure never leaves this range about what the hour sets
 power:.5,            // half of what would make every frame mid-grey: the eye compensates, it does not cancel
 up:.7,down:1.5,      // seconds: a bright place closes the eye quickly, a dark one opens it slowly
 dayKey:.105,nightKey:.042,insideKey:.06,cockpit:.65, // the brightness (geometric mean, after the hour's exposure) a frame is expected to have: measured on the open street at noon and at 23:00 in both worlds; the room figure is a guess between them. From the driver's seat the dark dashboard fills the lower third, so less is expected
 stops:16,floor:-12,  // the reading is log2 of the luminance, kept in bytes over this many stops from 2^floor
};
// What a frame is expected to read for the hour: the key the adaptation compares against.
export function expectedKey({minute=720,inside=false,cockpit=false}={}){
 if(inside)return ADAPT.insideKey;
 const h=(((minute%1440)+1440)%1440)/60,day=smooth(5,7.5,h)*(1-smooth(16.5,19.5,h));
 return Math.exp(Math.log(ADAPT.nightKey)*(1-day)+Math.log(ADAPT.dayKey)*day)*(cockpit?ADAPT.cockpit:1);
}
// The exposure factor the eye would settle on for a frame reading `lum` (already times the hour's exposure).
export function adaptTarget(lum,key){
 if(!(lum>0)||!(key>0))return 1;
 return Math.min(ADAPT.hi,Math.max(ADAPT.lo,Math.pow(key/lum,ADAPT.power)));
}
export function stepAdapt(cur,target,dt){
 const tau=target<cur?ADAPT.up:ADAPT.down;
 return cur+(target-cur)*(1-Math.exp(-Math.max(0,dt)/tau));
}
// The reading from the small buffer's bytes (R + G/255 hold log2 luminance): a geometric mean, weighted towards
// the middle of the picture, where the player is looking.
export function meanLuminance(bytes,w,h){
 let sum=0,total=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=(y*w+x)*4,v=(bytes[i]+bytes[i+1]/255)/255,u=(x+.5)/w-.5,t=(y+.5)/h-.5,k=1-.6*Math.min(1,(u*u+t*t)*4);
  sum+=(v*ADAPT.stops+ADAPT.floor)*k;total+=k;
 }
 return total?Math.pow(2,sum/total):0;
}

// ---- Passes ----
const VERT='varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const f=v=>v.toFixed(4);
// src[i] = where a source is on screen (uv), its distance, its strength. srcR[i] = its width and height on
// screen (uv of the picture height). ground = asphalt heat, the road's height, the near and far of the shimmer.
const HAZE_FRAG=`uniform sampler2D map;uniform sampler2D depthMap;uniform mat4 unproject;uniform vec4 src[${HAZE.sources}];uniform vec2 srcR[${HAZE.sources}];
uniform vec4 ground;uniform vec4 lens;uniform vec2 nearFar;varying vec2 vUv;
float viewZ(float d){return nearFar.x*nearFar.y/(nearFar.y-d*(nearFar.y-nearFar.x));}
float hash(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float wobble(vec2 p){vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),u.x),u.y);}
void main(){
 float d=texture2D(depthMap,vUv).x,z=viewZ(d),amount=0.;vec2 q=vec2(vUv.x*lens.x,vUv.y);
 // Hot air rising from a point: a column above it, over whatever lies behind it.
 for(int i=0;i<${HAZE.sources};i++){
  vec4 s=src[i];if(s.w<=0.)continue;
  vec2 o=(q-vec2(s.x*lens.x,s.y))/srcR[i];
  amount+=s.w*exp(-o.x*o.x*2.2)*smoothstep(-.5,.1,o.y)*(1.-smoothstep(.2,1.,o.y))*step(s.z-.4,z);
 }
 // The shimmer over a hot road: only low over the ground, only at a distance.
 if(ground.x>.001&&d<.99999){
  vec4 w=unproject*vec4(vUv*2.-1.,d*2.-1.,1.);float y=w.y/w.w-ground.y;
  amount+=ground.x*smoothstep(ground.z,ground.w,z)*(1.-smoothstep(${f(HAZE.asphaltTop*.25)},${f(HAZE.asphaltTop)},y))*smoothstep(-1.5,-.3,y);
 }
#ifdef GFX_HAZE_SHOW
 gl_FragColor=vec4(texture2D(map,vUv).rgb*.3+vec3(amount,amount*.35,0.)*1.5,1.);return;
#endif
 if(amount<.004){gl_FragColor=texture2D(map,vUv);return;}
 // Rising ripples: two layers of soft noise sliding up the picture at unrelated rates.
 vec2 p=q*vec2(46.,70.),off=vec2(wobble(p+vec2(0.,-lens.z*2.3))-.5,wobble(p*1.7+vec2(5.2,-lens.z*3.1))-.5)+.5*vec2(wobble(p*2.9+vec2(-lens.z*1.1,-lens.z*4.7))-.5,0.);
 vec2 uv=vUv+off*1.34*vec2(1./lens.x,1.)*lens.y*min(amount,1.); // off is .75 at the most, so maxPixels is what it says
 // Never pull something nearer (the car, a post) into the air behind it.
 if(viewZ(texture2D(depthMap,uv).x)<z-.5-.03*z)uv=vUv;
 gl_FragColor=vec4(texture2D(map,uv).rgb,texture2D(map,vUv).a);}`;
// Occlusion is laid on by the final pass, from the sharp picture's depth: over a soft street it would draw every
// kerb and crease as a hard dashed line. With focus at work it goes on first and is blurred with the rest.
const SHADE_FRAG=(aoApply,occluded)=>`uniform sampler2D map;varying vec2 vUv;
${aoApply}
#define AO_VALUE aoAt(vUv)
void main(){vec4 base=texture2D(map,vUv);vec3 c=base.rgb;${occluded}gl_FragColor=vec4(c,base.a);}`;
// focus = nearest distance in focus, aperture in pixels, widest circle in pixels, strength. reach = furthest in focus.
const DOF_FRAG=`uniform float reach;uniform sampler2D map;uniform sampler2D depthMap;uniform vec4 focus;uniform vec2 texel;uniform vec2 nearFar;varying vec2 vUv;
float viewZ(float d){return nearFar.x*nearFar.y/(nearFar.y-d*(nearFar.y-nearFar.x));}
float circle(float z){z=max(z,.05);float k=z>reach?1.-reach/z:min(0.,1.-focus.x/z);return min(focus.z,max(0.,abs(k)-${f(DOF.keep)})*(k<0.?${f(DOF.near)}:1.)*focus.y)*focus.w;}
void main(){
 vec4 base=texture2D(map,vUv);float z=viewZ(texture2D(depthMap,vUv).x),c=circle(z);
#ifdef GFX_DOF_SHOW
 gl_FragColor=vec4(vec3(c/max(focus.z,1e-3)),1.);return;
#endif
 if(c<.6){gl_FragColor=base;return;}
 vec3 sum=base.rgb;float total=1.;
 for(int i=0;i<TAPS;i++){
  float r=sqrt((float(i)+.5)/float(TAPS)),a=float(i)*2.3999632;vec2 uv=vUv+vec2(cos(a),sin(a))*r*c*texel;
  float zi=viewZ(texture2D(depthMap,uv).x);
  // What lies behind is fair to mix in. Something nearer only counts if its own blur reaches this far, so the
  // subject in focus keeps a clean edge against the soft street behind it.
  float w=zi>z-.25-.02*z?1.:clamp(circle(zi)-r*c+1.,0.,1.);
  sum+=min(texture2D(map,uv).rgb,vec3(24.))*w;total+=w;
 }
 gl_FragColor=vec4(sum/total,base.a);}`;
// The frame at thumbnail size: each texel the mean log2 luminance of a 4 x 4 spread of the scene, in two bytes.
const METER_FRAG=`uniform sampler2D map;uniform vec2 cell;varying vec2 vUv;
void main(){float sum=0.;
 for(int j=0;j<4;j++)for(int i=0;i<4;i++){
  vec3 c=texture2D(map,vUv+(vec2(float(i),float(j))-1.5)*cell*.25).rgb;
  sum+=log2(max(dot(min(c,vec3(64.)),vec3(.2126,.7152,.0722)),${(2**ADAPT.floor).toExponential(3)}));}
 float v=clamp((sum/16.-(${f(ADAPT.floor)}))/${f(ADAPT.stops)},0.,1.)*255.;
 gl_FragColor=vec4(floor(v)/255.,fract(v),0.,1.);}`;

// hooks: {wanted(key):bool, report(key,info), state():{…}, focusCheck:''|'on'|'show' (?gfxdof=), hazeCheck:''|'hot'|'show' (?gfxhaze=: a warm engine; where the air is bent, in orange)} from drive.js. state() gives
//   minute, cloud, rain, wet 0..1, inside, reduced (the player asked for less motion), ground (road height by the camera),
//   car: {matrix,size,ground,running,electric,speed,load}|null, hot: [{x,y,z,scale?}] (particle sources at work),
//   foot, talking, orbit, cockpit, speed, subject: {x,y,z}|null (what to focus on), with: a second point to keep sharp, depth: metres kept sharp round them, exposure (the hour's own).
// pass(material,target) draws cinematic.js's full-screen quad.
// glsl: gfx-ao.js's occlusion lookup and how cinematic.js applies it, for the shade pass above.
export function createLens(T,renderer,pass,hooks,glsl={}){
 const shader=(fragmentShader,uniforms,defines={})=>new T.ShaderMaterial({vertexShader:VERT,fragmentShader,uniforms,defines,depthTest:false,depthWrite:false,toneMapped:false});
 // Asked after every draw, not only the first: the first may be a rehearsal (gfx-warm.js) that has only sent the
 // shader off to be built, and a failure shows up when it is first really drawn with. It is one lookup.
 const compiled=m=>renderer.properties.get(m).currentProgram?.diagnostics?.runnable!==false;
 const said={};function say(key,info){const k=JSON.stringify(info);if(said[key]!==k){said[key]=k;hooks.report?.(key,info);}}
 const target=(w,h,type)=>new T.WebGLRenderTarget(w,h,{type,minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:false});
 const on=key=>!failed[key]&&!!hooks.wanted?.(key),failed={};
 let now=0,dt=1/60,state={},frameNo=0;
 const v4=new T.Vector4(),inverse=new T.Matrix4(),viewProj=new T.Matrix4();

 // -- haze --
 const hu={map:{value:null},depthMap:{value:null},unproject:{value:new T.Matrix4()},src:{value:Array.from({length:HAZE.sources},()=>new T.Vector4())},srcR:{value:Array.from({length:HAZE.sources},()=>new T.Vector2())},
  ground:{value:new T.Vector4()},lens:{value:new T.Vector4()},nearFar:{value:new T.Vector2()}};
 let hazeMat=null,hazeTarget=null,temp=hooks.hazeCheck==='hot'||hooks.hazeCheck==='show'?1:0,clock=0,hazeSaidAt=0;   // checks may start with the engine at working heat
 function haze(colour,depth,view,width,height){
  const S=state,car=S.car;
  // The engine keeps its heat whether or not anyone is drawing it.
  if(car)temp=stepEngineHeat(temp,dt,{running:car.running!==false,load:car.load??0});
  if(!on('haze')||!depth){hazeTarget?.dispose();hazeTarget=null;if(!failed.haze)say('haze',{ready:false,mode:'off',sources:0,asphalt:0,engine:+temp.toFixed(2),why:undefined});return colour;}
  if(S.reduced||S.inside){say('haze',{ready:true,mode:S.reduced?'still: reduced motion':'indoors',sources:0,asphalt:0,engine:+temp.toFixed(2),why:undefined});return colour;}
  try{
   // Candidates: the tailpipe, the bonnet, then the nearest of the particle sources at work.
   const list=[];
   if(car?.matrix){
    const [pipe,hood]=carHotSpots(car.matrix.elements,car.size,car.ground??S.ground??0),a=exhaustHaze({...car,temp}),b=bonnetHaze({...car,temp});
    if(a>.02)list.push({p:pipe,k:a,w:.55,h:1.5});if(b>.02&&!S.cockpit)list.push({p:hood,k:b,w:.8,h:1.1});
   }
   const e=view.matrixWorld.elements,near=[];
   for(const s of S.hot??[]){const dist=Math.hypot(s.x-e[12],s.y-e[13],s.z-e[14]);if(dist<HAZE.reach)near.push({p:[s.x,s.y,s.z],k:.8,w:.45*(s.scale??1),h:1.6*(s.scale??1),dist});}
   near.sort((p,q)=>p.dist-q.dist);list.push(...near);
   viewProj.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse);
   const aspect=width/height,scale=view.projectionMatrix.elements[5]*.5;let n=0;   // metres to uv of the picture height at one metre
   for(const s of list){
    if(n>=HAZE.sources)break;
    v4.set(s.p[0],s.p[1],s.p[2],1).applyMatrix4(viewProj);if(v4.w<.3||v4.w>HAZE.reach)continue;
    const x=v4.x/v4.w*.5+.5,y=v4.y/v4.w*.5+.5,hgt=s.h*scale/v4.w,wid=s.w*scale/v4.w;
    if(x<-wid/aspect||x>1+wid/aspect||y<-hgt||y>1)continue;
    hu.src.value[n].set(x,y,v4.w,s.k*(1-smooth(HAZE.reach*.6,HAZE.reach,v4.w)));hu.srcR.value[n].set(wid,hgt);n++;
   }
   for(let i=n;i<HAZE.sources;i++)hu.src.value[i].set(0,0,0,0);
   const asphalt=asphaltHeat(S)*(e[13]-(S.ground??0)<12?1:0);   // from a roof the road below is not seen edge-on
   if(now-hazeSaidAt>.25){hazeSaidAt=now;say('haze',{ready:true,mode:n||asphalt>.01?'drawn':'idle',sources:n,asphalt:+asphalt.toFixed(2),engine:+temp.toFixed(2),maxPixels:+(HAZE.maxPixels*height/720).toFixed(1),why:undefined});}
   if(!n&&asphalt<=.01)return colour;   // nothing hot in sight: no pass
   if(!hazeTarget||hazeTarget.width!==width||hazeTarget.height!==height){hazeTarget?.dispose();hazeTarget=target(width,height,T.HalfFloatType);}
   clock=(clock+dt)%600;
   hu.map.value=colour;hu.depthMap.value=depth;hu.unproject.value.copy(inverse.copy(viewProj).invert());
   hu.ground.value.set(asphalt*.42,S.ground??0,HAZE.asphaltNear,HAZE.asphaltFar);hu.lens.value.set(aspect,HAZE.maxPixels/720,clock,0);hu.nearFar.value.set(view.near,view.far);
   pass(hazeMat??=shader(HAZE_FRAG,hu,hooks.hazeCheck==='show'?{GFX_HAZE_SHOW:1}:{}),hazeTarget);
   if(!compiled(hazeMat))throw Error('heat haze shader failed to compile');   // every frame: see `compiled`
   return hazeTarget.texture;
  }catch(err){
   failed.haze=true;console.warn('Heat haze unavailable',err);hazeTarget?.dispose();hazeTarget=null;
   say('haze',{ready:false,mode:'failed',sources:0,asphalt:0,why:String(err?.message??err)});return colour;
  }
 }

 // -- depth of field --
 const du={reach:{value:0},map:{value:null},depthMap:{value:null},focus:{value:new T.Vector4()},texel:{value:new T.Vector2()},nearFar:{value:new T.Vector2()}};
 let dofMat=null,dofTarget=null,shadeMat=null,shadeTarget=null,shaded=false,rack=0,focusAt=6,reachAt=6,dofSaidAt=0;
 function dropFocus(){dofTarget?.dispose();shadeTarget?.dispose();dofTarget=shadeTarget=null;}
 function dof(colour,depth,view,width,height,ao){
  shaded=false;
  if(!on('dof')||!depth){rack=0;dropFocus();if(!failed.dof)say('dof',{ready:false,active:false,why:undefined});return colour;}
  try{
   const S=state,force=hooks.focusCheck==='on'||hooks.focusCheck==='show',want=wantsFocus({...S,force})&&!S.inside&&!!S.subject;
   rack=clamp01(rack+(want?dt:-dt)/DOF.fade);
   if(want){
    const e=view.matrixWorld.elements,along=s=>-((s.x-e[12])*e[8]+(s.y-e[13])*e[9]+(s.z-e[14])*e[10]),z=along(S.subject),z2=S.with?along(S.with):z;   // distance along the view
    const depthOf=S.depth??.4,near=Math.min(60,Math.max(.6,Math.min(z,z2)-depthOf)),far=Math.min(70,Math.max(.8,Math.max(z,z2)+depthOf)),k=rack<.05?1:1-Math.exp(-dt*6);
    focusAt+=(near-focusAt)*k;reachAt+=(far-reachAt)*k;
   }
   if(now-dofSaidAt>.25){dofSaidAt=now;say('dof',{ready:true,active:rack>0,strength:+rack.toFixed(2),focus:rack>0?[+focusAt.toFixed(1),+reachAt.toFixed(1)]:undefined,subject:S.foot?'person':'car',taps:DOF.taps,maxPixels:Math.round(DOF.maxPixels*height/720),why:undefined});}
   if(rack<=0){dropFocus();return colour;}   // getting about: no pass, and the buffer is given back
   if(!dofTarget||dofTarget.width!==width||dofTarget.height!==height){dofTarget?.dispose();dofTarget=target(width,height,T.HalfFloatType);}
   let source=colour;
   if(ao&&glsl.aoApply){
    if(!shadeTarget||shadeTarget.width!==width||shadeTarget.height!==height){shadeTarget?.dispose();shadeTarget=target(width,height,T.HalfFloatType);}
    shadeMat??=shader(SHADE_FRAG(glsl.aoApply,glsl.occluded),{...ao,map:{value:null}},{GFX_AO:1});shadeMat.uniforms.map.value=colour;
    pass(shadeMat,shadeTarget);if(!compiled(shadeMat))throw Error('depth of field shader failed to compile');
    source=shadeTarget.texture;
   }
   du.map.value=source;du.depthMap.value=depth;du.reach.value=reachAt;du.focus.value.set(focusAt,DOF.aperture*height,DOF.maxPixels*height/720,rack*rack*(3-2*rack));du.texel.value.set(1/width,1/height);du.nearFar.value.set(view.near,view.far);
   pass(dofMat??=shader(DOF_FRAG,du,{TAPS:DOF.taps,...(hooks.focusCheck==='show'?{GFX_DOF_SHOW:1}:{})}),dofTarget);
   if(!compiled(dofMat))throw Error('depth of field shader failed to compile');
   shaded=source!==colour;return dofTarget.texture;
  }catch(err){
   failed.dof=true;console.warn('Depth of field unavailable',err);dropFocus();rack=0;
   say('dof',{ready:false,active:false,why:String(err?.message??err)});return colour;
  }
 }

 // -- eye adaptation --
 const [MW,MH]=ADAPT.size,mu={map:{value:null},cell:{value:new T.Vector2(1/MW,1/MH)}},bytes=new Uint8Array(MW*MH*4);
 let meterMat=null,meter=null,reading=false,lum=0,factor=1,readings=0,adaptSaidAt=0;
 // Takes the scene colour (before haze and focus) now and then; the answer comes back a frame or two later
 // without the frame waiting for it. Without that kind of read (WebGL 1) the feature stays off.
 function measure(colour){
  if(!on('adapt')||typeof renderer.readRenderTargetPixelsAsync!=='function'){factor=1;readings=0;meter?.dispose();meter=null;if(!failed.adapt)say('adapt',{ready:false,factor:1,why:on('adapt')?'no asynchronous read':undefined});return;}
  try{
   const S=state,key=expectedKey(S);
   if(readings){const seen=lum*(S.exposure??1);factor=stepAdapt(factor,adaptTarget(seen,key),dt);
    if(now-adaptSaidAt>.25){adaptSaidAt=now;say('adapt',{ready:true,factor:+factor.toFixed(3),reads:+seen.toPrecision(3),expects:+key.toPrecision(3),range:[ADAPT.lo,ADAPT.hi],size:ADAPT.size,every:ADAPT.every,why:undefined});}}
   if(reading||frameNo%ADAPT.every)return;
   meter??=target(MW,MH,T.UnsignedByteType);mu.map.value=colour;
   pass(meterMat??=shader(METER_FRAG,mu),meter);
   if(!compiled(meterMat))throw Error('light meter shader failed to compile');
   reading=true;const from=meter;
   renderer.readRenderTargetPixelsAsync(from,0,0,MW,MH,bytes).then(()=>{reading=false;if(meter!==from)return;lum=meanLuminance(bytes,MW,MH);readings++;},err=>{reading=false;fail(err);});
  }catch(err){fail(err);}
 }
 function fail(err){if(failed.adapt)return;failed.adapt=true;factor=1;console.warn('Eye adaptation unavailable',err);meter?.dispose();meter=null;say('adapt',{ready:false,factor:1,why:String(err?.message??err)});}

 // Once a frame, before anything else: the clock and the game state the three read.
 function frame(){
  const t=performance.now()/1000;dt=now?Math.min(.25,Math.max(1/1000,t-now)):1/60;now=t;frameNo++;
  try{state=hooks.state?.()??{};}catch{state={};}
 }
 // The colour the rest of the chain reads: the one given, or a buffer of this module's with haze and focus in it.
 // ao: cinematic.js's occlusion uniforms while that is still to be applied, else null; `occluded` says whether it now has been, `soft` whether focus drew.
 function apply(colour,depth,view,width,height,ao=null){measure(colour);const bent=haze(colour,depth,view,width,height),texture=dof(bent,depth,view,width,height,ao);return {texture,occluded:shaded,soft:texture!==bent};}
 const needsDepth=()=>on('haze')||on('dof');
 function dispose(){for(const t of [hazeTarget,meter])t?.dispose();dropFocus();hazeTarget=meter=null;rack=0;factor=1;readings=0;for(const k in said)delete said[k];for(const k of ['haze','dof','adapt'])hooks.report?.(k,{ready:false});}
 function destroy(){dispose();hazeMat?.dispose();dofMat?.dispose();shadeMat?.dispose();meterMat?.dispose();}
 return {frame,apply,needsDepth,dispose,destroy,get exposure(){return factor;}};
}
