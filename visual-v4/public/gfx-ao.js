// Ambient occlusion: the darkening where surfaces meet. Two routes, never both at once:
//   'ssao'     screen-space, in the cinematic.js chain. Half resolution, view position and normal rebuilt from
//              the depth buffer, a fixed per-pixel rotation hidden by a depth-aware blur (nothing changes from
//              frame to frame, so it cannot crawl).
//   'contact'  for levels that draw straight to the screen: analytic shade in the surface shaders
//              (gfx-surface.js shade()) fed by a top-down map of what stands on the ground, shade cards the
//              street builder lays under eaves, awnings and lintels (drive.js), and blobs under walkers.
// No Three.js import: the pass is handed T, and the pure parts are tested under node.

export const AO={
 radius:.7,       // metres a crease reaches
 intensity:.95,   // strength of the darkening
 floor:.22,       // the darkest a crease may get: the pass cannot tell lamp light from sky light, so it never goes to black
 samples:16,      // depth taps per half-resolution pixel
 bias:.03,        // how far a surface may rise, in radii, before it counts as an occluder
 nearFade:.45,    // metres; nothing closer to the lens than this is darkened
 maxDistance:85,  // metres; faded out before this, where depth gets too coarse to trust
 maxPixels:48,    // cap on the sampling radius in half-res pixels, so a wall against the lens stays cheap
 blurTaps:4,      // blur reach each side, in half-res pixels
 contact:{wall:.42,wallReach:.55,ground:.5,groundReach:1.7,recess:.5}, // the shader route, and the cards under overhangs
};

// ---- Which route is live ----
const listeners=new Set();let mode='off';
export const aoMode=()=>mode;
export function pickAoMode({on=false,post=false,ssaoFailed=false}={}){return !on?'off':post&&!ssaoFailed?'ssao':'contact';}
export function setAoMode(next){if(next===mode)return;mode=next;for(const fn of listeners)fn(mode);}
export function onAoMode(fn){listeners.add(fn);return()=>listeners.delete(fn);}

// ---- Ground occlusion field (pure) ----
// mask: 1 where something solid stands. Returns bytes, 255 right at its foot falling to 0 `reach` cells away,
// by a two-pass chamfer distance transform. Cells under the solid are 255 too, so a wall that stops a little
// short of its footprint still sits in shade.
export function occlusionField(mask,w,h,reach){
 const BIG=1e9,d=new Float32Array(w*h),A=1,B=Math.SQRT2;
 for(let i=0;i<d.length;i++)d[i]=mask[i]?0:BIG;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;let v=d[i];if(!v)continue;
  if(x>0)v=Math.min(v,d[i-1]+A);if(y>0){v=Math.min(v,d[i-w]+A);if(x>0)v=Math.min(v,d[i-w-1]+B);if(x<w-1)v=Math.min(v,d[i-w+1]+B);}d[i]=v;}
 for(let y=h-1;y>=0;y--)for(let x=w-1;x>=0;x--){const i=y*w+x;let v=d[i];if(!v)continue;
  if(x<w-1)v=Math.min(v,d[i+1]+A);if(y<h-1){v=Math.min(v,d[i+w]+A);if(x<w-1)v=Math.min(v,d[i+w+1]+B);if(x>0)v=Math.min(v,d[i+w-1]+B);}d[i]=v;}
 const out=new Uint8Array(w*h);
 // Squared falloff: most of the shade sits in the first third of the reach, as it does in a real corner.
 for(let i=0;i<out.length;i++){const t=Math.max(0,1-d[i]/reach);out[i]=Math.round(255*t*t);}
 return out;
}
// Rasterises footprints into a mask. rect = {minX,minZ,maxX,maxZ} in metres; polys = [[[x,z],…],…].
export function footprintMask(polys,rect,w,h){
 const mask=new Uint8Array(w*h),sx=w/(rect.maxX-rect.minX),sz=h/(rect.maxZ-rect.minZ);
 for(const poly of polys){
  if(!poly||poly.length<3)continue;
  let lo=Infinity,hi=-Infinity;for(const p of poly){lo=Math.min(lo,p[1]);hi=Math.max(hi,p[1]);}
  const y0=Math.max(0,Math.floor((lo-rect.minZ)*sz)),y1=Math.min(h-1,Math.ceil((hi-rect.minZ)*sz));
  for(let y=y0;y<=y1;y++){
   const z=rect.minZ+(y+.5)/sz,xs=[];
   for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if((a[1]>z)!==(b[1]>z))xs.push(a[0]+(z-a[1])/(b[1]-a[1])*(b[0]-a[0]));}
   xs.sort((a,b)=>a-b);
   for(let k=0;k+1<xs.length;k+=2){const x0=Math.max(0,Math.round((xs[k]-rect.minX)*sx)),x1=Math.min(w,Math.round((xs[k+1]-rect.minX)*sx));for(let x=x0;x<x1;x++)mask[y*w+x]=1;}
  }
 }
 return mask;
}
export const boxPoly=(x,z,w,d,yaw=0)=>{const c=Math.cos(yaw),s=Math.sin(yaw);return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>[x+a*w/2*c+b*d/2*s,z-a*w/2*s+b*d/2*c]);};

