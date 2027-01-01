// One sky for both worlds: what you see, what lights the scene and what the fog fades into all come from the
// same sun model, so they agree at every hour and in every weather.
//   skyState(minutes,cloud,rain)   pure: where the sun and moon are, and every colour and strength that follows.
//   createSky({T,renderer,scene})  the dome, the image-based light baked from it, and the two photographed skies.
// The two shipped HDRIs (Poly Haven, CC0: kloofendal_48d_partly_cloudy_puresky, overcast_soil_puresky) give the
// cloud structure. Noon shows the clear one as photographed, turned so its sun sits where the light comes from;
// at other hours its clouds are cut out and relit over an analytic atmosphere, and weather fades to the overcast one.
// No Three.js import here, so the model runs under node:test.
const PI=Math.PI,D2R=PI/180;
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v)),mix=(a,b,t)=>a+(b-a)*t,smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a));return t*t*(3-2*t);};
const mix3=(a,b,t)=>[mix(a[0],b[0],t),mix(a[1],b[1],t),mix(a[2],b[2],t)],mul3=(a,k)=>[a[0]*k,a[1]*k,a[2]*k],add3=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const lum=c=>.2126*c[0]+.7152*c[1]+.0722*c[2],grey=(c,t)=>mix3(c,[lum(c),lum(c),lum(c)],t);
// sRGB hex to the linear colours the renderer works in.
export const linear=hex=>[hex>>16&255,hex>>8&255,hex&255].map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});

// The sun climbs from the far end of the street, stands high over its left side at noon (where the fixed light
// used to be) and sets behind the start; the moon takes a different arc so night shadows do not mirror the day's.
export const SKY=Object.freeze({
 sunrise:5.4,sunset:19.6,tilt:46.4*D2R,south:[-.8793,0,.4763],east:[.4763,0,.8793],
 moonrise:18.25,moonTilt:35*D2R,moonSouth:[.8,0,.6],moonEast:[-.6,0,.8],
 hdriSunAzimuth:.595,    // where the sun sits in the clear photograph, radians from +x towards +z
 env:1.3,                // strength of the baked sky as ambient light and reflection
 bakeMinutes:15,bakeMinutesTwilight:4,bakeCloud:.06,bakeRain:.2,
});
const arc=(a,east,south,tilt)=>{const c=Math.cos(a),s=Math.sin(a),u=Math.cos(tilt),v=Math.sin(tilt),x=c*east[0]+s*v*south[0],y=s*u,z=c*east[2]+s*v*south[2],l=Math.hypot(x,y,z);return [x/l,y/l,z/l];};
export function sunAt(minutes){
 const h=(((minutes%1440)+1440)%1440)/60,day=SKY.sunset-SKY.sunrise;
 const a=h>=SKY.sunrise&&h<SKY.sunset?(h-SKY.sunrise)/day*PI:PI+((h-SKY.sunset+24)%24)/(24-day)*PI;
 const sun=arc(a,SKY.east,SKY.south,SKY.tilt),moon=arc(((h-SKY.moonrise+24)%24)/12*PI,SKY.moonEast,SKY.moonSouth,SKY.moonTilt);
 return {sun,moon,elevation:Math.asin(clamp(sun[1],-1,1))/D2R,moonElevation:Math.asin(clamp(moon[1],-1,1))/D2R,azimuth:Math.atan2(sun[2],sun[0])};
}

