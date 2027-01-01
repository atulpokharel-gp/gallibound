// Optional film-style finish: HDR scene buffer, soft bloom from bright light, filmic tone curve,
// a warm/cool grade, vignette and a little grain. One extra half-resolution blur chain; no dependencies
// beyond the Three.js core already served by the game. Screen-space ambient occlusion (gfx-ao.js) joins the
// chain when its feature is on: it darkens the scene colour before bloom reads it.
import {createSsao,AO_APPLY,AO} from './gfx-ao.js';
import {createShafts} from './gfx-shafts.js';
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
void main(){vec3 c=texture2D(map,vUv).rgb;${OCCLUDED}float l=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*smoothstep(threshold,threshold+.9,l),1.);}`;
const BLUR=`uniform sampler2D map;uniform vec2 step;varying vec2 vUv;
void main(){vec3 c=texture2D(map,vUv).rgb*.227;
c+=(texture2D(map,vUv+step*1.385).rgb+texture2D(map,vUv-step*1.385).rgb)*.316;
c+=(texture2D(map,vUv+step*3.231).rgb+texture2D(map,vUv-step*3.231).rgb)*.070;
gl_FragColor=vec4(c,1.);}`;
const FINAL=`uniform sampler2D map;uniform sampler2D glow;uniform float exposure;uniform float bloom;uniform float time;varying vec2 vUv;
vec3 film(vec3 x){return clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);}
float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+time)*43758.5453);}
#ifdef GFX_AO
${AO_APPLY}
#define AO_VALUE aoAt(vUv)
#endif
void main(){
 vec3 c=texture2D(map,vUv).rgb;${OCCLUDED}
 c+=texture2D(glow,vUv).rgb*bloom;
#ifdef GFX_AO_SHOW
 gl_FragColor=vec4(vec3(pow(aoAt(vUv),1./2.2)),1.);return;
#endif
 c=film(c*exposure*.92);
 float l=dot(c,vec3(.2126,.7152,.0722));
 c=mix(vec3(l),c,1.14);                                   // a touch more colour
 c=mix(c,c*c*(3.-2.*c),.22);                              // gentle contrast curve
 c+=mix(vec3(-.012,.004,.022),vec3(.022,.008,-.016),l);   // cool shadows, warm highlights
 vec2 d=vUv-.5;c*=1.-dot(d,d)*.62;                        // vignette
 c=pow(max(c,0.),vec3(1./2.2));
 c+=(hash(vUv*vec2(1920.,1080.))-.5)*.016;
 gl_FragColor=vec4(c,1.);}`;

// ao: {wanted():bool, failed(err), report(info)} from the caller; omitted means no occlusion pass.
// shafts: {wanted():bool, report(info), …light sources} (gfx-shafts.js); omitted means no volumetric light.
export function createCinematic(T,renderer,{ao=null,shafts=null}={}){
 const size=new T.Vector2(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1),quadScene=new T.Scene();
 const mesh=new T.Mesh(new T.PlaneGeometry(2,2));mesh.frustumCulled=false;quadScene.add(mesh);
 const material=(fragmentShader,uniforms,defines={})=>new T.ShaderMaterial({vertexShader:VERT,fragmentShader,uniforms,defines,depthTest:false,depthWrite:false,toneMapped:false});
 const bright=material(BRIGHT,{map:{value:null},threshold:{value:1.25}});
 const blur=material(BLUR,{map:{value:null},step:{value:new T.Vector2()}});
 const final=material(FINAL,{map:{value:null},glow:{value:null},exposure:{value:1},bloom:{value:.45},time:{value:0}});
 // The occluded variants are separate programs, so the plain chain pays nothing when the pass is off.
 const aoUniforms={aoMap:{value:null},aoDepth:{value:null},aoSize:{value:new T.Vector2()},aoNearFar:{value:new T.Vector2()}};
 const brightAo=material(BRIGHT,{...bright.uniforms,aoMap:aoUniforms.aoMap},{GFX_AO:1}),finalAo=material(FINAL,{...final.uniforms,...aoUniforms},ao?.show?{GFX_AO:1,GFX_AO_SHOW:1}:{GFX_AO:1}); // show: the bare occlusion, for checks
 let sceneTarget=null,glowA=null,glowB=null,width=0,height=0,failed=false,ssao=null,aoFailed=false,depthOn=false,aoSaid='';
 let haze=null,hazeFailed=false,hazeSaid='';const hazeWanted=()=>!!shafts&&!hazeFailed&&shafts.wanted();
 const pass=(shader,target)=>{mesh.material=shader;renderer.setRenderTarget(target);renderer.render(quadScene,camera);};
 function say(info){const key=JSON.stringify(info);if(key!==aoSaid){aoSaid=key;ao?.report?.(info);}}
 const supported=renderer.capabilities.isWebGL2!==false&&(renderer.extensions.has('EXT_color_buffer_float')||renderer.extensions.has('EXT_color_buffer_half_float'));
 function resize(){
  renderer.getDrawingBufferSize(size);
  const depth=(!!ao&&!aoFailed&&ao.wanted())||hazeWanted();
  if(size.x===width&&size.y===height&&sceneTarget&&depth===depthOn)return;
  width=size.x;height=size.y;depthOn=depth;
  for(const t of [sceneTarget,glowA,glowB])t?.dispose();
  const options={type:T.HalfFloatType,minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:false};
  sceneTarget=new T.WebGLRenderTarget(width,height,{...options,depthBuffer:true,samples:Math.min(4,renderer.capabilities.maxSamples??0)});
  // The target is multisampled; Three resolves its depth into this texture along with the colour.
  if(depth){sceneTarget.depthTexture=new T.DepthTexture(width,height);sceneTarget.depthTexture.minFilter=sceneTarget.depthTexture.magFilter=T.NearestFilter;}
  else{ssao?.dispose();haze?.dispose();}
  const w=Math.max(2,width>>2),h=Math.max(2,height>>2);
  glowA=new T.WebGLRenderTarget(w,h,options);glowB=new T.WebGLRenderTarget(w,h,options);
 }
 // Returns the occlusion texture, or null when the pass is off or has failed (the chain then runs plain).
 function occlusion(scene,view){
  if(!depthOn||!ao||aoFailed||!ao.wanted())return null;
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
  if(!depthOn||!hazeWanted()){if(hazeSaid!=='off'){hazeSaid='off';haze?.dispose();shafts?.report?.({ready:false,mode:'off',steps:0,lamps:0,beams:0,size:undefined,why:undefined});}return sceneTarget.texture;}
  try{
   haze??=createShafts(T,renderer,pass,shafts);
   const lit=haze.render(sceneTarget.texture,sceneTarget.depthTexture,view,scene,width,height),info={ready:true,...haze.info,size:haze.size,why:undefined};
   const key=JSON.stringify(info);if(key!==hazeSaid){hazeSaid=key;shafts.report?.(info);}
   return lit;
  }catch(err){
   hazeFailed=true;hazeSaid='';console.warn('Volumetric light unavailable',err);haze?.destroy();haze=null;shafts.report?.({ready:false,mode:'failed',why:String(err?.message??err)});return sceneTarget.texture;
  }
 }
 function render(scene,view){
  if(failed||!supported){renderer.render(scene,view);return false;}
  try{
   resize();
   renderer.setRenderTarget(sceneTarget);renderer.render(scene,view);
   const shade=occlusion(scene,view),brightPass=shade?brightAo:bright,finalPass=shade?finalAo:final;
   const lit=scattered(scene,view);   // after occlusion is worked out, before bloom reads the scene
   bright.uniforms.map.value=lit;pass(brightPass,glowA);
   for(let i=0;i<2;i++){
    const spread=1+i*1.6;
    blur.uniforms.map.value=glowA.texture;blur.uniforms.step.value.set(spread/glowA.width,0);pass(blur,glowB);
    blur.uniforms.map.value=glowB.texture;blur.uniforms.step.value.set(0,spread/glowA.height);pass(blur,glowA);
   }
   final.uniforms.map.value=lit;final.uniforms.glow.value=glowA.texture;
   final.uniforms.exposure.value=renderer.toneMappingExposure;final.uniforms.time.value=(performance.now()%1000)/1000;
   pass(finalPass,null);
   return true;
  }catch(err){
   // Never let a missing float-buffer extension take the game down: fall back to the plain renderer.
   failed=true;console.warn('Cinematic finish unavailable',err);
   renderer.setRenderTarget(null);renderer.render(scene,view);return false;
  }
 }
 function dispose(){for(const t of [sceneTarget,glowA,glowB])t?.dispose();sceneTarget?.depthTexture?.dispose();ssao?.dispose();haze?.dispose();sceneTarget=glowA=glowB=null;width=height=0;aoSaid='';hazeSaid='';}
 return {render,dispose,get available(){return supported&&!failed;}};
}