// ---- Screen-space pass ----
const VERT='varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
// Depth in, (occlusion, view distance) out. The estimator is Scalable Ambient Obscurance (McGuire et al. 2012):
// taps on a spiral, each weighted by how far it rises above the tangent plane and cut off at the radius, so a
// distant wall behind a post leaves no halo around the post.
const OCCLUDE=`uniform sampler2D depthMap;uniform vec2 texel;uniform vec2 invProj;uniform vec2 nearFar;uniform vec4 shape;uniform vec3 fade;varying vec2 vUv;
float dist(vec2 uv){float d=textureLod(depthMap,uv,0.).x;return nearFar.x*nearFar.y/(nearFar.y-d*(nearFar.y-nearFar.x));}
vec3 at(vec2 uv){float z=dist(uv);return vec3((uv*2.-1.)*invProj*z,z);}
void main(){
 vec2 uv=(floor(gl_FragCoord.xy)*2.+.5)*texel;
 vec3 P=at(uv);
 if(P.z>=min(fade.x,nearFar.y*.999)){gl_FragColor=vec4(1.,P.z,0.,1.);return;}
 // Normal from the nearer neighbour on each axis, so an edge does not bend it.
 vec3 l=at(uv-vec2(texel.x,0.)),r=at(uv+vec2(texel.x,0.)),d=at(uv-vec2(0.,texel.y)),u=at(uv+vec2(0.,texel.y));
 vec3 dx=abs(l.z-P.z)<abs(r.z-P.z)?P-l:r-P,dy=abs(d.z-P.z)<abs(u.z-P.z)?P-d:u-P;
 vec3 n=cross(dx,dy);float n2=dot(n,n);
 if(n2<1e-24){gl_FragColor=vec4(1.,P.z,0.,1.);return;}   // no usable neighbour (screen edge): leave it unshaded, never NaN
 n*=inversesqrt(n2);if(dot(n,P)>0.)n=-n;
 float metre=1./(P.z*invProj.y*2.),reach=min(shape.x*metre,shape.w*texel.y*2.);   // radius in uv of screen height
 if(reach<texel.y*1.5){gl_FragColor=vec4(1.,P.z,0.,1.);return;}
 // Everything below is measured in radii, and the radius shrinks with the pixel cap: a surface against the
 // lens is then judged on the small patch that was actually sampled, not darkened for slopes a hair wide.
 float turn=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))))*6.2831853;
 float inv=metre/reach,sum=0.;vec2 aspect=vec2(invProj.y/invProj.x,1.);
 for(int i=0;i<SAMPLES;i++){
  float a=(float(i)+.5)/float(SAMPLES),ang=a*6.2831853*STEPS+turn;
  vec3 v=(at(clamp(uv+vec2(cos(ang),sin(ang))*aspect*reach*a,vec2(0.),vec2(1.)))-P)*inv;
  float vv=dot(v,v),vn=dot(v,n)-shape.z*(1.+P.z*.04),f=max(1.-vv,0.);
  sum+=f*f*f*max(vn/(vv+.0002),0.);
 }
 float ao=max(FLOOR,1.-sum*shape.y*5.9/float(SAMPLES));
 // Out with distance, out with fog (what the haze has covered has no crease left to darken), and out right
 // at the lens, where the camera is brushing through something.
 ao=mix(ao,1.,max(max(smoothstep(fade.x*.55,fade.x,P.z),1.-smoothstep(fade.z*.4,fade.z,P.z)),1.-exp(-fade.y*fade.y*P.z*P.z)));
 gl_FragColor=vec4(ao,P.z,0.,1.);}`;