const C={
 sunNoon:linear(0xffe5c6),sunWarm:linear(0xffa662),sunRed:linear(0xff6a30),moon:linear(0x90a9d3),
 hemiDay:linear(0xc9dbe8),hemiNight:linear(0x7193c5),hemiDusk:linear(0xe2c9b6),
 zenithDay:[.085,.135,.29],zenithDusk:[.07,.1,.2],zenithNight:[.008,.013,.03],
 horizonDay:[.5,.51,.53],horizonDusk:[.62,.36,.22],horizonNight:[.022,.032,.055],
 overDay:[.4,.415,.44],overNight:[.035,.04,.05],overHorizon:[.76,.73,.7],   // overHorizon: the overcast photograph at its horizon
 ground:[.16,.15,.14],
};
// Everything the renderer needs for one moment. cloud and rain are the weather's 0..1 values.
export function skyState(minutes,cloud=0,rain=0){
 const p=sunAt(minutes),e=p.elevation,c=clamp(cloud),r=clamp(rain);
 const cover=smooth(.1,.8,c),light=smooth(-7,10,e),dusk=Math.exp(-(((e-2)/9)**2))*smooth(-8,-1,e),night=1-smooth(-9,-3,e);
 const moonUp=smooth(-2,8,p.moonElevation),byMoon=e<-2.5;
 // A low sun barely reaches flat ground, so it is given more strength and the sky fill less: long shadows stay
 // readable. It reaches well into the morning: at 25 degrees the ground still gets under half of the sun, and with
 // the full fill a person's shadow on open paving was a tenth darker than the ground around it.
 const low=(1-smooth(8,45,e))*smooth(-2,4,e);
 // The directional light: the sun until it is just under the horizon, then the moon. Both are at zero where they swap.
 let sunColor=mix3(C.sunNoon,C.sunWarm,1-smooth(3,28,e));sunColor=mix3(C.sunRed,sunColor,smooth(-2,6,e));
 const dim=1-.72*c-.1*r;
 // The moon and the night fill are set so that the road, parked cars and people can be read away from the lamps.
 const lightColor=grey(byMoon?C.moon:sunColor,.6*cover),lightIntensity=(byMoon?.58*smooth(-3,-9,e)*moonUp:2.45*smooth(-2,13,e)*(.8+.2*smooth(13,40,e))*(1+.3*low))*dim;
 const hemiColor=grey(mix3(mix3(C.hemiNight,C.hemiDay,smooth(-8,6,e)),C.hemiDusk,.55*dusk),.6*cover),hemiIntensity=mix(.96,1.03,smooth(-8,6,e))*(1-.45*low*(1-cover))*(1-.22*c);
 // Sky colours. The fog takes the horizon, so far buildings fade into the sky behind them.
 const zenith=mix3(mix3(C.zenithNight,C.zenithDay,smooth(-8,10,e)),C.zenithDusk,.5*dusk);
 const clearHorizon=mix3(mix3(C.horizonNight,C.horizonDay,smooth(-7,8,e)),C.horizonDusk,.7*dusk);
 const overTint=mul3(mix3(C.overNight,C.overDay,light),1-.38*r);
 const horizon=mix3(clearHorizon,[overTint[0]*C.overHorizon[0],overTint[1]*C.overHorizon[1],overTint[2]*C.overHorizon[2]],cover);
 const hdri=smooth(10,32,e),dayTint=mul3(mix3([1.05,.95,.82],[1,1,1],smooth(12,35,e)),.85);
 const cloudLight=add3(mul3(sunColor,1.5*smooth(-5,12,e)),mul3(C.moon,.05*night*moonUp));
 const cloudShade=add3(add3(mul3(zenith,.7),mul3(clearHorizon,.45)),mul3([.012,.013,.017],night));
 const glow=mul3(sunColor,mix(.22,1,dusk)*smooth(-6,2,e)*(1-.8*cover));
 const disc=mul3(sunColor,mix(6,40,smooth(0,20,e))*smooth(-1.5,.5,e)*(1-cover));
 return {
  minutes,cloud:c,rain:r,cover,elevation:e,moonElevation:p.moonElevation,azimuth:p.azimuth,night,dusk,byMoon,
  sun:p.sun,moon:p.moon,lightDir:byMoon?p.moon:p.sun,lightColor,lightIntensity,hemiColor,hemiIntensity,
  zenith,horizon,ground:mul3(C.ground,mix(.06,1,light)*(1-.3*cover)),overTint,hdri,dayTint,cloudLight,cloudShade,glow,disc,
  moonDisc:mul3([.95,.97,1.05],1.5*night*moonUp*(1-cover)),stars:night*(1-cover),
  exposure:mix(1.2,1.04,smooth(-8,4,e))*(1+.1*dusk),fill:1-.3*low*(1-cover),   // fill: the same easing for the baked sky light
  // One number for how bright the whole sky is, so ambient light can follow the clock between bakes.
  level:mix(lum(zenith)*.6+lum(clearHorizon)*.4+lum(cloudLight)*.08,lum(overTint)*1.2,cover),
  // Cloud hides the sun, so shadows fade and their edges spread; moonlight throws only a faint one.
  shadowStrength:mix(1,.32,cover)*(byMoon?.5:1)*smooth(0,.25,lightIntensity),shadowSoftness:mix(1,3.4,cover)*(byMoon?1.8:1),
 };
}
// Baking the image-based light is the expensive part, so it only happens when the sky has visibly moved on.
export function needsBake(baked,now){
 if(!baked)return true;
 const twilight=Math.min(Math.abs(baked.elevation),Math.abs(now.elevation))<16,step=twilight?SKY.bakeMinutesTwilight:SKY.bakeMinutes;
 const gap=Math.abs(((now.minutes-baked.minutes+720)%1440+1440)%1440-720);
 return gap>=step||Math.abs(now.cloud-baked.cloud)>=SKY.bakeCloud||Math.abs(now.rain-baked.rain)>=SKY.bakeRain;
}

