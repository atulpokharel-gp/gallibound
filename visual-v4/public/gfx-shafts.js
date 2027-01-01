// Volumetric light: light with body. One half-resolution pass in the cinematic.js chain adds what the air
// scatters towards the lens, then a depth-aware blur and upsample put it on the HDR scene before bloom.
//   sun      a short jittered march along each view ray. Where the sun's shadow map is live ('shadowmap') every
//            step asks it whether the air there is lit, so shafts are cut by the real roofline. Without one
//            ('screen') the depth buffer stands in: open sky between the pixel and the sun's place on screen
//            lets light through, and a flat share of scatter covers the sun being out of view.
//   lights   street lamps, headlights and a room's doorway are cones with no shadow map: the 1/d² fall along
//            the ray is integrated exactly (equi-angular steps, Kulla & Fajardo 2012), so a few steps are enough.
// The amount of air comes from the scene's own fog, which the weather thickens in rain, and from the clock.
// No Three.js import: the pass is handed T, and the pure parts are tested under node.

export const SHAFTS={
 steps:14,          // march steps per half-resolution pixel (sun)
 density:.010,      // scattering per metre in clear midday air at the street's base fog
 fogRef:.0077,      // the fog density that counts as clear air; thicker fog scatters in proportion
 anisotropy:.4,     // Henyey-Greenstein g: how much more light goes on forwards than sideways
 maxDistance:48,    // metres marched; the shadow map does not reach much further
 sun:.22,           // gain on the sun's scatter
 ceiling:.2,        // the sun's scatter bends over before this, so a hazy view keeps its contrast
 open:.32,          // share kept by a view with no shadow in it: haze over open ground is the fog's job, shafts are the edges
 ambient:.2,        // share of sunlight assumed to reach air the shadow map or the screen cannot answer for
 skyDistance:150,   // metres; depth beyond this counts as open sky for the screen route
 blurTaps:3,        // blur reach each side, in half-res pixels
 maxLamps:8,maxBeams:4,   // nearest street lamps and headlight pairs that get a cone
 lightSteps:4,      // steps per cone
 lampReach:55,beamReach:70,   // metres from the lens beyond which a cone is not drawn
 lamp:{range:7.5,outer:62,inner:20,gain:.2,color:[1,.72,.4]},
 beam:{range:18,outer:17,inner:4,gain:.42,color:[1,.93,.78],height:.62,pitch:.11},
 door:{range:6.5,outer:38,inner:10,gain:.28,air:1.2},   // daylight through a room's doorway; air: the room's dust, as a fog ratio
 indoorY:-20,       // below this the camera is in a room (they sit at y=-40) and the sun is off
};
export const MAX_LIGHTS=SHAFTS.maxLamps+SHAFTS.maxBeams;

