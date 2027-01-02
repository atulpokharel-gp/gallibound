// Optional film-style finish: HDR scene buffer, soft bloom from bright light, filmic tone curve,
// a warm/cool grade, vignette and a little grain. One extra half-resolution blur chain; no dependencies
// beyond the Three.js core already served by the game. Screen-space ambient occlusion (gfx-ao.js) joins the
// chain when its feature is on: it darkens the scene colour before bloom reads it.
import {createSsao,AO_APPLY,AO} from './gfx-ao.js';
import {createShafts} from './gfx-shafts.js';
import {createPost,GRADE_GLSL,GRADE_FRINGE,GRADE_APPLY} from './gfx-post.js';
import {HORIZON_GLSL} from './gfx-reflect.js';
import {createLens} from './gfx-lens.js';
const VERT='varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
// Light sources keep their full value: occlusion belongs to reflected light, not to a lamp or a lit sign.
const OCCLUDED=`
#ifdef GFX_AO
{float gL=max(c.r,max(c.g,c.b));c*=mix(AO_VALUE,1.,smoothstep(1.1,3.2,gL));}
#endif
`;
const BRIGHT=`uniform sampler2D map;uniform float threshold;varying vec2 vUv;
#ifdef GFX_AO
uniform sampler2D aoMap;
#define AO_VALUE texture2D(aoMap,vUv).r
#endif
// A mirror-like glint of a low sun (a car roof, wet asphalt) is hundreds of times brighter than a lamp; fed to the
// blur as it is, it would wash out a third of the picture. What goes into the glow is capped at a lamp's strength.
void main(){vec3 c=texture2D(map,vUv).rgb;${OCCLUDED}float l=max(c.r,max(c.g,c.b));c*=min(1.,4./max(l,1e-4));gl_FragColor=vec4(c*smoothstep(threshold,threshold+.9,min(l,4.)),1.);}`;
const BLUR=`uniform sampler2D map;uniform vec2 step;varying vec2 vUv;
void main(){vec3 c=texture2D(map,vUv).rgb*.227;
c+=(texture2D(map,vUv+step*1.385).rgb+texture2D(map,vUv-step*1.385).rgb)*.316;
c+=(texture2D(map,vUv+step*3.231).rgb+texture2D(map,vUv-step*3.231).rgb)*.070;
gl_FragColor=vec4(c,1.);}`;
const FINAL=`uniform sampler2D map;uniform sampler2D glow;uniform float exposure;uniform float bloom;uniform float time;varying vec2 vUv;
// Reconstruct the actual view-space position, including sloping roads.
// Misses retain the HDR environment already evaluated by the road material.
uniform sampler2D zBuffer;
uniform mat4 projection, inverseProjection;
uniform vec2 pixel;
uniform float wet;
uniform float crease; // 0 when the picture that arrives is already occluded (blurred, or out of focus)
vec3 positionAt(vec2 uv){
 vec4 v=inverseProjection*vec4(uv*2.-1.,textureLod(zBuffer,uv,0.).r*2.-1.,1.);
 return v.xyz/v.w;
}
float occlusion(vec3 pos,vec3 n,vec2 offset){
 vec3 v=positionAt(vUv+offset)-pos;
 float len=length(v);
 return max(dot(n,v)/max(.001,len)-.15,0.)*(1.-smoothstep(.04,.95,len));
}
vec3 roadBounce(vec3 c,vec3 pos,vec3 n,float film){
 vec3 ray=reflect(normalize(pos),n);
 float travel=.1,stepLength=.12;
 float gloss=pow(1.-clamp(dot(n,-normalize(pos)),0.,1.),3.);
 for(int i=0;i<21;i++){
  float from=travel;
  travel+=stepLength;
  stepLength*=1.2;
  vec3 pt=pos+ray*travel;
  if(pt.z>-.12)break;
  vec4 q=projection*vec4(pt,1.);
  vec2 uv=q.xy/q.w*.5+.5;
  vec2 edge=min(uv,1.-uv);
  if(min(edge.x,edge.y)<.001)break;
  float behind=positionAt(uv).z-pt.z;
  if(behind>0. && behind<stepLength*2.+.4){
   for(int j=0;j<4;j++){
    float mid=.5*(from+travel);
    vec3 s=pos+ray*mid;
    vec4 p=projection*vec4(s,1.);
    vec2 hit=p.xy/p.w*.5+.5;
    if(positionAt(hit).z>s.z){travel=mid;uv=hit;}else from=mid;
   }
   float fade=smoothstep(0.,.09,min(edge.x,edge.y))*(1.-smoothstep(12.,25.,travel));
   vec2 blur=pixel*vec2(1.,3.)*(1.15-film)*min(4.,travel);
   vec3 bounce=textureLod(map,uv,0.).rgb*.4+
    (textureLod(map,uv+blur,0.).rgb+textureLod(map,uv-blur,0.).rgb)*.3;
   return mix(c,min(bounce,vec3(3.)),fade*film*(.24+.54*gloss));
  }
 }
 return c;
}
vec3 film(vec3 x){return clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);}
float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+time)*43758.5453);}
#ifdef GFX_AO
${AO_APPLY}
#define AO_VALUE aoAt(vUv)
#endif
${GRADE_GLSL}void main(){
 vec4 base=texture2D(map,vUv);
 vec3 c=base.rgb;${GRADE_FRINGE}
 vec3 pos=positionAt(vUv);
 vec3 geom=cross(dFdx(pos),dFdy(pos));
 vec3 n=geom/max(length(geom),1e-10);
 if(pos.z> -50.){
  #ifndef GFX_AO
  if(crease>.5){
  vec2 a=pixel*clamp(80./max(-pos.z,1.),2.,14.);
  vec2 x=vec2(a.x,0.),y=vec2(0.,a.y);
  float ao=occlusion(pos,n,x)+occlusion(pos,n,-x)+occlusion(pos,n,y)+occlusion(pos,n,-y);
  ao+=occlusion(pos,n,a*.46)+occlusion(pos,n,-a*.46)+occlusion(pos,n,(x-y)*.46)+occlusion(pos,n,(y-x)*.46);
  c*=max(.48,1.-ao*.21);}
  #endif
  if(wet>.5 && base.a<.98 && base.a>.05)
    c=roadBounce(c,pos,n,1.-base.a);
 }
 ${OCCLUDED}
 c+=texture2D(glow,vUv).rgb*bloom;
#ifdef GFX_AO_SHOW
 gl_FragColor=vec4(vec3(pow(aoAt(vUv),1./2.2)),1.);return;
#endif
 c=film(c*exposure*.78);${GRADE_APPLY} float l=dot(c,vec3(.2126,.7152,.0722));
 c=mix(vec3(l),c,1.06);                                   // a touch more colour
 c=mix(c,c*c*(3.-2.*c),.22);                              // gentle contrast curve
 c+=mix(vec3(-.004,.001,.005),vec3(.018,.006,-.01),l);   // cool shadows, warm highlights
 vec2 d=vUv-.5;c*=1.-dot(d,d)*.42;                        // vignette
 c=pow(max(c,0.),vec3(1./2.2));
 c+=(hash(vUv*vec2(1920.,1080.))-.5)*.006;
 gl_FragColor=vec4(c,1.);}`;