// Separable blur that will not cross a depth step.
const SMOOTH=`uniform sampler2D map;uniform vec2 step;varying vec2 vUv;
void main(){vec2 c=texture2D(map,vUv).rg;float sum=c.r,w=1.,tol=.04+.0035*c.g*c.g;
 for(int i=1;i<=TAPS;i++){float k=exp(-float(i*i)/float(TAPS*TAPS)*1.6);
  for(int s=-1;s<=1;s+=2){vec2 t=texture2D(map,vUv+step*float(i*s)).rg;float g=k*max(0.,1.-abs(t.g-c.g)/(tol*float(i)));sum+=t.r*g;w+=g;}}
 gl_FragColor=vec4(sum/w,c.g,0.,1.);}`;
// For cinematic.js: reads the half-resolution result back at full resolution without bleeding across edges.
export const AO_APPLY=`uniform sampler2D aoMap;uniform sampler2D aoDepth;uniform vec2 aoSize;uniform vec2 aoNearFar;
float aoAt(vec2 uv){
 float d=texture2D(aoDepth,uv).x,z=aoNearFar.x*aoNearFar.y/(aoNearFar.y-d*(aoNearFar.y-aoNearFar.x)),tol=.04+.0035*z*z;
 vec2 p=uv*aoSize-.5,f=fract(p),b=(floor(p)+.5)/aoSize,o=1./aoSize;
 vec2 s00=texture2D(aoMap,b).rg,s10=texture2D(aoMap,b+vec2(o.x,0.)).rg,s01=texture2D(aoMap,b+vec2(0.,o.y)).rg,s11=texture2D(aoMap,b+o).rg;
 vec4 w=vec4((1.-f.x)*(1.-f.y),f.x*(1.-f.y),(1.-f.x)*f.y,f.x*f.y)+.02;
 w*=max(vec4(.001),1.-abs(vec4(s00.g,s10.g,s01.g,s11.g)-z)/tol);
 return dot(w,vec4(s00.r,s10.r,s01.r,s11.r))/(w.x+w.y+w.z+w.w);}`;

// pass(material,target) draws the caller's full-screen quad. render() returns the occlusion texture.
export function createSsao(T,renderer,pass){
 const shader=(fragmentShader,uniforms,defines)=>new T.ShaderMaterial({vertexShader:VERT,fragmentShader,uniforms,defines,depthTest:false,depthWrite:false,toneMapped:false});
 const occlude=shader(OCCLUDE,{depthMap:{value:null},texel:{value:new T.Vector2()},invProj:{value:new T.Vector2()},nearFar:{value:new T.Vector2()},shape:{value:new T.Vector4()},fade:{value:new T.Vector3()}},{SAMPLES:AO.samples,STEPS:'7.',FLOOR:AO.floor.toFixed(3)});
 const smooth=shader(SMOOTH,{map:{value:null},step:{value:new T.Vector2()}},{TAPS:AO.blurTaps});
 let a=null,b=null,width=0,height=0,checked=false;
 function resize(w,h){
  if(a&&w===width&&h===height)return;
  a?.dispose();b?.dispose();width=w;height=h;
  const options={type:T.HalfFloatType,format:T.RGFormat,minFilter:T.NearestFilter,magFilter:T.NearestFilter,depthBuffer:false};
  a=new T.WebGLRenderTarget(w,h,options);b=new T.WebGLRenderTarget(w,h,options);
 }
 function render(depthTexture,view,fog,fullWidth,fullHeight){
  resize(Math.max(2,fullWidth>>1),Math.max(2,fullHeight>>1));
  const e=view.projectionMatrix.elements,u=occlude.uniforms;
  u.depthMap.value=depthTexture;u.texel.value.set(1/fullWidth,1/fullHeight);u.invProj.value.set(1/e[0],1/e[5]);u.nearFar.value.set(view.near,view.far);
  u.shape.value.set(AO.radius,AO.intensity,AO.bias,AO.maxPixels);u.fade.value.set(AO.maxDistance,fog?.isFogExp2?fog.density:0,AO.nearFade);
  pass(occlude,a);
  smooth.uniforms.map.value=a.texture;smooth.uniforms.step.value.set(1/width,0);pass(smooth,b);
  smooth.uniforms.map.value=b.texture;smooth.uniforms.step.value.set(0,1/height);pass(smooth,a);
  if(!checked){checked=true;for(const m of [occlude,smooth])if(renderer.properties.get(m).currentProgram?.diagnostics?.runnable===false)throw Error('occlusion shader failed to compile');}
  return a.texture;
 }
 function dispose(){a?.dispose();b?.dispose();a=b=null;width=height=0;}
 function destroy(){dispose();occlude.dispose();smooth.dispose();}
 return {render,dispose,destroy,get size(){return [width,height];}};
}