// ---- Pure parts ----
const sat=x=>Math.min(1,Math.max(0,x)),ramp=(a,b,x)=>{const t=sat((x-a)/(b-a));return t*t*(3-2*t);},bump=(h,c,w)=>Math.max(0,1-((h-c)/w)**2);
// Henyey-Greenstein, times 4π so that even scattering is 1.
export const phase=(cos,g)=>(1-g*g)/Math.pow(1+g*g-2*g*cos,1.5);
// 1 while the sun is up, easing to 0 across dawn and dusk. minutes = clock minutes.
export function daylight(minutes){const h=(((minutes%1440)+1440)%1440)/60;return Math.min(ramp(5.3,6.4,h),1-ramp(18.9,20,h));}
// Morning mist and evening smoke hold more light than midday air.
export function hazeAt(minutes){const h=(((minutes%1440)+1440)%1440)/60;return 1+.75*bump(h,7.5,3)+.8*bump(h,18,2.5)+.15*(1-daylight(minutes));}
// How strongly the sun draws shafts, 0..~1.3. intensity: the sun light's own, which the weather has already dimmed;
// cloud 0..1 takes the rest, because a covered sun casts no beam at all; elevation = sine of its height.
export function sunShaft({minutes=720,intensity=2.45,cloud=0,elevation=.6}={}){
 return daylight(minutes)*Math.min(1.3,Math.max(0,intensity)/2.45)*Math.pow(1-sat(cloud),1.5)*ramp(0,.09,elevation);
}
// Scattering per metre for a fog density.
export const airDensity=(fog,minutes)=>SHAFTS.density*Math.max(.75,(fog||SHAFTS.fogRef)/SHAFTS.fogRef)*hazeAt(minutes);
// Headlights come on in the dark and in thick air.
export const beamsOn=(minutes,fog)=>Math.max(1-daylight(minutes),ramp(1.5,2.2,(fog||0)/SHAFTS.fogRef));
// The nearest `max` of `list` ({x,y,z,range}) to the eye, none behind it or beyond `reach`. Each gets a weight
// that falls to 0 at the distance of the first one left out, so moving never pops a cone in or out.
export function pickLights(list,eye,forward,max,reach){
 const near=[];
 for(const l of list){
  const dx=l.x-eye.x,dy=l.y-eye.y,dz=l.z-eye.z,d=Math.hypot(dx,dy,dz);
  if(d>reach||dx*forward.x+dy*forward.y+dz*forward.z<-l.range)continue;
  near.push({light:l,d});
 }
 near.sort((a,b)=>a.d-b.d);
 const edge=near.length>max?near[max].d:reach;
 return near.slice(0,max).map(n=>({light:n.light,weight:sat((edge-n.d)/8)})).filter(n=>n.weight>0);
}
// Which route the sun takes this frame.
export function sunRoute({strength=0,indoor=false,shadows=false,map=null,reversed=false}={}){
 if(indoor||strength<=.004)return 'off';
 return shadows&&!reversed&&map&&!map.isWebGLCubeRenderTarget&&map.depthTexture?'shadowmap':'screen';
}

