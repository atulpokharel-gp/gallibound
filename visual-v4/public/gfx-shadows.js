// Soft sun shadows for Detail and Cinematic.
// The light is Three's SunLight (examples/jsm, MIT, copied to /vendor/lights): two cascades fitted to what the
// camera sees and snapped to whole texels, so edges hold still while you move. It is redrawn every frame, which
// is what lets the car, traffic and people cast shadows that travel with them.
// The sampler is ours (patchShadowChunk). It stays on the hardware-filtered depth compare, and gets contact
// hardening without a second, unfiltered read of the map: comparing a few steps nearer the light tells how far
// away the thing in the way is, and the blur widens with that distance. A variance map was ruled out: it leaks
// light wherever two casters overlap, which in a street is everywhere, and needs two blur passes over the atlas.
// No Three.js import here, so the patch and the settings run under node:test.
export const SHADOW=Object.freeze({
 map:2048,          // per cascade; the atlas is two of these side by side
 range:130,         // metres from the camera; the far cascade fades out over its last tenth
 radius:8,          // widest blur in texels under a clear sky (softness scales it)
 maxRadius:22,
 slope:.0016,       // blur per metre of distance to the caster, per texel of radius: about three sun-widths
 bias:-.012,        // metres towards the light
 normalBias:1.1,    // texels along the surface normal, so the offset follows each cascade's resolution
 shed:8,half:4,     // cityPressure: at `half` redraw every other frame, at `shed` shadows are off (as before)
 slow:17.6,ok:17.2, // ms a frame, smoothed: above `slow` the map is redrawn less often, and tried again at full rate once frames hold `ok`
 small:.18,         // metres: moving parts smaller than this (mirrors, lamps, handles) receive but do not cast
 big:.8,near:30,    // metres: people and parts under `big` cast only within `near` of the camera, where the fine cascade can show them
 batch:.3,          // metres: an instanced batch (traffic's parts) casts when its largest copy is at least this big
 shade:.12,lowShade:.4, // share of the sky's light lost in the sun's shadow: always, and more under a low sun
 cell:80,           // metres: the merged scenery is cut into squares this size, so a cascade draws the ones it covers and not the district
});
// Which square of the ground a point belongs to, as one key.
export const shadowCell=(x,z,size=SHADOW.cell)=>Math.floor(x/size)+','+Math.floor(z/size);
// What the light should be given for a sky state (or none, when the sky feature is off).
// How often the map is redrawn: every frame while frames are on time, every 2nd or 3rd while they are not.
// A step back towards every frame is tried after `retry` ms; if that brings the slowdown back, the wait doubles.
export function createCadence(){
 let every=1,ema=16,changed=-1e9,retry=4000,tried=false,slowSince=-1;
 return {
  get every(){return every;},
  frame(dtMs,now){
   ema+=(Math.min(dtMs,100)-ema)*.06;
   if(ema<=SHADOW.slow)slowSince=-1;else if(slowSince<0)slowSince=now;
   if(slowSince>=0&&now-slowSince>1000&&every<3&&now-changed>1500){if(tried)retry=Math.min(retry*2,64000);every++;changed=now;tried=false;}   // a second of it, not one dropped frame
   else if(ema<SHADOW.ok&&every>1&&now-changed>retry){every--;changed=now;tried=true;}
   else if(tried&&now-changed>retry){retry=4000;tried=false;}   // it held
   return every;
  },
 };
}
export function shadowSettings({strength=1,softness=1}={}){
 return {intensity:Math.min(1,Math.max(0,strength)),radius:Math.min(SHADOW.maxRadius,Math.max(4,Math.round(SHADOW.radius*softness)))};
}