// ao: {wanted():bool, failed(err), report(info)} from the caller; omitted means no occlusion pass.
// shafts: {wanted():bool, report(info), …light sources} (gfx-shafts.js); omitted means no volumetric light.
// post: hooks for gfx-post.js (motion blur, colour grade); omitted means neither.
// lens: hooks for gfx-lens.js (heat haze, depth of field, eye adaptation); omitted means none of them.
export function createCinematic(T,renderer,{ao=null,shafts=null,post:postHooks=null,lens:lensHooks=null}={}){
 const size=new T.Vector2(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1),quadScene=new T.Scene();
 const mesh=new T.Mesh(new T.PlaneGeometry(2,2));mesh.frustumCulled=false;quadScene.add(mesh);quadScene.userData.everyFrame=true; // gfx-warm.js: these passes are redrawn each frame, so a rehearsal may compile them without drawing
 const material=(fragmentShader,uniforms,defines={})=>new T.ShaderMaterial({vertexShader:VERT,fragmentShader,uniforms,defines,depthTest:false,depthWrite:false,toneMapped:false});
 const bright=material(BRIGHT,{map:{value:null},threshold:{value:1.25}});
 const blur=material(BLUR,{map:{value:null},step:{value:new T.Vector2()}});
 const final=material(FINAL,{map:{value:null},glow:{value:null},exposure:{value:1},bloom:{value:.20},wet:{value:0},crease:{value:1},pixel:{value:new T.Vector2()},projection:{value:null},inverseProjection:{value:null},zBuffer:{value:null},time:{value:0}});
 // The occluded variants are separate programs, so the plain chain pays nothing when the pass is off.
 const aoUniforms={aoMap:{value:null},aoDepth:{value:null},aoSize:{value:new T.Vector2()},aoNearFar:{value:new T.Vector2()}};
 const brightAo=material(BRIGHT,{...bright.uniforms,aoMap:aoUniforms.aoMap},{GFX_AO:1}),finalAo=material(FINAL,{...final.uniforms,...aoUniforms},ao?.show?{GFX_AO:1,GFX_AO_SHOW:1}:{GFX_AO:1}); // show: the bare occlusion, for checks
 let sceneTarget=null,glowA=null,glowB=null,width=0,height=0,failed=false,ssao=null,aoFailed=false,depthOn=false,aoSaid='';
 let haze=null,hazeFailed=false,hazeSaid='';const hazeWanted=()=>!!shafts&&!hazeFailed&&shafts.wanted();
 const pass=(shader,target)=>{mesh.material=shader;renderer.setRenderTarget(target);renderer.render(quadScene,camera);};
 // gfx-post: motion blur sits between occlusion and bloom; the grade is a variant of the final program.
 const post=postHooks?createPost(T,renderer,pass,postHooks,{aoApply:AO_APPLY,occluded:OCCLUDED}):null;
 const lens=lensHooks?createLens(T,renderer,pass,lensHooks,{aoApply:AO_APPLY,occluded:OCCLUDED}):null;
 const finalGrade=post&&material(FINAL,{...final.uniforms,...post.gradeUniforms},{GFX_GRADE:1}),finalAoGrade=post&&material(FINAL,{...final.uniforms,...aoUniforms,...post.gradeUniforms},{GFX_AO:1,GFX_GRADE:1});
 let aoOn=false;
 function say(info){const key=JSON.stringify(info);if(key!==aoSaid){aoSaid=key;ao?.report?.(info);}}
 const supported=renderer.capabilities.isWebGL2!==false&&(renderer.extensions.has('EXT_color_buffer_float')||renderer.extensions.has('EXT_color_buffer_half_float'));
 function resize(){
  renderer.getDrawingBufferSize(size);
  aoOn=!!ao&&!aoFailed&&ao.wanted();
  const depth=aoOn||hazeWanted()||!!post?.needsDepth()||!!lens?.needsDepth();   // light shafts, blur, heat haze and focus read depth too
  if(size.x===width&&size.y===height&&sceneTarget&&depth===depthOn)return;
  width=size.x;height=size.y;depthOn=depth;
  for(const t of [sceneTarget,glowA,glowB])t?.dispose();
  const options={type:T.HalfFloatType,minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:false};
  sceneTarget=new T.WebGLRenderTarget(width,height,{...options,depthBuffer:true,samples:Math.min(2,renderer.capabilities.maxSamples??0)});
  // The target is multisampled; Three resolves its depth into this texture along with the colour.
  {sceneTarget.depthTexture=new T.DepthTexture(width,height);sceneTarget.depthTexture.minFilter=sceneTarget.depthTexture.magFilter=T.NearestFilter;}
  if(!aoOn)ssao?.dispose();if(!hazeWanted())haze?.dispose();
  const w=Math.max(2,width>>2),h=Math.max(2,height>>2);
  glowA=new T.WebGLRenderTarget(w,h,options);glowB=new T.WebGLRenderTarget(w,h,options);
 }
 // Returns the occlusion texture, or null when the pass is off or has failed (the chain then runs plain).
 function occlusion(scene,view){
  if(!depthOn||!aoOn)return null;
  try{
   ssao??=createSsao(T,renderer,pass);
   const map=ssao.render(sceneTarget.depthTexture,view,scene.fog,width,height);
   aoUniforms.aoMap.value=map;aoUniforms.aoDepth.value=sceneTarget.depthTexture;aoUniforms.aoSize.value.set(...ssao.size);aoUniforms.aoNearFar.value.set(view.near,view.far);
   say({ready:true,mode:'ssao',samples:AO.samples,halfRes:true,size:ssao.size,radius:AO.radius,intensity:AO.intensity,floor:AO.floor,blurTaps:AO.blurTaps,maxDistance:AO.maxDistance,msaa:sceneTarget.samples,cards:undefined,materials:undefined,fields:undefined,fieldMs:undefined,wall:undefined,ground:undefined,why:undefined});
   return map;
  }catch(err){
   aoFailed=true;console.warn('Screen-space occlusion unavailable',err);ssao?.destroy();ssao=null;ao.failed?.(err);return null;
  }
 }
 // Volumetric light (gfx-shafts.js). Returns the texture bloom and the final pass read: the scene with the
 // scattered light added, or the scene untouched when the pass is off, idle or has failed.
 function scattered(scene,view){
  if(!depthOn||!hazeWanted()){if(hazeSaid!=='off'){hazeSaid='off';haze?.dispose();if(!hazeFailed)shafts?.report?.({ready:false,mode:'off',steps:0,lamps:0,beams:0,size:undefined,why:undefined});}return sceneTarget.texture;}
  try{
   haze??=createShafts(T,renderer,pass,shafts);
   const lit=haze.render(sceneTarget.texture,sceneTarget.depthTexture,view,scene,width,height),info={ready:true,...haze.info,size:haze.size,why:undefined};
   const key=JSON.stringify(info);if(key!==hazeSaid){hazeSaid=key;shafts.report?.(info);}
   return lit;
  }catch(err){
   hazeFailed=true;hazeSaid='';console.warn('Volumetric light unavailable',err);haze?.destroy();haze=null;shafts.report?.({ready:false,mode:'failed',why:String(err?.message??err)});return sceneTarget.texture;
  }
 }
 function render(scene,view,wet=false){
  if(failed||!supported){renderer.render(scene,view);return false;}
  // Accumulate the scene and post passes. Otherwise the performance HUD
  // counts only the last full-screen triangle pair.
  const reset=renderer.info.autoReset;
  if(reset){renderer.info.reset();renderer.info.autoReset=false;}
  try{
   post?.frame();lens?.frame();resize();
   renderer.setRenderTarget(sceneTarget);renderer.render(scene,view);
   const shade=occlusion(scene,view);
   const hazed=scattered(scene,view);   // volumetric light: after occlusion is worked out, before blur and bloom read the scene
   // gfx-post: blur hands back the colour the rest of the chain reads (already occluded when the occlusion
   // pass is on), or null when nothing moved. Order: scene, occlusion, blur, bloom, tone curve, grade.
   const moved=post?.blur(hazed,sceneTarget.depthTexture,view,width,height,shade&&!ao?.show?aoUniforms:null)??null,blurred=moved?.texture??hazed;let lit=!!shade&&!moved?.occluded;
   // gfx-lens: heat haze, then depth of field, after motion blur and before bloom reads the picture. It hands back
   // the colour it was given when neither has anything to do. It also meters the frame for the exposure below.
   const seen=lens&&depthOn&&!ao?.show?lens.apply(blurred,sceneTarget.depthTexture,view,width,height,lit?aoUniforms:null):null,colour=seen?.texture??blurred;if(seen?.occluded)lit=false;
   const graded=!ao?.show&&post?.grade(),brightPass=lit?brightAo:bright,finalPass=graded?(lit?finalAoGrade:finalGrade):lit?finalAo:final;
   bright.uniforms.map.value=colour;pass(brightPass,glowA);
   for(let i=0;i<2;i++){
    const spread=1+i*1.6;
    blur.uniforms.map.value=glowA.texture;blur.uniforms.step.value.set(spread/glowA.width,0);pass(blur,glowB);
    blur.uniforms.map.value=glowB.texture;blur.uniforms.step.value.set(0,spread/glowA.height);pass(blur,glowA);
   }
   final.uniforms.zBuffer.value=sceneTarget.depthTexture;
   final.uniforms.projection.value=view.projectionMatrix;
   final.uniforms.inverseProjection.value=view.projectionMatrixInverse;
   final.uniforms.pixel.value.set(1/width,1/height);
   final.uniforms.wet.value=wet?1:0;final.uniforms.crease.value=shade||seen?.soft?0:1;
   final.uniforms.map.value=colour;final.uniforms.glow.value=glowA.texture;
   final.uniforms.exposure.value=renderer.toneMappingExposure*(lens?.exposure??1);   // eye adaptation
   final.uniforms.time.value=(performance.now()%1000)/1000;
   pass(finalPass,null);
   if(graded)post.checkGrade(finalPass);
   else if([brightPass,blur,finalPass].some(m=>renderer.properties.get(m).currentProgram?.diagnostics?.runnable===false))throw Error('finishing shader failed to compile');
   return true;
  }catch(err){
   // Never let a missing float-buffer extension take the game down: fall back to the plain renderer.
   failed=true;console.warn('Cinematic finish unavailable',err);
   renderer.setRenderTarget(null);renderer.render(scene,view);return false;
  }finally{renderer.info.autoReset=reset;}
 }
 function dispose(){for(const t of [sceneTarget,glowA,glowB])t?.dispose();sceneTarget?.depthTexture?.dispose();ssao?.dispose();haze?.dispose();post?.dispose();lens?.dispose();sceneTarget=glowA=glowB=null;width=height=0;aoSaid='';hazeSaid='';}
 return {render,dispose,get available(){return supported&&!failed;}};
}