// ---- The pass ----
const VERT='varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
// Depth in; (scattered light, view distance) out.
const SCATTER=`uniform sampler2D depthMap;uniform vec2 texel;uniform vec2 invProj;uniform vec2 nearFar;uniform mat4 camWorld;
uniform vec3 sunDir;uniform vec3 sunCol;uniform vec4 air;uniform vec4 look;uniform vec2 sunUv;
#ifdef SHADOW
#ifdef SHADOW_COMPARE
uniform sampler2DShadow shadowMap;
#else
uniform sampler2D shadowMap;
#endif
uniform mat4 shadowMatrix;uniform float shadowBias;
#ifdef CASCADES
uniform mat4 shadowMatrixFar;uniform float cascadeSplit;
#endif
#endif
uniform int lightCount;uniform vec4 lightPos[MAX_LIGHTS];uniform vec4 lightAxis[MAX_LIGHTS];uniform vec4 lightCol[MAX_LIGHTS];
varying vec2 vUv;
float dist(vec2 uv){float d=texture2D(depthMap,uv).x;return nearFar.x*nearFar.y/(nearFar.y-d*(nearFar.y-nearFar.x));}
void main(){
 vec2 uv=(floor(gl_FragCoord.xy)*2.+.5)*texel;
 float z=dist(uv);
 vec3 v=vec3((uv*2.-1.)*invProj,-1.);float stretch=length(v);
 vec3 ro=camWorld[3].xyz,rd=normalize(mat3(camWorld)*v);
 float far=z*stretch,tEnd=min(far,air.z);
 // A fixed pattern per pixel: nothing changes from frame to frame, and the blur that follows averages it away.
 float jit=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
 vec3 sum=vec3(0.);
 if(sunCol.r+sunCol.g+sunCol.b>0.){
  float g=air.y,ph=(1.-g*g)/pow(1.+g*g-2.*g*dot(rd,sunDir),1.5),lit;
#ifdef SHADOW
  // Steps crowd towards the lens, where a shaft is narrow on screen.
  float acc=0.,all=0.;
  for(int i=0;i<STEPS;i++){
   float u=(float(i)+jit)/float(STEPS),t=tEnd*u*u;
#ifdef CASCADES
   // Two maps side by side in one atlas (gfx-shadows.js): the near one up to its hand-over depth, then the far one.
   vec3 wp=ro+rd*t;bool close=t<cascadeSplit*stretch;
   vec4 sc=(close?shadowMatrix:shadowMatrixFar)*vec4(wp,1.);sc.xyz/=sc.w;
   vec2 q=vec2((sc.x-(close?0.:.5))*2.,sc.y),e=min(q,1.-q);float inside=smoothstep(0.,.03,min(e.x,e.y))*step(0.,sc.z)*step(sc.z,1.);
#else
   vec4 sc=shadowMatrix*vec4(ro+rd*t,1.);sc.xyz/=sc.w;
   vec2 e=min(sc.xy,1.-sc.xy);float inside=smoothstep(0.,.08,min(e.x,e.y))*step(0.,sc.z)*step(sc.z,1.);
#endif
#ifdef SHADOW_COMPARE
   float open=texture(shadowMap,vec3(sc.xy,sc.z-shadowBias));
#else
   float open=step(sc.z-shadowBias,texture2D(shadowMap,sc.xy).r);
#endif
   float k=exp(-air.x*t)*u;all+=k;acc+=mix(look.x,open,inside)*k;
  }
  lit=air.x*acc*tEnd*2./float(STEPS)*mix(1.,OPEN,smoothstep(.55,1.,acc/all));
#else
  // No shadow map: sky seen between here and the sun's place on screen lets the light through.
  float open=look.x;
  if(look.z>0.){
   float s=0.,w=0.;
   for(int i=0;i<STEPS;i++){
    float u=(float(i)+jit)/float(STEPS),k=1.-u*.55;
    s+=k*step(look.y,dist(clamp(mix(uv,sunUv,u*.92),vec2(0.),vec2(1.))));w+=k;
   }
   open=mix(open,s/w,look.z);
  }
  lit=(1.-exp(-air.x*tEnd))*open*mix(1.,OPEN,smoothstep(.55,1.,open));
#endif
  sum=sunCol*lit*ph;sum=look.w*(1.-exp(-sum/look.w));
 }
 // Cones. The light's 1/d² along the ray integrates to an arctangent, so steps are spread evenly in angle as
 // seen from the light and only the cone's soft edge is left to them.
 vec3 glow=vec3(0.);
 for(int i=0;i<MAX_LIGHTS;i++){
  if(i>=lightCount)break;
  vec4 P=lightPos[i],A=lightAxis[i],C=lightCol[i];
  vec3 q=P.xyz-ro;float tc=dot(q,rd),h2=dot(q,q)-tc*tc,R2=P.w*P.w;
  if(h2>=R2)continue;
  float reach=sqrt(R2-h2),t0=max(0.,tc-reach),t1=min(far,tc+reach);
  if(t1<=t0)continue;
  float soft=P.w*.035,h=sqrt(h2+soft*soft),a0=atan((t0-tc)/h),a1=atan((t1-tc)/h),acc=0.;
  for(int s=0;s<LIGHT_STEPS;s++){
   float t=tc+h*tan(mix(a0,a1,(float(s)+fract(jit+float(s)*.618))/float(LIGHT_STEPS)));
   vec3 d=ro+rd*t-P.xyz;float l=length(d),c=dot(d,A.xyz)/max(l,.001),edge=1.-l/P.w;
   acc+=(smoothstep(A.w,C.a,c)+(A.w<.7?.07:0.))*edge*edge*exp(-air.w*air.w*t*t);
  }
  glow+=C.rgb*acc*(a1-a0)/(h*float(LIGHT_STEPS));
 }
 gl_FragColor=vec4(sum+1.6*(1.-exp(-glow/1.6)),z);}`;