// ---- Three.js side ----
const SKY_GLSL=`
uniform sampler2D uClear;uniform sampler2D uOver;uniform float uPhoto;uniform float uRot;
uniform vec3 uSun;uniform vec3 uMoon;uniform vec3 uZenith;uniform vec3 uHorizon;uniform vec3 uGround;
uniform vec3 uCloudLight;uniform vec3 uCloudShade;uniform vec3 uDayTint;uniform vec3 uOverTint;uniform vec3 uGlow;uniform vec3 uDisc;uniform vec3 uMoonDisc;
uniform float uHdri;uniform float uCover;uniform float uStars;uniform float uFlash;
float gfxSkyStars(vec3 d){vec3 p=d*150.,i=floor(p),f=fract(p)-.5;float h=fract(sin(dot(i,vec3(127.1,311.7,74.7)))*43758.5453);
 return step(.988,h)*(1.-smoothstep(.02,.3,length(f)))*(.35+.65*fract(h*91.7));}
// detail 1.: the sky as seen. 0.: the sky as a light source, without the sun and moon discs (the lamp in the
// scene already stands for them) or stars.
vec3 gfxSky(vec3 d,float detail){
 float up=max(d.y,0.),sd=max(dot(d,uSun),0.);
 vec3 air=mix(uZenith,uHorizon,pow(1.-up,4.))+uGlow*(pow(sd,7.)*.32+pow(sd,60.)*.8);
 vec3 col=air;float cloud=0.;vec3 over=uOverTint*(.75+.5*up);
 if(uPhoto>.5){
  float cr=cos(uRot),sr=sin(uRot);vec3 q=normalize(vec3(d.x*cr-d.z*sr,max(d.y,.006),d.x*sr+d.z*cr));
  vec2 uv=vec2(atan(q.z,q.x)*.15915494+.5,asin(q.y)*.31830989+.5);
  vec3 c=min(texture2D(uClear,uv).rgb,vec3(5.));float l=dot(c,vec3(.2126,.7152,.0722));
  cloud=smoothstep(.58,.86,c.r/max(c.b,.001));                     // white is cloud, blue is open sky
  vec3 lit=uCloudShade+uCloudLight*smoothstep(.3,2.4,l)*(1.+1.4*pow(sd,3.));
  col=mix(mix(air,lit,cloud),c*uDayTint,uHdri);
  vec3 o=texture2D(uOver,uv).rgb;over=o*uOverTint+o*uFlash*vec3(.75,.82,1.);
 }
 if(detail>.5){
  float open=1.-cloud*.92;
  col+=uDisc*smoothstep(.99966,.99988,dot(d,uSun))*open;
  float md=dot(d,uMoon);col+=uMoonDisc*(smoothstep(.99955,.9998,md)*(.8+.2*smoothstep(.9996,1.,md))+pow(max(md,0.),900.)*.06)*open;
  if(uStars>.01)col+=vec3(.8,.87,1.)*gfxSkyStars(d)*uStars*open*smoothstep(.02,.22,d.y)*1.6;
 }
 col=mix(col,over,uCover);
 col=mix(col,uHorizon+uGlow*pow(sd,7.)*.32*(1.-uCover),exp(-up*13.));  // haze: the band the fog fades into
 if(d.y<0.)col=mix(col,uGround,smoothstep(0.,.3,-d.y));
 return col;
}`;
// The view ray from the lens terms of the projection alone: they are the same for the mirrored camera of
// gfx-reflect.js, whose near plane is tilted into the road and whose far plane therefore cannot be unprojected.
const DOME_VERT=`uniform mat4 uProj;uniform mat4 uCamWorld;varying vec3 vDir;
void main(){vDir=mat3(uCamWorld)*vec3((position.x+uProj[2][0])/uProj[0][0],(position.y+uProj[2][1])/uProj[1][1],-1.);gl_Position=vec4(position.xy,1.,1.);}`;
const DOME_FRAG=`varying vec3 vDir;${SKY_GLSL}
void main(){gl_FragColor=vec4(gfxSky(normalize(vDir),1.),1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;
const BAKE_VERT='varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const BAKE_FRAG=`varying vec2 vUv;${SKY_GLSL}
void main(){float a=(vUv.x-.5)*6.2831853,b=(vUv.y-.5)*3.1415927;gl_FragColor=vec4(gfxSky(vec3(cos(b)*cos(a),sin(b),cos(b)*sin(a)),0.),1.);}`;
const CLEAR='/assets/sky/kloofendal_48d_partly_cloudy_puresky_1k.hdr',OVERCAST='/assets/sky/overcast_soil_puresky_1k.hdr';

export function createSky({T,renderer,scene,report=()=>{}}){
 const vec=v=>({value:new T.Vector3(...v)}),U={
  uClear:{value:null},uOver:{value:null},uPhoto:{value:0},uRot:{value:0},uSun:vec([0,1,0]),uMoon:vec([0,-1,0]),
  uZenith:vec([0,0,0]),uHorizon:vec([0,0,0]),uGround:vec([0,0,0]),uCloudLight:vec([0,0,0]),uCloudShade:vec([0,0,0]),uDayTint:vec([1,1,1]),
  uOverTint:vec([0,0,0]),uGlow:vec([0,0,0]),uDisc:vec([0,0,0]),uMoonDisc:vec([0,0,0]),uHdri:{value:0},uCover:{value:0},uStars:{value:0},uFlash:{value:0},
  uProj:{value:new T.Matrix4()},uCamWorld:{value:new T.Matrix4()},
 };
 // One triangle over the whole view at the far plane: it costs only the pixels nothing else covered.
 const tri=new T.BufferGeometry();tri.setAttribute('position',new T.BufferAttribute(new Float32Array([-1,-1,0,3,-1,0,-1,3,0]),3));
 const domeMat=new T.ShaderMaterial({uniforms:U,vertexShader:DOME_VERT,fragmentShader:DOME_FRAG,depthWrite:false,fog:false});
 const dome=new T.Mesh(tri,domeMat);dome.name='gfx-sky';dome.frustumCulled=false;dome.renderOrder=1e4;dome.visible=false;dome.matrixAutoUpdate=false;
 dome.onBeforeRender=(r,s,cam)=>{U.uProj.value.copy(cam.projectionMatrix);U.uCamWorld.value.copy(cam.matrixWorld);};
 scene.add(dome);
 const bakeMat=new T.ShaderMaterial({uniforms:U,vertexShader:BAKE_VERT,fragmentShader:BAKE_FRAG,depthTest:false,depthWrite:false,toneMapped:false});
 const bakeScene=new T.Scene(),bakeCam=new T.OrthographicCamera(-1,1,1,-1,0,1),quad=new T.Mesh(new T.PlaneGeometry(2,2),bakeMat);quad.frustumCulled=false;bakeScene.add(quad);
 const fogColor=new T.Color(),backdrop=new T.Color();
 let pmrem=null,flat=null,env=null,baked=null,state=null,failed='',on=false,photos=null,loading=null,source='atmosphere',bakes=0,bakeMs=0,bakeMax=0,waited=0,said='',frameAt=0,bakedAt=0,bakeFrame=0;
 function say(extra={}){
  const info={ready:on&&!failed,source,pmremMs:Math.round(bakeMs*10)/10,pmremFirstMs:Math.round(bakeMax*10)/10,pmremFrameMs:Math.round(bakeFrame*10)/10,bakes,
   time:state?Math.round(state.minutes):undefined,elevation:state?Math.round(state.elevation*10)/10:undefined,moon:state?.byMoon,cloud:state?Math.round(state.cloud*100)/100:undefined,rain:state?Math.round(state.rain*100)/100:undefined,
   weather:state?(state.rain>.15?'rain':state.cover>.5?'overcast':'clear'):undefined,why:failed||undefined,...extra};
  const key=JSON.stringify(info);if(key!==said){said=key;report(info);}
 }
 async function loadPhotos(){
  try{
   const {HDRLoader}=await import('/vendor/loaders/HDRLoader.js'),loader=new HDRLoader();
   const maps=await Promise.all([loader.loadAsync(CLEAR),loader.loadAsync(OVERCAST)]);
   for(const t of maps){t.wrapS=T.RepeatWrapping;t.minFilter=t.magFilter=T.LinearFilter;t.generateMipmaps=false;t.needsUpdate=true;}
   photos=maps;if(on)usePhotos();
  }catch(err){console.warn('Sky photographs unavailable, using the analytic sky',err);}
 }
 function usePhotos(){U.uClear.value=photos[0];U.uOver.value=photos[1];U.uPhoto.value=1;source='hdri+atmosphere';baked=null;}
 function apply(s,flash){
  U.uSun.value.set(...s.sun);U.uMoon.value.set(...s.moon);U.uRot.value=SKY.hdriSunAzimuth-s.azimuth;
  for(const [k,v] of [['uZenith',s.zenith],['uHorizon',s.horizon],['uGround',s.ground],['uCloudLight',s.cloudLight],['uCloudShade',s.cloudShade],['uDayTint',s.dayTint],['uOverTint',s.overTint],['uGlow',s.glow],['uDisc',s.disc],['uMoonDisc',s.moonDisc]])U[k].value.set(...v);
  U.uHdri.value=s.hdri;U.uCover.value=s.cover;U.uStars.value=s.stars;U.uFlash.value=flash;
 }
 // The sky as a small panorama, then Three's prefilter into the same target each time: no allocation per bake.
 function bake(s){
  const t0=performance.now(),target=renderer.getRenderTarget(),flashNow=U.uFlash.value;
  pmrem??=new T.PMREMGenerator(renderer);
  flat??=new T.WebGLRenderTarget(512,256,{type:T.HalfFloatType,minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:false,generateMipmaps:false});
  flat.texture.mapping=T.EquirectangularReflectionMapping;
  U.uFlash.value=0;renderer.setRenderTarget(flat);renderer.render(bakeScene,bakeCam);U.uFlash.value=flashNow;   // a lightning flash is over before the next bake
  env=pmrem.fromEquirectangular(flat.texture,env);
  renderer.setRenderTarget(target);
  const ms=performance.now()-t0;baked=s;bakes++;bakeMs=ms;bakeMax=Math.max(bakeMax,ms);waited=0;bakedAt=frameAt;
 }
 // minutes: the game clock. weather: {cloud,rain,flash}. busy: the last frame ran long, so hold a bake back
 // (for two seconds at most) instead of stacking it on a spike.
 function frame(minutes,weather,{visible=true,busy=false,dt=.016}={}){
  if(failed)return null;
  // How long the frame that held a bake took, start to start (the first bake also compiles the prefilter shaders, so it is kept apart).
  const at=performance.now();if(bakedAt&&bakedAt===frameAt&&bakes>1)bakeFrame=at-frameAt;frameAt=at;
  try{
   if(!on){on=true;loading??=loadPhotos();if(photos)usePhotos();baked=null;}
   state=skyState(minutes,weather?.cloud??.05,weather?.rain??0);
   apply(state,weather?.flash??0);dome.visible=visible;
   if(needsBake(baked,state)){waited+=dt;if(!baked||!busy||waited>2)bake(state);}
   if(env&&scene.environment!==env.texture)scene.environment=env.texture;
   scene.environmentIntensity=SKY.env*state.fill*clamp(state.level/Math.max(baked.level,1e-4),.4,2.5);
   scene.background=backdrop.setRGB(...state.horizon);
   scene.fog?.color.copy(fogColor.setRGB(...state.horizon));
   say();return state;
  }catch(err){fail(err);return null;}
 }
 function fail(err){failed=String(err?.message??err);console.warn('Sky unavailable',err);off();say();}
 // Feature off, or indoors: hide the dome and let go of the GPU copies. The caller puts its own lighting back.
 function off(){
  if(!on&&!dome.visible)return;on=false;dome.visible=false;
  if(env&&scene.environment===env.texture)scene.environment=null;
  env?.dispose();flat?.dispose();pmrem?.dispose();env=flat=pmrem=null;baked=null;
  for(const t of photos??[])t.dispose();
  U.uClear.value=U.uOver.value=null;U.uPhoto.value=0;say();
 }
 say();
 return {frame,off,fail,get active(){return on&&!failed;},get state(){return state;},get failed(){return failed;},get environment(){return env?.texture??null;},
  dispose(){off();scene.remove(dome);tri.dispose();domeMat.dispose();bakeMat.dispose();quad.geometry.dispose();}};
}
