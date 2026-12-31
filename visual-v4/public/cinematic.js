// Optional film-style finish: HDR scene buffer, soft bloom from bright light, filmic tone curve,
// a warm/cool grade, vignette and a little grain. One extra half-resolution blur chain; no dependencies
// beyond the Three.js core already served by the game.
const VERT='varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const BRIGHT=`uniform sampler2D map;uniform float threshold;varying vec2 vUv;
void main(){vec3 c=texture2D(map,vUv).rgb;float l=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*smoothstep(threshold,threshold+.9,l),1.);}`;
const BLUR=`uniform sampler2D map;uniform vec2 step;varying vec2 vUv;
void main(){vec3 c=texture2D(map,vUv).rgb*.227;
c+=(texture2D(map,vUv+step*1.385).rgb+texture2D(map,vUv-step*1.385).rgb)*.316;
c+=(texture2D(map,vUv+step*3.231).rgb+texture2D(map,vUv-step*3.231).rgb)*.070;
gl_FragColor=vec4(c,1.);}`;
const FINAL=`uniform sampler2D map;uniform sampler2D glow;uniform float exposure;uniform float bloom;uniform float time;varying vec2 vUv;
vec3 film(vec3 x){return clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);}
float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+time)*43758.5453);}
void main(){
 vec3 c=texture2D(map,vUv).rgb+texture2D(glow,vUv).rgb*bloom;
 c=film(c*exposure*.92);
 float l=dot(c,vec3(.2126,.7152,.0722));
 c=mix(vec3(l),c,1.14);                                   // a touch more colour
 c=mix(c,c*c*(3.-2.*c),.22);                              // gentle contrast curve
 c+=mix(vec3(-.012,.004,.022),vec3(.022,.008,-.016),l);   // cool shadows, warm highlights
 vec2 d=vUv-.5;c*=1.-dot(d,d)*.62;                        // vignette
 c=pow(max(c,0.),vec3(1./2.2));
 c+=(hash(vUv*vec2(1920.,1080.))-.5)*.016;
 gl_FragColor=vec4(c,1.);}`;

export function createCinematic(T,renderer){
 const size=new T.Vector2(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1),quadScene=new T.Scene();
 const mesh=new T.Mesh(new T.PlaneGeometry(2,2));mesh.frustumCulled=false;quadScene.add(mesh);
 const material=(fragmentShader,uniforms)=>new T.ShaderMaterial({vertexShader:VERT,fragmentShader,uniforms,depthTest:false,depthWrite:false,toneMapped:false});
 const bright=material(BRIGHT,{map:{value:null},threshold:{value:1.25}});
 const blur=material(BLUR,{map:{value:null},step:{value:new T.Vector2()}});
 const final=material(FINAL,{map:{value:null},glow:{value:null},exposure:{value:1},bloom:{value:.45},time:{value:0}});
 let sceneTarget=null,glowA=null,glowB=null,width=0,height=0,failed=false;
 const supported=renderer.capabilities.isWebGL2!==false&&(renderer.extensions.has('EXT_color_buffer_float')||renderer.extensions.has('EXT_color_buffer_half_float'));
 function resize(){
  renderer.getDrawingBufferSize(size);
  if(size.x===width&&size.y===height&&sceneTarget)return;
  width=size.x;height=size.y;
  for(const t of [sceneTarget,glowA,glowB])t?.dispose();
  const options={type:T.HalfFloatType,minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:false};
  sceneTarget=new T.WebGLRenderTarget(width,height,{...options,depthBuffer:true,samples:Math.min(4,renderer.capabilities.maxSamples??0)});
  const w=Math.max(2,width>>2),h=Math.max(2,height>>2);
  glowA=new T.WebGLRenderTarget(w,h,options);glowB=new T.WebGLRenderTarget(w,h,options);
 }
 function pass(shader,target){mesh.material=shader;renderer.setRenderTarget(target);renderer.render(quadScene,camera);}
 function render(scene,view){
  if(failed||!supported){renderer.render(scene,view);return false;}
  try{
   resize();
   renderer.setRenderTarget(sceneTarget);renderer.render(scene,view);
   bright.uniforms.map.value=sceneTarget.texture;pass(bright,glowA);
   for(let i=0;i<2;i++){
    const spread=1+i*1.6;
    blur.uniforms.map.value=glowA.texture;blur.uniforms.step.value.set(spread/glowA.width,0);pass(blur,glowB);
    blur.uniforms.map.value=glowB.texture;blur.uniforms.step.value.set(0,spread/glowA.height);pass(blur,glowA);
   }
   final.uniforms.map.value=sceneTarget.texture;final.uniforms.glow.value=glowA.texture;
   final.uniforms.exposure.value=renderer.toneMappingExposure;final.uniforms.time.value=(performance.now()%1000)/1000;
   pass(final,null);
   return true;
  }catch(err){
   // Never let a missing float-buffer extension take the game down: fall back to the plain renderer.
   failed=true;console.warn('Cinematic finish unavailable',err);
   renderer.setRenderTarget(null);renderer.render(scene,view);return false;
  }
 }
 function dispose(){for(const t of [sceneTarget,glowA,glowB])t?.dispose();sceneTarget=glowA=glowB=null;width=height=0;}
 return {render,dispose,get available(){return supported&&!failed;}};
}