// Separable blur that will not cross a depth step.
const SMOOTH=`uniform sampler2D map;uniform vec2 step;varying vec2 vUv;
void main(){vec4 c=texture2D(map,vUv);vec3 sum=c.rgb;float w=1.,tol=.25+.06*c.a;
 for(int i=1;i<=TAPS;i++){float k=exp(-float(i*i)/float(TAPS*TAPS)*1.4);
  for(int s=-1;s<=1;s+=2){vec4 t=texture2D(map,vUv+step*float(i*s));float g=k*max(0.,1.-abs(t.a-c.a)/(tol*float(i)));sum+=t.rgb*g;w+=g;}}
 gl_FragColor=vec4(sum/w,c.a);}`;
// Scene plus the half-resolution light, read back without bleeding across edges.
const ADD=`uniform sampler2D map;uniform sampler2D light;uniform sampler2D depthMap;uniform vec2 size;uniform vec2 nearFar;varying vec2 vUv;
void main(){
 float d=texture2D(depthMap,vUv).x,z=nearFar.x*nearFar.y/(nearFar.y-d*(nearFar.y-nearFar.x)),tol=.25+.06*z;
 vec2 p=vUv*size-.5,f=fract(p),b=(floor(p)+.5)/size,o=1./size;
 vec4 s00=texture2D(light,b),s10=texture2D(light,b+vec2(o.x,0.)),s01=texture2D(light,b+vec2(0.,o.y)),s11=texture2D(light,b+o);
 vec4 w=vec4((1.-f.x)*(1.-f.y),f.x*(1.-f.y),(1.-f.x)*f.y,f.x*f.y)+.02;
 w*=max(vec4(.001),1.-abs(vec4(s00.a,s10.a,s01.a,s11.a)-z)/tol);
#ifdef SHOW
 gl_FragColor=vec4((s00.rgb*w.x+s10.rgb*w.y+s01.rgb*w.z+s11.rgb*w.w)/(w.x+w.y+w.z+w.w),1.);
#else
 gl_FragColor=vec4(texture2D(map,vUv).rgb+(s00.rgb*w.x+s10.rgb*w.y+s01.rgb*w.z+s11.rgb*w.w)/(w.x+w.y+w.z+w.w),texture2D(map,vUv).a);
#endif
}`;