// Asphalt stays dielectric. The clear film fills small pores first, then forms
// larger reflective patches. Scene alpha is free in the opaque HDR pass.
export function roadFinish(material, worldTiles=false){
 const wet={value:0};
 material.customProgramCacheKey=()=>worldTiles?'street-tile':'street-ribbon';
 material.onBeforeCompile=shader=>{
  shader.uniforms.rainFilm=wet;
  shader.vertexShader='varying vec3 streetPoint;\n'+shader.vertexShader.replace('#include <project_vertex>',`
   vec4 posStreet=vec4(transformed,1.);
   #ifdef USE_INSTANCING
    posStreet=instanceMatrix*posStreet;
   #endif
   streetPoint=(modelMatrix*posStreet).xyz;
   #include <project_vertex>
   ${worldTiles?`vMapUv=streetPoint.xz/3.;
    vNormalMapUv=vMapUv;vRoughnessMapUv=vMapUv;`:''}`);
  shader.fragmentShader='varying vec3 streetPoint; uniform float rainFilm;\n'+shader.fragmentShader
   .replace('#include <roughnessmap_fragment>',`
    #include <roughnessmap_fragment>
    vec2 p=streetPoint.xz;
    float film=0.;
    if(rainFilm>0.){
     float ripple=sin(p.x*2.3+sin(p.y*2.7))+cos(p.y*1.6+p.x*1.17)+.48*sin(6.*p.x-4.*p.y);
     film=rainFilm*mix(.22,1.,smoothstep(-1.,1.35,ripple+(1.-roughnessFactor)*1.4));
     diffuseColor.rgb*=mix(vec3(1.),vec3(.31,.36,.4),rainFilm);
     roughnessFactor=mix(roughnessFactor,.33-.245*film,rainFilm);
    }`)
   .replace('#include <normal_fragment_maps>',`
    #include <normal_fragment_maps>
    normal=normalize(mix(normal,nonPerturbedNormal,film*.93));`)
   // Seen low, the wet road would mirror the whole sky map and turn white: see HORIZON_GLSL (gfx-reflect.js).
   .replace('#include <lights_fragment_end>',`
    #ifdef RE_IndirectSpecular
    ${HORIZON_GLSL('rainFilm')}
    #endif
    #include <lights_fragment_end>`)
   .replace('#include <dithering_fragment>',`
    #include <dithering_fragment>
    gl_FragColor.a=1.-film*.85;`);
 };
 return value=>{wet.value=value?1:0;};
}

// Smooth twilight, with separate curves for direct and indirect light.
// Even during the darkest hours drivers need to see obstacles.
export function lightAt(minutes){
 const h=((minutes%1440)+1440)%1440/60;
 const ramp=(a,b)=>{const k=Math.max(0,Math.min(1,(h-a)/(b-a)));return k*k*(3-2*k);};
 const day=ramp(5,7)*(1-ramp(18,20));
 const high=ramp(6,11)*(1-ramp(15,19));
 const dusk=day*(1-high);
 const lamps=1-ramp(5.3,7)*(1-ramp(17,19.3));
 return {day,high,dusk,lamps,sun:.26+day*(2.75+high*.92),
  ambient:.72+day*.45,environment:.17+day*.415,exposure:1.18-day*.17,
  sky:.055+day*(.38+.27*high)};
}