const SAMPLER=`
		#if defined( SHADOWMAP_TYPE_PCF ) && ! defined( USE_REVERSED_DEPTH_BUFFER )
		// How much of the sky's light goes with the sun's (SHADE_END): 0 in the open.
		#define GFX_SUN_SHADE
		float gfxSunShade = 0.0;
		// m takes a world position to the atlas; its rows give metres-to-texels and metres-to-depth for this cascade.
		float gfxSunShadow( sampler2DShadow map, SunLightShadow s, mat4 m, float tile, vec3 wp, vec3 wn, vec3 wdx, vec3 wdy ) {
			float uvm = length( vec3( m[0][0], m[1][0], m[2][0] ) ), dm = length( vec3( m[0][2], m[1][2], m[2][2] ) );
			vec2 texel = 1.0 / s.shadowMapSize;
			float tm = uvm * s.shadowMapSize.x;
			vec4 c4 = m * vec4( wp + wn * ( s.shadowNormalBias / tm ), 1.0 );
			vec3 sc = c4.xyz / c4.w;
			// Outside this cascade's tile of the atlas (the map is a frame old under load): lit, not the neighbour's depth.
			if ( sc.x < tile || sc.x > tile + 1.0 / float( SUN_LIGHT_CASCADES ) || sc.y < 0.0 || sc.y > 1.0 || sc.z > 1.0 ) return 1.0;
			sc.z += s.shadowBias * dm;
			// Depth of the receiving surface across the kernel, so a wide blur on sloping ground does not shade itself.
			vec3 dx = mat3( m ) * wdx, dy = mat3( m ) * wdy;
			float det = dx.x * dy.y - dx.y * dy.x;
			vec2 grad = abs( det ) > 1e-14 ? vec2( dy.y * dx.z - dx.y * dy.z, dx.x * dy.z - dy.x * dx.z ) / det : vec2( 0.0 );
			grad = clamp( grad, vec2( - 12.0 * dm / uvm ), vec2( 12.0 * dm / uvm ) );
			float R = s.shadowRadius, phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
			vec2 a = vec2( cos( phi ), sin( phi ) ) * R * texel, b = vec2( - sin( phi ), cos( phi ) ) * R * texel;
			// textureLod, not texture: a lookup that needs screen derivatives would make the compiler run every branch below for every pixel.
			#define GFX_TAP( o, d ) textureLod( map, vec3( sc.xy + ( o ), sc.z + min( dot( ( o ), grad ), 0.0 ) - ( d ) ), 0.0 )
			#define GFX_RING( d ) ( GFX_TAP( vec2( 0.0 ), d ) + GFX_TAP( a, d ) + GFX_TAP( - a, d ) + GFX_TAP( b, d ) + GFX_TAP( - b, d ) )
			float lit = GFX_RING( 0.0 );
			if ( lit > 4.999 ) return 1.0;                       // nothing in the way anywhere near
			float shadow = 0.0;
			if ( lit > 0.001 ) {
				// Each ring asks "is the caster further than this?"; the answers add up to its distance in metres.
				float blocked = 5.0 - lit;
				float dist = ( blocked * 0.5 + ( 5.0 - GFX_RING( 0.5 * dm ) ) * 1.5 + ( 5.0 - GFX_RING( 2.0 * dm ) ) * 4.0 + ( 5.0 - GFX_RING( 6.0 * dm ) ) * 10.0 ) / blocked;
				float r = clamp( dist * R * ${SHADOW.slope.toFixed(5)} * tm, 1.25, R );
				for ( int i = 0; i < 10; i ++ ) shadow += GFX_TAP( vogelDiskSample( i, 10, phi ) * r * texel, 0.0 );
				shadow *= 0.1;
			}
			return mix( 1.0, shadow, s.shadowIntensity );
		}
		float getSunShadow( sampler2DShadow shadowMap, SunLightShadow sunLightShadow, int shadowIndex ) {
			if ( sunLightShadow.shadowIntensity <= 0.0 ) return 1.0;   // asleep (night, heavy cloud): no lookups at all
			vec3 wp = vSunShadowWorldPosition.xyz, wn = normalize( vSunShadowWorldNormal ), wdx = dFdx( wp ), wdy = dFdy( wp );
			float viewDepth = vSunShadowWorldPosition.w;
			int cascadeOffset = shadowIndex * SUN_LIGHT_CASCADES;
			float shadow = 1.0;
			for ( int i = SUN_LIGHT_CASCADES - 1; i >= 0; i -- ) {
				vec4 cascade = sunShadowCascade[ cascadeOffset + i ];
				if ( viewDepth >= cascade.x && viewDepth < cascade.y ) {
					float cascadeShadow = gfxSunShadow( shadowMap, sunLightShadow, sunShadowMatrix[ cascadeOffset + i ], float( i ) / float( SUN_LIGHT_CASCADES ), wp, wn, wdx, wdy );
					shadow = mix( cascadeShadow, shadow, smoothstep( cascade.z, cascade.y, viewDepth ) );
				}
			}
			// A low sun has the brightest sky round it, so what hides the sun hides that too. The third row of the
			// matrix is the way the light travels; its height is the sine of the sun's elevation.
			mat4 m0 = sunShadowMatrix[ cascadeOffset ];
			float up = abs( m0[1][2] ) / length( vec3( m0[0][2], m0[1][2], m0[2][2] ) );
			gfxSunShade = max( gfxSunShade, ( 1.0 - shadow ) * ( ${SHADOW.shade.toFixed(3)} + ${SHADOW.lowShade.toFixed(3)} * ( 1.0 - smoothstep( 0.3, 0.8, up ) ) ) );
			return shadow;
		}
		#else
`;
// Ambient light was the same in the sun's shadow as out of it, so on dark asphalt under a low morning or evening
// sun (little direct light per square metre) a shadow was a few percent darker than the road and did not read.
export const SHADE_END=`
#ifdef GFX_SUN_SHADE
	#if defined( RE_IndirectDiffuse )
	irradiance *= 1.0 - gfxSunShade;
	#endif
#endif
`;
// Swap Three's getSunShadow for ours, keeping the original for any mode ours does not cover. Returns null when
// the chunk is not laid out as expected, and the built-in five-tap filter is used instead.
export function patchShadowChunk(chunk){
 const start=chunk.indexOf('float getSunShadow('),end=start<0?-1:chunk.indexOf('#endif',chunk.indexOf('return shadow;',start));
 if(start<0||end<0||chunk.includes('gfxSunShadow')||!chunk.includes('vogelDiskSample')||!chunk.includes('vSunShadowWorldNormal'))return null;
 return chunk.slice(0,start)+SAMPLER+'\t\t'+chunk.slice(start,end)+'#endif\n\t'+chunk.slice(end);
}