// pass(material,target) draws the caller's full-screen quad.
// hooks (all optional but sun): {sun:DirectionalLight, clock():minutes, cloud():0..1, street():bool, lamps:[[x,y,z]…],
//  lampGlow():0..1, vehicles():[{x,z,heading,length}], ground(x,z):y,
//  cascades():{map,near,far,split}|null the cascaded sun shadow while it is the one being drawn (gfx-shadows.js),
//  check:'show' draws the bare scattered light, 'screen' takes the no-shadow-map route (both for checks)}
export function createShafts(T,renderer,pass,hooks={}){
 const shader=(fragmentShader,uniforms,defines)=>new T.ShaderMaterial({vertexShader:VERT,fragmentShader,uniforms,defines,depthTest:false,depthWrite:false,toneMapped:false});
 const check=String(hooks.check??'');
 const vec4s=()=>Array.from({length:MAX_LIGHTS},()=>new T.Vector4());
 const uniforms={depthMap:{value:null},texel:{value:new T.Vector2()},invProj:{value:new T.Vector2()},nearFar:{value:new T.Vector2()},camWorld:{value:new T.Matrix4()},
  sunDir:{value:new T.Vector3(0,1,0)},sunCol:{value:new T.Vector3()},air:{value:new T.Vector4()},look:{value:new T.Vector4()},sunUv:{value:new T.Vector2()},
  shadowMap:{value:null},shadowMatrix:{value:new T.Matrix4()},shadowMatrixFar:{value:new T.Matrix4()},cascadeSplit:{value:0},shadowBias:{value:.0015},
  lightCount:{value:0},lightPos:{value:vec4s()},lightAxis:{value:vec4s()},lightCol:{value:vec4s()}};
 const defines={STEPS:SHAFTS.steps,MAX_LIGHTS,LIGHT_STEPS:SHAFTS.lightSteps,OPEN:SHAFTS.open.toFixed(3)};
 // One program per route, built the first time the route is taken.
 const routes={},scatter=key=>routes[key]??=shader(SCATTER,uniforms,key==='screen'?defines:{...defines,SHADOW:1,...(key.startsWith('compare')?{SHADOW_COMPARE:1}:{}),...(key.endsWith('+cascades')?{CASCADES:1}:{})});
 const smooth=shader(SMOOTH,{map:{value:null},step:{value:new T.Vector2()}},{TAPS:SHAFTS.blurTaps});
 const add=shader(ADD,{map:{value:null},light:{value:null},depthMap:{value:null},size:{value:new T.Vector2()},nearFar:{value:new T.Vector2()}},check.includes('show')?{SHOW:1}:{});
 let a=null,b=null,out=null,width=0,height=0,fullW=0,fullH=0;const checked=new Set();
 const eye=new T.Vector3(),forward=new T.Vector3(),tmp=new T.Vector3(),tmp2=new T.Vector3(),mat=new T.Matrix4(),sunPos=new T.Vector3(),info={};
 const cos=deg=>Math.cos(deg*Math.PI/180),lampList=[],beamList=[],chosen=[];
 let placeLamps=null,placeHeads=null,lookedAt=-1e9,room=null,roomAt=-1e9;

 function resize(w,h){
  if(out&&w===fullW&&h===fullH)return;
  dispose();fullW=w;fullH=h;width=Math.max(2,w>>1);height=Math.max(2,h>>1);
  const options={type:T.HalfFloatType,minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:false};
  const half={...options,minFilter:T.NearestFilter,magFilter:T.NearestFilter};
  a=new T.WebGLRenderTarget(width,height,half);b=new T.WebGLRenderTarget(width,height,half);out=new T.WebGLRenderTarget(w,h,options);
 }
 // A district's lamp heads are one instanced mesh (place-world.js); its matrices are read once.
 function districtLamps(scene,now){
  if(now-lookedAt>1000){
   lookedAt=now;const heads=scene.getObjectByName('lamp-heads')??null;
   if(heads!==placeHeads){placeHeads=heads;placeLamps=null;
    if(heads?.isInstancedMesh){placeLamps=[];heads.updateWorldMatrix(true,false);for(let i=0;i<heads.count;i++){heads.getMatrixAt(i,mat);tmp.setFromMatrixPosition(mat).applyMatrix4(heads.matrixWorld);placeLamps.push({x:tmp.x,y:tmp.y-.2,z:tmp.z,range:SHAFTS.lamp.range+1.6});}}}
  }
  return placeHeads&&placeLamps?{list:placeLamps,glow:sat((placeHeads.material.emissiveIntensity??0)/3),color:[1,.8,.55]}:null;
 }
 // Underground, the only daylight is the doorway panel (interior-view.js keeps its colour on the clock).
 function doorway(scene,now){
  if(now-roomAt>500){
   roomAt=now;room=null;
   scene.traverseVisible(o=>{if(room||!o.userData?.day?.isMaterial||!o.userData.lamps?.length)return;
    const panel=o.children.find(c=>c.material===o.userData.day);if(!panel)return;
    const p=panel.getWorldPosition(new T.Vector3()),c=new T.Vector3();for(const l of o.userData.lamps)c.add(l.getWorldPosition(tmp));c.divideScalar(o.userData.lamps.length);
    const into=c.sub(p).setY(0).normalize();room={x:p.x-into.x*.5,y:p.y+.9,z:p.z-into.z*.5,range:SHAFTS.door.range,axis:into.multiplyScalar(cos(34)).setY(-Math.sin(34*Math.PI/180)),color:o.userData.day.color};});
  }
  return room;
 }
 function put(i,l,axis,outer,inner,color,gain){
  uniforms.lightPos.value[i].set(l.x,l.y,l.z,l.range);uniforms.lightAxis.value[i].set(axis.x,axis.y,axis.z,cos(outer));
  uniforms.lightCol.value[i].set(color[0]*gain,color[1]*gain,color[2]*gain,cos(inner));
 }
 const DOWN={x:0,y:-1,z:0};
 function gather(scene,view,minutes,fogDensity,indoor,now){
  let n=0,lamps=0,beams=0;
  const fogRatio=Math.max(.75,(fogDensity||SHAFTS.fogRef)/SHAFTS.fogRef);
  if(indoor){
   const door=doorway(scene,now);
   if(door){const k=Math.max(0,(door.color.r+door.color.g+door.color.b)/3-.25)*SHAFTS.door.gain*SHAFTS.door.air;if(k>.002){put(n++,door,door.axis,SHAFTS.door.outer,SHAFTS.door.inner,[door.color.r,door.color.g,door.color.b],k);lamps++;}}
   return {n,lamps,beams,door:n};
  }
  const street=hooks.street?.()??true,district=street?null:districtLamps(scene,now);
  const glow=street?sat(hooks.lampGlow?.()??0):district?.glow??0;
  if(glow>.03){
   if(street&&!lampList.length&&hooks.lamps)for(const p of hooks.lamps)lampList.push({x:p[0],y:p[1],z:p[2],range:SHAFTS.lamp.range});
   const L=SHAFTS.lamp,color=district?.color??L.color;
   for(const c of pickLights(street?lampList:district.list,eye,forward,SHAFTS.maxLamps,SHAFTS.lampReach)){put(n++,c.light,DOWN,L.outer,L.inner,color,L.gain*glow*fogRatio*c.weight);lamps++;}
  }
  const on=beamsOn(minutes,fogDensity);
  if(on>.03&&hooks.vehicles){
   const B=SHAFTS.beam;beamList.length=0;
   for(const v of hooks.vehicles()){
    if(!Number.isFinite(v?.x)||!Number.isFinite(v.z)||!Number.isFinite(v.heading)||v.occupied===false)continue;
    const s=Math.sin(v.heading),c=Math.cos(v.heading),half=(v.length??4)*.5,x=v.x+s*half,z=v.z+c*half;
    beamList.push({x,y:(hooks.ground?.(x,z)??0)+B.height,z,range:B.range,s,c});
   }
   for(const p of pickLights(beamList,eye,forward,SHAFTS.maxBeams,SHAFTS.beamReach)){
    const l=p.light;tmp2.set(l.s*Math.cos(B.pitch),-Math.sin(B.pitch),l.c*Math.cos(B.pitch));
    put(n++,l,tmp2,B.outer,B.inner,B.color,B.gain*on*fogRatio*p.weight);beams++;
   }
  }
  return {n,lamps,beams,door:0};
 }

 // Returns the texture the rest of the chain should read: the scene with the light added, or the scene itself
 // when there is nothing to add this frame.
 function render(sceneTexture,depthTexture,view,scene,w,h){
  const now=performance.now(),minutes=hooks.clock?.()??720,fog=scene.fog?.isFogExp2?scene.fog.density:0,sun=hooks.sun;
  view.getWorldPosition(eye);view.getWorldDirection(forward);
  const indoor=eye.y<SHAFTS.indoorY,u=uniforms;
  let strength=0;
  if(sun&&!indoor){
   sun.getWorldPosition(sunPos);sun.target.getWorldPosition(tmp);u.sunDir.value.copy(sunPos).sub(tmp).normalize();
   strength=sunShaft({minutes,intensity:sun.intensity,cloud:hooks.cloud?.()??0,elevation:u.sunDir.value.y});
  }
  // The sun's own map, or the cascades standing in for it (hooks.cascades, from gfx-shadows.js).
  const split=hooks.cascades?.()??null,shadow=sun?.shadow,map=split?.map??shadow?.map??null;
  const route=sunRoute({strength,indoor,shadows:!check.includes('screen')&&renderer.shadowMap.enabled&&(!!split||!!sun?.castShadow&&!!shadow?.matrix),map,reversed:!!renderer.state?.buffers?.depth?.getReversed?.()});
  const lights=gather(scene,view,minutes,fog,indoor,now);
  u.lightCount.value=lights.n;
  const mode=route==='off'?(lights.door?'indoor':lights.n?'lights':'idle'):route;
  Object.assign(info,{mode,steps:route==='off'?0:SHAFTS.steps,lamps:lights.lamps,beams:lights.beams,sun:Math.round(strength*100)/100,shadowMap:route==='shadowmap'?(map.depthTexture.compareFunction?'pcf':renderer.shadowMap.type===T.VSMShadowMap?'vsm':'basic')+(split?', '+split.count+' cascades':''):'none'});
  if(route==='off'&&!lights.n)return sceneTexture;
  resize(w,h);
  const e=view.projectionMatrix.elements,sigma=indoor?SHAFTS.density:airDensity(fog,minutes);
  u.depthMap.value=depthTexture;u.texel.value.set(1/w,1/h);u.invProj.value.set(1/e[0],1/e[5]);u.nearFar.value.set(view.near,view.far);u.camWorld.value.copy(view.matrixWorld);
  u.air.value.set(sigma,SHAFTS.anisotropy,SHAFTS.maxDistance,indoor?0:fog);
  let key='screen',radial=0;
  if(route==='off')u.sunCol.value.set(0,0,0);
  else{
   const k=strength*SHAFTS.sun;u.sunCol.value.set(sun.color.r*k,sun.color.g*k,sun.color.b*k);
   if(route==='shadowmap'){
    key=(map.depthTexture.compareFunction?'compare':'plain')+(split?'+cascades':'');u.shadowMap.value=map.depthTexture;
    if(split){u.shadowMatrix.value.copy(split.near);u.shadowMatrixFar.value.copy(split.far);u.cascadeSplit.value=split.split;}
    else u.shadowMatrix.value.copy(shadow.matrix);
   }
   else{
    // Where the sun sits on screen; the radial look fades as it leaves the view or goes behind the lens.
    const facing=forward.dot(u.sunDir.value);
    if(facing>.05){tmp.copy(eye).addScaledVector(u.sunDir.value,1000).project(view);u.sunUv.value.set(tmp.x*.5+.5,tmp.y*.5+.5);radial=ramp(.05,.35,facing)*(1-ramp(1,2.4,Math.max(Math.abs(tmp.x),Math.abs(tmp.y))));}
   }
  }
  u.look.value.set(SHAFTS.ambient,Math.min(SHAFTS.skyDistance,view.far*.9),radial,SHAFTS.ceiling);
  const march=scatter(key);
  pass(march,a);
  smooth.uniforms.map.value=a.texture;smooth.uniforms.step.value.set(1/width,0);pass(smooth,b);
  smooth.uniforms.map.value=b.texture;smooth.uniforms.step.value.set(0,1/height);pass(smooth,a);
  const au=add.uniforms;au.map.value=sceneTexture;au.light.value=a.texture;au.depthMap.value=depthTexture;au.size.value.set(width,height);au.nearFar.value.copy(u.nearFar.value);
  pass(add,out);
  if(!checked.has(key)){checked.add(key);for(const m of [march,smooth,add])if(renderer.properties.get(m).currentProgram?.diagnostics?.runnable===false)throw Error('light scatter shader failed to compile');}
  return out.texture;
 }
 function dispose(){a?.dispose();b?.dispose();out?.dispose();a=b=out=null;width=height=fullW=fullH=0;}
 function destroy(){dispose();for(const m of Object.values(routes))m.dispose();smooth.dispose();add.dispose();}
 return {render,dispose,destroy,get size(){return [width,height];},get info(){return info;}};
}
