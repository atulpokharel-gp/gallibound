import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SHADOW,shadowSettings,patchShadowChunk,mergePositions,createCadence} from '../public/gfx-shadows.js';

// The chunk as the game's Three.js build ships it.
const chunk=readFileSync(new URL('../../visual-v2/node_modules/three/src/renderers/shaders/ShaderChunk/shadowmap_pars_fragment.glsl.js',import.meta.url),'utf8');

test("the sun sampler slots into this Three.js build's shadow chunk",()=>{
  const out=patchShadowChunk(chunk);
  assert.ok(out,'the chunk is laid out as the patch expects');
  assert.ok(out.includes('float gfxSunShadow('));
  assert.equal(out.split('float getSunShadow(').length,3,'ours, and the original kept as the fallback');
  const count=(s,re)=>(s.match(re)||[]).length;
  assert.equal(count(out,/#if/g)-count(out,/#endif/g),count(chunk,/#if/g)-count(chunk,/#endif/g),'conditionals still balance');
  assert.ok(out.indexOf('vogelDiskSample(')<out.indexOf('gfxSunShadow('),'the helpers it uses are declared first');
  assert.ok(out.length>chunk.length&&out.startsWith(chunk.slice(0,chunk.indexOf('float getSunShadow('))),'nothing before it changes');
});

test('an unfamiliar or already patched chunk is left alone',()=>{
  assert.equal(patchShadowChunk('void main(){}'),null);
  assert.equal(patchShadowChunk(patchShadowChunk(chunk)),null);
  assert.equal(patchShadowChunk(chunk.replaceAll('vogelDiskSample','otherDisk')),null);
});

test('softness and strength stay inside what the shadow atlas allows',()=>{
  assert.deepEqual(shadowSettings(),{intensity:1,radius:SHADOW.radius});
  assert.equal(shadowSettings({softness:99}).radius,SHADOW.maxRadius);
  assert.equal(shadowSettings({softness:0}).radius,4);
  assert.equal(shadowSettings({strength:-1}).intensity,0);
  assert.equal(shadowSettings({strength:3}).intensity,1);
  assert.ok(shadowSettings({softness:3.4}).radius>SHADOW.radius*2,'overcast spreads the edge');
  assert.ok(SHADOW.half<SHADOW.shed,'shadows drop to alternate frames before they are shed');
});

test('static casters merge into one world-space triangle list',()=>{
  const identity=[1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1],moved=[2,0,0,0, 0,2,0,0, 0,0,2,0, 10,0,-5,1];
  const quad={position:[0,0,0, 1,0,0, 1,1,0, 0,1,0],index:[0,1,2, 0,2,3],matrix:identity};
  const loose={position:new Float32Array([0,0,0, 1,0,0, 0,1,0, 9,9,9]),index:null,matrix:moved};   // a stray fourth vertex makes no triangle
  const out=mergePositions([quad,loose]);
  assert.equal(out.position.length,24);
  assert.deepEqual([...out.index],[0,1,2, 0,2,3, 4,5,6]);
  assert.deepEqual([...out.position.slice(12,21)],[10,0,-5, 12,0,-5, 10,2,-5],'the second part is scaled and moved by its matrix');
  assert.deepEqual(mergePositions([]).index.length,0);
});

test('the map is redrawn less often while frames run long, and full rate is tried again with a growing wait',()=>{
  const c=createCadence();let now=0;
  const run=(ms,seconds)=>{for(let t=0;t<seconds*1000;t+=ms){now+=ms;c.frame(ms,now);}return c.every;};
  const dropping=(oneIn,frames)=>{for(let i=0;i<frames;i++){const ms=i%oneIn?16.7:33.4;now+=ms;c.frame(ms,now);}return c.every;};
  assert.equal(run(8,5),1,'fast frames: every frame');
  assert.equal(run(16.7,5),1,'holding 60: every frame');
  assert.equal(dropping(20,600),1,'a dropped frame now and then is not a slowdown');
  assert.equal(run(22,2),2,'a sustained slowdown halves the rate');
  assert.equal(run(22,3),3,'and then thirds it, but no further');
  assert.equal(run(22,10),3);
  assert.equal(run(16.7,2),2,'back on time: one step up');
  assert.equal(run(16.7,5),1,'and after the wait, the next');
  assert.equal(run(22,1.6),2,'slow again straight after: step down');
  assert.equal(run(16.7,6),2,'so the next try waits longer');
  assert.equal(run(16.7,6),1);
  c.frame(5000,now+=5000);assert.equal(c.every,1,'one long hitch is not a slowdown');
  assert.equal(dropping(6,600),3,'missing every sixth frame is');
});

test('a caster close to the camera is left out of the far cascade only when its shadow cannot reach where that map is read',async()=>{
 const {nearOnly,farShadowReach,shadowCell}=await import('../public/gfx-shadows.js');
 const noon=farShadowReach(1,.9),dusk=farShadowReach(1,.15);
 assert.ok(noon>3&&noon<5,'high sun: the shadow lies about under the caster: '+noon);
 assert.ok(dusk>12,'low sun: a person throws a shadow many metres long: '+dusk);
 assert.equal(nearOnly(8,noon,31),true);
 assert.equal(nearOnly(30,noon,31),false,'at the hand-over depth it is drawn into both');
 assert.equal(nearOnly(20,dusk,31),false,'a long evening shadow reaches the far map from nearer by');
 assert.equal(nearOnly(-5,noon,31),true,'behind the camera');
 assert.equal(shadowCell(10,10),shadowCell(70,70));assert.notEqual(shadowCell(10,10),shadowCell(90,10));assert.equal(shadowCell(-1,0),'-1,0');
});

test('the sun sampler records how much sky light a shadow takes, and the lighting chunk can take it',async()=>{
 const {SHADE_END}=await import('../public/gfx-shadows.js');
 const out=patchShadowChunk(chunk);
 assert.ok(out.indexOf('#define GFX_SUN_SHADE')<out.indexOf('float gfxSunShadow('),'declared before the sampler that writes it');
 assert.ok(out.includes('gfxSunShade = max( gfxSunShade'));
 assert.ok(SHADOW.shade+SHADOW.lowShade<=.6,'a shadow keeps at least two fifths of the sky');
 const end=readFileSync(new URL('../../visual-v2/node_modules/three/src/renderers/shaders/ShaderChunk/lights_fragment_end.glsl.js',import.meta.url),'utf8');
 assert.ok(end.includes('RE_IndirectDiffuse( irradiance,'),'the ambient term is still called irradiance in this build');
 assert.ok(SHADE_END.includes('#ifdef GFX_SUN_SHADE')&&SHADE_END.includes('irradiance *= 1.0 - gfxSunShade;'),'compiled out wherever the sampler is not');
});