// Positions of many meshes as one indexed triangle list in world space. parts: [{position,index|null,matrix}] with
// plain arrays or typed arrays; matrix is a column-major 4x4 (Matrix4.elements).
export function mergePositions(parts){
 let verts=0,tris=0;for(const p of parts){verts+=p.position.length/3;tris+=(p.index?p.index.length:p.position.length/3)/3;}
 const position=new Float32Array(verts*3),index=new Uint32Array(Math.floor(tris)*3);let v=0,t=0;
 for(const {position:src,index:idx,matrix:e} of parts){
  const base=v/3,n=src.length/3;
  for(let i=0;i<n;i++){const x=src[i*3],y=src[i*3+1],z=src[i*3+2];position[v++]=e[0]*x+e[4]*y+e[8]*z+e[12];position[v++]=e[1]*x+e[5]*y+e[9]*z+e[13];position[v++]=e[2]*x+e[6]*y+e[10]*z+e[14];}
  const m=Math.floor((idx?idx.length:n)/3)*3;
  if(idx)for(let i=0;i<m;i++)index[t++]=base+idx[i];else for(let i=0;i<m;i++)index[t++]=base+i;
 }
 return {position,index};
}

// Does a caster this near need drawing into the far cascade at all? A pixel reads the far map only from the view
// depth where the near one starts to fade. depth: the caster's centre along the view; reach: its radius plus
// how far its shadow can fall (farShadowReach).
export const nearOnly=(depth,reach,fadeStart)=>depth+reach<fadeStart;
// radius: of the caster's bounding sphere. sunY: the height of the unit vector to the sun (low sun, long shadow).
// Half as long again and two metres more than flat ground gives, for a street that falls away.
export function farShadowReach(radius,sunY){const y=Math.min(1,Math.max(.05,sunY));return radius+3*radius*Math.sqrt(1-y*y)/y+2;}
// plain: keep Three's own five-tap filter (for comparing the two).
export function createSoftShadows({T,renderer,scene,camera,sunlight,plain=false,report=()=>{}}){
 const original=T.ShaderChunk.shadowmap_pars_fragment,originalEnd=T.ShaderChunk.lights_fragment_end,marked=new Map(),proxies=new Map(),dir=new T.Vector3(),scale=new T.Vector3(),at=new T.Vector3();
 const cadence=createCadence(),sideMats={},moving=new WeakSet(),one=new T.Matrix4();let Sun=null,sun=null,failed='',active=false,drawing=false,patched=false,sweepAt=-1,tick=0,said='',every=1,casters=0;
 import('/vendor/lights/SunLight.js').then(m=>{Sun=m.SunLight;},err=>{failed='sun light unavailable';console.warn('Soft shadows unavailable',err);});
 function say(extra={}){
  const info={ready:active,type:active?(patched?'pcf, contact hardening':'pcf'):undefined,cascades:active?2:undefined,mapSize:active?[SHADOW.map*2,SHADOW.map]:undefined,
   range:active?SHADOW.range:undefined,dynamic:active?(!drawing?'asleep':every===1?'every frame':every===2?'every 2nd frame':'every 3rd frame'):undefined,casters:active?casters:undefined,merged:active?[...proxies.values()].reduce((n,p)=>n+p.sources.length,0):undefined,squares:active?[...proxies.values()].reduce((n,p)=>n+p.meshes.length,0):undefined,nearOnly:active?sparedLast:undefined,radius:active?sun.shadow.radius:undefined,strength:active?Math.round(sun.shadow.intensity*100)/100:undefined,why:failed||undefined,...extra};
  const key=JSON.stringify(info);if(key!==said){said=key;report(info);}
 }
 // The far cascade's box reaches back over the ground next to the camera, so everything near was drawn into
 // both maps: people with their skinning and face shapes, the player's car. A caster whose shadow cannot reach
 // the depth where the far map is first read is left out of it: its draw range is emptied for that one draw.
 let heldGeo=null,heldCount=0,spared=0,sparedLast=0;const both=/[?&]gfxshadow=both\b/.test(globalThis.location?.search??'');   // ?gfxshadow=both: every caster into both maps, for comparing
 function beforeShadow(r,o,cam,shadowCam,geo){
  if(!sun||both||shadowCam!==sun.shadow.getCamera(1))return;
  const mark=marked.get(o);if(!mark||mark.batch)return;   // a batch is spread over the street: its origin says nothing of where its copies are
  if(mark.centre)at.copy(mark.centre).applyMatrix4(o.matrixWorld);else at.setFromMatrixPosition(o.matrixWorld);
  const e=camera.matrixWorld.elements,depth=-((at.x-e[12])*e[8]+(at.y-e[13])*e[9]+(at.z-e[14])*e[10]);
  if(!nearOnly(depth,farShadowReach(mark.reach,sun.position.y),sun.shadow._cascadeData[0].z))return;
  heldGeo=geo;heldCount=geo.drawRange.count;geo.drawRange.count=-1;spared++;
 }
 function afterShadow(r,o,cam,shadowCam,geo){if(heldGeo===geo){geo.drawRange.count=heldCount;heldGeo=null;}}
 // The scale of the largest of an instanced mesh's copies (of the first hundred; they are laid out afresh each frame).
 function largestCopy(o){
  const a=o.instanceMatrix.array,n=Math.min(o.count,100);let best=0;
  for(let i=0;i<n;i++){const k=i*16;best=Math.max(best,a[k]*a[k]+a[k+1]*a[k+1]+a[k+2]*a[k+2],a[k+4]*a[k+4]+a[k+5]*a[k+5]+a[k+6]*a[k+6],a[k+8]*a[k+8]+a[k+9]*a[k+9]+a[k+10]*a[k+10]);}
  return Math.sqrt(best);
 }
 // Moving things were never shadow casters (the old map was only redrawn every 14 m). Mark the solid meshes under
 // the given roots; remembered, so the marks come off again with the feature.
 function sweep(roots){
  for(const root of roots)root?.traverse(o=>{
   if(!o.isMesh||marked.has(o))return;
   const m=o.material;if(!m||Array.isArray(m)||m.transparent||m.depthWrite===false||m.isMeshBasicMaterial||m.isShaderMaterial||m.isPointsMaterial)return;
   o.geometry.boundingSphere??o.geometry.computeBoundingSphere();o.getWorldScale(scale);
   const size=o.isSkinnedMesh?SHADOW.small:o.geometry.boundingSphere.radius*Math.max(scale.x,scale.y,scale.z);
   marked.set(o,{batch:!!o.isInstancedMesh,cast:o.castShadow,receive:o.receiveShadow,size,reach:o.isSkinnedMesh?1:size,centre:o.isSkinnedMesh?null:o.geometry.boundingSphere.center,before:Object.hasOwn(o,'onBeforeShadow')?o.onBeforeShadow:undefined,after:Object.hasOwn(o,'onAfterShadow')?o.onAfterShadow:undefined});o.receiveShadow=true;
   if(!Object.hasOwn(o,'onBeforeShadow')&&!Object.hasOwn(o,'onAfterShadow')){o.onBeforeShadow=beforeShadow;o.onAfterShadow=afterShadow;}
  });
  let n=0;const near=SHADOW.near*SHADOW.near;
  for(const [o,mark] of marked){
   if(!o.parent){marked.delete(o);continue;}   // removed from the scene since it was marked
   // An instanced batch is a unit shape scaled per copy, drawn all over the street from one origin: neither its
   // own size nor its distance says anything. (A parked taxi's body and a motorbike's frame cast nothing.)
   if(mark.batch){o.castShadow=mark.size*largestCopy(o)>=SHADOW.batch;if(o.castShadow)n++;continue;}
   o.castShadow=mark.size>=SHADOW.big||mark.size>=SHADOW.small&&at.setFromMatrixPosition(o.matrixWorld).distanceToSquared(camera.position)<near;if(o.castShadow)n++;
  }
  casters=n;
 }
 // A mapped district's walls and roofs are hundreds of meshes that differ only in material, which a depth pass
 // ignores. They go into the shadow map merged, one mesh for front- and one for double-sided per square of
 // ground, on a layer that only the shadow cameras see, and the originals stop casting while these stand in.
 // Per square, because one mesh for the district was drawn whole into both cascades: a kilometre of buildings
 // for a map that covers 130 m. The renderer leaves out the squares a cascade does not reach.
 function proxy(root){
  const groups=new Map(),sources=[],still=[];root.updateMatrixWorld(true);
  root.traverse(o=>{
   const m=o.material;if(!o.isMesh||o.isSkinnedMesh||o.isBatchedMesh||!o.castShadow||!m||Array.isArray(m)||m.transparent||m.alphaTest>0||!o.geometry.attributes.position||o.geometry.attributes.position.isInterleavedBufferAttribute)return;
   const side=m.shadowSide??m.side,position=o.geometry.attributes.position.array,index=o.geometry.index?.array??null;
   const put=(matrix,x,z)=>{const key=side+'|'+shadowCell(x,z);if(!groups.has(key))groups.set(key,[]);groups.get(key).push({position,index,matrix});};
   if(o.isInstancedMesh){
    // Trees, roof tanks, canopies: one draw for the district's worth, which no cascade can cull. Each copy goes
    // to the square it stands in. Only if they hold still: one that is moved later casts for itself again.
    if(moving.has(o)||o.instanceMatrix.usage!==T.StaticDrawUsage||o.count*position.length>6e6)return;
    for(let i=0;i<o.count;i++){o.getMatrixAt(i,one);one.premultiply(o.matrixWorld);put(one.elements.slice(),one.elements[12],one.elements[14]);}
    still.push({o,version:o.instanceMatrix.version,count:o.count});
   }else{
    o.geometry.boundingSphere??o.geometry.computeBoundingSphere();at.copy(o.geometry.boundingSphere.center).applyMatrix4(o.matrixWorld);
    put(o.matrixWorld.elements,at.x,at.z);
   }
   sources.push(o);
  });
  const meshes=[];
  if(sources.length>8)for(const [key,parts] of groups){
   const data=mergePositions(parts),geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(data.position,3));geo.setIndex(new T.BufferAttribute(data.index,1));geo.computeBoundingSphere();
   const side=Number(key.split('|')[0]),mesh=new T.Mesh(geo,sideMats[side]??=new T.MeshBasicMaterial({side}));mesh.name='gfx-shadow-proxy';mesh.layers.set(1);mesh.castShadow=true;mesh.matrixAutoUpdate=false;scene.add(mesh);meshes.push(mesh);
  }
  if(meshes.length)for(const o of sources)o.castShadow=false;
  return {meshes,sources:meshes.length?sources:[],still:meshes.length?still:[]};
 }
 function unproxy(root){
  const p=proxies.get(root);if(!p)return;proxies.delete(root);
  for(const o of p.sources)o.castShadow=true;
  for(const m of p.meshes){scene.remove(m);m.geometry.dispose();}
 }
 function sweepStatics(statics){
  for(const [root,p] of proxies){
   let moved=false;for(const s of p.still)if(s.o.instanceMatrix.version!==s.version||s.o.count!==s.count){moving.add(s.o);moved=true;}
   if(moved)unproxy(root);   // merged again below, without the ones that turned out to move
  }
  for(const root of statics)if(root?.parent&&!proxies.has(root))proxies.set(root,proxy(root));
 }
 function start(){
  if(!patched&&!plain&&T.ShaderChunk.shadowmap_pars_fragment===original){const next=patchShadowChunk(original);if(next){T.ShaderChunk.shadowmap_pars_fragment=next;if(T.ShaderChunk.lights_fragment_end===originalEnd)T.ShaderChunk.lights_fragment_end=SHADE_END+originalEnd;patched=true;}}
  if(!sun){sun=new Sun(0xffffff,1);sun.name='gfx-sun';sun.shadow.mapSize.set(SHADOW.map,SHADOW.map);sun.shadow.camera.far=SHADOW.range;sun.shadow.bias=patched?SHADOW.bias:-.0002;sun.shadow.normalBias=patched?SHADOW.normalBias:.04;sun.shadow.camera.layers.enable(1);scene.add(sun);}
  sun.visible=true;sun.castShadow=true;sunlight.visible=false;sunlight.castShadow=false;
  renderer.shadowMap.type=T.PCFShadowMap;renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;active=true;sweepAt=-1;
 }
 function stop(){
  if(!active)return;active=false;drawing=false;
  sun.visible=false;sun.castShadow=false;sunlight.visible=true;
  for(const [o,mark] of marked){o.castShadow=mark.cast;o.receiveShadow=mark.receive;if(o.onBeforeShadow===beforeShadow){delete o.onBeforeShadow;delete o.onAfterShadow;}}marked.clear();casters=0;
  for(const root of [...proxies.keys()])unproxy(root);
  sun.shadow.map?.depthTexture?.dispose();sun.shadow.map?.dispose();sun.shadow.map=null;
  renderer.shadowMap.enabled=false;say();   // the caller's own shadow code sees the change and sets itself up again
 }
 // Once per frame, after the lights have their values. want: the feature is on. draw: there is a light worth
 // shadowing; without one (night, heavy cloud) the light stays as it is with its shadow at zero strength and the
 // map is left alone, because swapping lights or dropping the shadow would rebuild every lit shader in the scene,
 // a freeze of seconds at each dusk and each change of weather. settings: shadowSettings(...). roots: groups of
 // moving things. statics: roots of scenery that never moves and is built of many meshes. Returns true while it
 // owns the shadows.
 function frame({want,draw=true,settings,roots=[],statics=[],pressure=0,now=0,dt=.016}){
  if(!want||failed||!Sun||pressure>=SHADOW.shed){stop();say();return false;}
  try{
   if(!active)start();
   // SunLight's position is the direction to the sun; the plain light it stands in for keeps being the one
   // everything else (clock, weather, sky) writes to.
   sun.position.copy(dir.copy(sunlight.position).sub(sunlight.target.position).normalize());
   sun.color.copy(sunlight.color);sun.intensity=sunlight.intensity;
   drawing=!!draw;sun.shadow.intensity=drawing?settings.intensity:0;sun.shadow.radius=patched?settings.radius:2;
   for(const root of proxies.keys())if(!root.parent||!statics.includes(root))unproxy(root);   // the district was left
   if(now-sweepAt>400||sweepAt<0){sweepAt=now;sweep(roots);sweepStatics(statics);}
   every=Math.max(cadence.frame(dt*1000,now),pressure>=SHADOW.half?2:1);
   if(spared){sparedLast=spared;spared=0;}
   if((drawing||!sun.shadow.map)&&tick++%every===0)renderer.shadowMap.needsUpdate=true;   // asleep: drawn once, so the sampler has a map to be bound to
   say();return true;
  }catch(err){fail(err);return false;}
 }
 function fail(err){
  if(failed)return;failed=String(err?.message??err);console.warn('Soft shadows unavailable',err);
  if(sun)stop();
  // Back to Three's own sampler, and every lit material is rebuilt without ours.
  if(patched){T.ShaderChunk.shadowmap_pars_fragment=original;T.ShaderChunk.lights_fragment_end=originalEnd;patched=false;}
  say();
 }
 return {frame,fail,get active(){return active;},get drawing(){return active&&drawing;},get every(){return every;},get failed(){return failed;},
  // For passes that ask the map themselves (gfx-shafts.js): the atlas, each cascade's world-to-atlas matrix and
  // the view depth where the near one hands over. Null until the map has been drawn once.
  get cascades(){const s=sun?.shadow;return active&&drawing&&s?.map?.depthTexture?{map:s.map,near:s.getMatrix(0),far:s.getMatrix(1),split:s._cascadeData[0].y,count:2}:null;},
  dispose(){stop();for(const k in sideMats)sideMats[k].dispose();if(sun){scene.remove(sun);sun.dispose();}if(patched){T.ShaderChunk.shadowmap_pars_fragment=original;T.ShaderChunk.lights_fragment_end=originalEnd;}}};
}
